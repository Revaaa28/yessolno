"use strict";
// YesSOLNo drip service — gives new in-browser burner wallets their fee SOL.
//
// POST / {wallet}  -> if the wallet holds < LOW_WATERMARK lamports and has not
//                     been dripped in the last COOLDOWN, send DRIP_LAMPORTS
//                     from the drip wallet. JSON response either way.
// GET  /health     -> { ok: true }
//
// Free-tier friendly: a plain HTTP server with no dependencies beyond
// @solana/web3.js. It is expected to sleep when idle (Render free plan) — a
// player's first drip request wakes it; no keep-warm pings are used.
//
// Env:
//   DRIP_KEYPAIR_JSON  the drip wallet's secret key as a JSON array (required)
//   RPC_URL            default https://api.devnet.solana.com
//   PORT               default 10000 (Render)
//   DRY_RUN=1          decide + log only, never send

const http = require("http");
const fs = require("fs");
const path = require("path");
const { Connection, Keypair, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } = require("@solana/web3.js");

const PORT = Number(process.env.PORT || 10000);
const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const DRY_RUN = process.env.DRY_RUN === "1";
const DRIP_LAMPORTS = 10_000_000; // 0.01 SOL — covers ~3 first trades (study-loop R7 sizing)
const LOW_WATERMARK = 2_000_000; // only drip wallets under 0.002 SOL
const COOLDOWN_MS = 24 * 3600 * 1000; // one drip per wallet per day
const MIN_RESERVE = 50_000_000; // keep 0.05 SOL in the drip wallet, refuse below
const STATE_PATH = path.join(__dirname, "drip-state.json");

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_PATH, "utf8")); } catch { return { drips: {} }; }
}
function saveState(s) {
  const tmp = STATE_PATH + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(s));
  fs.renameSync(tmp, STATE_PATH);
}

const secret = JSON.parse(process.env.DRIP_KEYPAIR_JSON || "[]");
if (!secret.length && !DRY_RUN) {
  console.error("DRIP_KEYPAIR_JSON is required");
  process.exit(1);
}
const dripKp = secret.length ? Keypair.fromSecretKey(Uint8Array.from(secret)) : null;
const conn = new Connection(RPC, "confirmed");
const state = loadState();

async function pollSig(sig, tries = 15) {
  for (let i = 0; i < tries; i++) {
    const st = (await conn.getSignatureStatuses([sig])).value[0];
    if (st) {
      if (st.err) throw new Error(`tx failed: ${JSON.stringify(st.err)}`);
      if (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized") return;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("tx not confirmed after polling");
}

async function handleDrip(walletStr) {
  let target;
  try { target = new PublicKey(walletStr); } catch { return { status: 400, body: { error: "invalid wallet" } }; }
  const key = target.toBase58();
  const last = state.drips[key] || 0;
  if (Date.now() - last < COOLDOWN_MS) return { status: 429, body: { error: "cooldown", retryAfterHrs: Math.ceil((COOLDOWN_MS - (Date.now() - last)) / 3600000) } };
  const bal = await conn.getBalance(target);
  if (bal >= LOW_WATERMARK) return { status: 200, body: { skipped: "balance sufficient", balance: bal } };
  if (DRY_RUN) return { status: 200, body: { dryRun: true, wouldDrip: DRIP_LAMPORTS, balance: bal } };
  const reserve = await conn.getBalance(dripKp.publicKey);
  if (reserve < DRIP_LAMPORTS + MIN_RESERVE) return { status: 503, body: { error: "drip wallet low", reserve } };
  const tx = new Transaction().add(SystemProgram.transfer({ fromPubkey: dripKp.publicKey, toPubkey: target, lamports: DRIP_LAMPORTS }));
  const sig = await conn.sendTransaction(tx, [dripKp], { preflightCommitment: "confirmed" });
  await pollSig(sig);
  state.drips[key] = Date.now();
  saveState(state);
  return { status: 200, body: { dripped: DRIP_LAMPORTS, signature: sig } };
}

const server = http.createServer((req, res) => {
  const send = (status, body) => {
    res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*" });
    res.end(JSON.stringify(body));
  };
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "content-type" });
    return res.end();
  }
  if (req.method === "GET" && req.url === "/health") return send(200, { ok: true, dripWallet: dripKp ? dripKp.publicKey.toBase58() : null });
  if (req.method === "POST" && req.url === "/") {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > 4096) req.destroy(); });
    req.on("end", async () => {
      try {
        const { wallet } = JSON.parse(data || "{}");
        if (!wallet) return send(400, { error: "wallet required" });
        const r = await handleDrip(wallet);
        send(r.status, r.body);
      } catch (e) { send(500, { error: e.message.slice(0, 160) }); }
    });
    return;
  }
  send(404, { error: "not found" });
});

server.listen(PORT, () => console.log(`drip service on :${PORT} · wallet ${dripKp ? dripKp.publicKey.toBase58() : "(dry-run)"} · ${DRIP_LAMPORTS / LAMPORTS_PER_SOL} SOL per drip`));
