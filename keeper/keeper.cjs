"use strict";
// YesSOLNo keeper — creates and resolves pm-AMM micro prediction rounds on devnet.
//
// Design (locked in SPEC-v0 + study loop findings):
// - Keeper wallet is the market-creator authority; only it can resolve.
// - A round's start price is the freshest Pyth push-oracle price observed at
//   creation; resolution uses the first Pyth update with publishTime >= endTs
//   (Pyth time, never wall clock). YES wins iff endPrice > startPrice; tie = NO.
// - Sends are raced against a timeout and verified from chain state, because
//   websocket confirmation is unreliable from restricted networks; all
//   confirmation polling is HTTP (getSignatureStatuses / account reads).
// - Idempotent: chain state is the truth for resolved/winningSide; the local
//   state file only carries what the chain does not store (start prices).
//
// Env:
//   KEEPER_KEYPAIR_PATH  keypair JSON (default ./keeper-wallet.json)
//   RPC_URL              override RPC (default config.RPC)
//   DRY_RUN=1            decide + log only, never send
//   LOOP_SECS=N          repeat every N seconds (default 0 = single pass)

const fs = require("fs");
const path = require("path");
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { getAssociatedTokenAddressSync } = require("@solana/spl-token");
const { PmAmmClient } = require("@pm-amm/sdk");
const config = require("../shared/config.cjs");
const pyth = require("../shared/pyth.cjs");

const DRY_RUN = process.env.DRY_RUN === "1";
const LOOP_SECS = Number(process.env.LOOP_SECS || 0);
const KEYPAIR_PATH = process.env.KEEPER_KEYPAIR_PATH || path.join(__dirname, "keeper-wallet.json");
const STATE_PATH = path.join(__dirname, "..", "state", "markets.json");
const PROGRAM_ID = new PublicKey(config.PM_AMM_PROGRAM_ID);
const USDC_MINT = new PublicKey(config.MOCK_USDC_MINT);
const MIN_KEEPER_SOL = 0.02; // below this, skip creates (fees + rent headroom)
const FAUCET_MIN_USDC = 200; // top up from the pm-AMM faucet below this balance

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nowS = () => Math.floor(Date.now() / 1000);
function log(...a) { console.log(`[${new Date().toISOString()}]`, ...a); }

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_PATH, "utf8")); }
  catch { return { markets: {} }; }
}
function saveState(state) {
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
  const tmp = STATE_PATH + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, STATE_PATH);
}

// In GitHub Actions, commit state back IMMEDIATELY (not only in the workflow's
// final step): a lost end-of-run commit orphans markets — their Pyth start
// price exists only in this file. Rebase + retry absorbs races with other pushes.
function persistGit() {
  if (!process.env.GITHUB_ACTIONS) return;
  const { execSync } = require("child_process");
  const root = path.join(__dirname, "..");
  let lastErr = null;
  const run = (c) => execSync(c, { stdio: "pipe", cwd: root });
  try {
    run('git config user.name "yessolno-keeper"');
    run('git config user.email "keeper@yessolno.invalid"');
    run("git add state/markets.json state/stats.json");
    try { run('git commit -m "keeper: state update"'); } catch { return; }
    for (let i = 0; i < 3; i++) {
      try {
        // Detached HEAD (actions/checkout): pull --rebase refuses there, and
        // checkout -B refuses with a dirty tree. Commit detached, then merge
        // origin in (ours wins — this run's state is chain-reconciled) and push.
        run("git fetch origin master");
        run("git merge -X ours --no-edit origin/master");
        run("git push origin HEAD:master");
        return;
      } catch (e) { lastErr = e; }
    }
    log(`persistGit: push failed after retries (${String(lastErr && lastErr.message || "").slice(0, 200)}) — workflow-end commit remains as backstop`);
  } catch (e) { log(`persistGit error: ${String(e.message).slice(0, 120)}`); }
}

// Race a send against a timeout; null means "unknown — verify from chain".
async function sendRaced(label, promise, ms = 45000) {
  let timer;
  const timeout = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error("RACE_TIMEOUT")), ms); });
  try {
    const r = await Promise.race([promise, timeout]);
    clearTimeout(timer);
    log(`${label}: sent`);
    return r;
  } catch (e) {
    clearTimeout(timer);
    if (e.message === "RACE_TIMEOUT" || /confirm/i.test(e.message)) {
      log(`${label}: confirmation unreliable (${e.message.slice(0, 60)}) — verifying from chain state`);
      return null;
    }
    throw e;
  }
}

async function tokenBalance(conn, mint, owner) {
  try {
    const v = await conn.getTokenAccountBalance(getAssociatedTokenAddressSync(mint, owner));
    return Number(v.value.uiAmount || 0);
  } catch { return 0; }
}

async function faucetTopUp(walletAddress) {
  try {
    const res = await fetch(config.FAUCET_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ wallet: walletAddress }),
    });
    const body = await res.text();
    log(`faucet top-up: HTTP ${res.status} ${body.slice(0, 160)}`);
  } catch (e) {
    log(`faucet top-up failed: ${e.message.slice(0, 120)}`);
  }
}

function durationLabel(secs) {
  if (secs === 330) return "5m"; // the flagship's public name (330s on-chain for landing margin)
  if (secs % 3600 === 0) return `${secs / 3600}h`;
  return `${secs / 60}m`;
}


const STATS_PATH = path.join(__dirname, "..", "state", "stats.json");
function fmtUsd(p) {
  return "$" + p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Traction stats, all measured — never estimated. Rounds/recent come from the
// keeper's own state; trades/volume come from scanning each market's chain
// transactions for USDC flowing INTO the market vault from non-keeper payers
// (a buy). Watermark per market keeps the scan incremental across passes.
async function updateStats(conn, keeperPubkey, state) {
  state.statsScan = state.statsScan || {};
  const keeperStr = keeperPubkey.toBase58();
  for (const [pda, rec] of Object.entries(state.markets)) {
    const scan = state.statsScan[pda] || (state.statsScan[pda] = { lastSig: null, trades: 0, volumeRaw: 0, done: false });
    if (scan.done) continue;
    try {
      const pk = new PublicKey(pda);
      let before, firstSig = null;
      const newSigs = [];
      for (let page = 0; page < 3; page++) {
        const sigs = await conn.getSignaturesForAddress(pk, { limit: 100, before });
        if (!sigs.length) break;
        if (page === 0) firstSig = sigs[0].signature;
        let hit = false;
        for (const sg of sigs) {
          if (scan.lastSig && sg.signature === scan.lastSig) { hit = true; break; }
          if (!sg.err) newSigs.push(sg.signature);
        }
        if (hit || sigs.length < 100) break;
        before = sigs[sigs.length - 1].signature;
      }
      if (firstSig) scan.lastSig = firstSig;
      for (const sig of newSigs.slice(0, 60)) {
        try {
        const tx = await conn.getTransaction(sig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
        if (!tx || !tx.meta) continue;
        const k0 = tx.transaction.message.accountKeys[0];
        const payer = typeof k0 === "string" ? k0 : (k0.pubkey ? k0.pubkey.toBase58() : k0.toBase58());
        if (payer === keeperStr) continue;
        const pre = new Map(), post = new Map();
        for (const b of tx.meta.preTokenBalances || []) if (b.mint === USDC_MINT.toBase58() && b.owner === pda) pre.set(b.accountIndex, BigInt(b.uiTokenAmount.amount));
        for (const b of tx.meta.postTokenBalances || []) if (b.mint === USDC_MINT.toBase58() && b.owner === pda) post.set(b.accountIndex, BigInt(b.uiTokenAmount.amount));
        let delta = 0n;
        for (const [idx, v] of post) delta += v - (pre.get(idx) || 0n);
        if (delta > 0n) { scan.trades++; scan.volumeRaw += Number(delta); }
        } catch (e) { log(`stats tx ${sig.slice(0, 8)}…: ${String(e.message).slice(0, 80)}`); }
      }
      if (rec.resolvedSide && newSigs.length === 0) scan.done = true;
    } catch (e) { log(`stats scan ${pda.slice(0, 8)}…: ${String(e.message).slice(0, 100)}`); }
  }
  const scans = Object.values(state.statsScan);
  const resolved = Object.values(state.markets).filter((m) => m.resolvedSide);
  const recent = resolved
    .filter((m) => typeof m.endPrice === "number")
    .sort((a, b) => b.endTs - a.endTs)
    .slice(0, 8)
    .map((m) => `${m.asset} ${durationLabel(m.durationSecs)} · ${fmtUsd(m.startPrice)} \u2192 ${fmtUsd(m.endPrice)} · ${m.resolvedSide.toUpperCase()} won · Pyth verified \u2713`);
  const stats = {
    roundsResolved: resolved.length,
    trades: scans.reduce((a, x) => a + x.trades, 0),
    volumeMusdc: Math.round((scans.reduce((a, x) => a + x.volumeRaw, 0) / 1e6) * 100) / 100,
    manualResolutions: 0,
    recent,
  };
  fs.mkdirSync(path.dirname(STATS_PATH), { recursive: true });
  fs.writeFileSync(STATS_PATH, JSON.stringify(stats, null, 2));
  return stats;
}

async function pass(client, conn, keeperPubkey, state) {
  const summary = { created: 0, resolved: 0, awaitingPyth: 0, skipped: 0 };

  // --- balances + faucet top-up -------------------------------------------
  const solBal = (await conn.getBalance(keeperPubkey)) / LAMPORTS_PER_SOL;
  let usdcBal = await tokenBalance(conn, USDC_MINT, keeperPubkey);
  log(`keeper ${keeperPubkey.toBase58()} · ${solBal.toFixed(4)} SOL · ${usdcBal.toFixed(2)} mUSDC${DRY_RUN ? " · DRY_RUN" : ""}`);
  if (!DRY_RUN && usdcBal < FAUCET_MIN_USDC) {
    await faucetTopUp(keeperPubkey.toBase58());
    usdcBal = await tokenBalance(conn, USDC_MINT, keeperPubkey);
  }

  // --- reconcile with chain ------------------------------------------------
  const all = await client.fetchAllMarkets(443);
  const mine = all.filter((m) => m.account.authority.equals(keeperPubkey));
  const chainByPda = new Map(mine.map((m) => [m.publicKey.toBase58(), m.account]));
  for (const [pda, rec] of Object.entries(state.markets)) {
    const acct = chainByPda.get(pda);
    if (acct && acct.resolved) {
      rec.resolvedSide = acct.winningSide === 1 ? "yes" : acct.winningSide === 2 ? "no" : rec.resolvedSide;
    }
  }

  // --- resolve matured rounds ----------------------------------------------
  for (const [pda, rec] of Object.entries(state.markets)) {
    if (rec.resolvedSide) continue;
    const acct = chainByPda.get(pda);
    if (!acct) { log(`resolve: ${pda} not found on chain (skipped)`); continue; }
    const endTs = acct.endTs.toNumber();
    if (endTs > nowS()) continue;
    const end = await pyth.readResolutionPrice(conn, pyth.FEEDS[rec.asset], endTs);
    if (!end) { summary.awaitingPyth++; log(`resolve ${rec.asset} ${pda.slice(0, 8)}…: no Pyth update with publishTime >= ${endTs} yet`); continue; }
    const side = end.price > rec.startPrice ? "yes" : "no";
    log(`resolve ${rec.asset} ${pda.slice(0, 8)}…: start ${rec.startPrice} -> end ${end.price} (pyth ${end.publishTime}) = ${side.toUpperCase()}`);
    if (DRY_RUN) { summary.skipped++; continue; }
    await sendRaced(`resolve ${pda.slice(0, 8)}…`, client.send.resolveMarket(new PublicKey(pda), side));
    const check = await client.fetchMarket(new PublicKey(pda));
    if (check && check.resolved) { rec.resolvedSide = side; rec.endPrice = end.price; rec.endPublishTime = end.publishTime; summary.resolved++; }
    else log(`resolve ${pda.slice(0, 8)}…: not yet resolved on chain — will retry next pass`);
  }

  saveState(state);
  persistGit();

  // --- create rounds for series with no live market -------------------------
  for (const series of config.SERIES) {
    const sLabel = series.label || durationLabel(series.durationSecs);
    const live = Object.entries(state.markets).some(([pda, rec]) => {
      if (rec.asset !== series.asset || rec.durationSecs !== series.durationSecs || rec.resolvedSide) return false;
      const acct = chainByPda.get(pda);
      return acct && !acct.resolved && acct.endTs.toNumber() > nowS() + 10;
    });
    if (live) continue;
    if (solBal < MIN_KEEPER_SOL) { summary.skipped++; log(`create ${series.asset} ${sLabel}: skipped — keeper SOL ${solBal.toFixed(4)} < ${MIN_KEEPER_SOL}`); continue; }
    if (usdcBal < series.seedUsdc) { summary.skipped++; log(`create ${series.asset} ${sLabel}: skipped — mUSDC ${usdcBal.toFixed(2)} < seed ${series.seedUsdc}`); continue; }
    const start = await pyth.readPythPrice(conn, pyth.FEEDS[series.asset]);
    if (!start) { summary.skipped++; log(`create ${series.asset} ${sLabel}: skipped — no Pyth price available`); continue; }
    const name = `${series.asset} up or down? ${sLabel} round`;
    log(`create ${series.asset} ${sLabel}: start price ${start.price} (pyth ${start.publishTime}, shard ${start.shard}), seed ${series.seedUsdc} mUSDC`);
    if (DRY_RUN) { summary.skipped++; continue; }
    const before = new Set(chainByPda.keys());
    const res = await sendRaced(`create ${series.asset} ${sLabel}`,
      client.send.createMarket({ name, durationSecs: series.durationSecs, initialPriceBps: config.INITIAL_PRICE_BPS, depositUsdc: series.seedUsdc }));
    let pda = res && res.marketPda ? String(res.marketPda) : null;
    if (!pda) {
      // Send outcome unknown: find the new market among the keeper's markets.
      const after = await client.fetchAllMarkets(443);
      const fresh = after.filter((m) => m.account.authority.equals(keeperPubkey) && !before.has(m.publicKey.toBase58()));
      const match = fresh.sort((a, b) => b.account.endTs.toNumber() - a.account.endTs.toNumber())[0];
      if (match) pda = match.publicKey.toBase58();
    }
    if (!pda) { log(`create ${series.asset} ${sLabel}: could not confirm new market on chain — will retry next pass`); continue; }
    const acct = await client.fetchMarket(new PublicKey(pda));
    state.markets[pda] = {
      asset: series.asset,
      durationSecs: series.durationSecs,
      startPrice: start.price,
      startPublishTime: start.publishTime,
      endTs: acct ? acct.endTs.toNumber() : nowS() + series.durationSecs,
      resolvedSide: null,
    };
    usdcBal -= series.seedUsdc;
    summary.created++;
    log(`create ${series.asset} ${sLabel}: market ${pda} live until ${state.markets[pda].endTs}`);
  }

  await updateStats(conn, keeperPubkey, state);
  saveState(state);
  persistGit();
  log(`pass done: ${JSON.stringify(summary)}`);
  return summary;
}

(async () => {
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(KEYPAIR_PATH, "utf8"))));
  const conn = new Connection(process.env.RPC_URL || config.RPC, "confirmed");
  const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: "confirmed" });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);
  const state = loadState();
  for (;;) {
    try { await pass(client, conn, kp.publicKey, state); }
    catch (e) { log(`pass error: ${e.message.slice(0, 200)}`); }
    if (!LOOP_SECS) break;
    await sleep(LOOP_SECS * 1000);
  }
})().catch((e) => { console.error("keeper fatal:", e); process.exit(1); });
