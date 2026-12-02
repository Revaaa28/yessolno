// YesSOLNo game layer — discovers the keeper's live rounds, quotes and places
// trades with the burner wallet, and claims winnings. All mechanics mirror the
// study-loop-verified spike: quotes via the SDK's fee-aware pattern
// (estimateSwapOutput on amountIn * 0.98, minOut at 99%), HTTP-friendly polling.
import { AnchorProvider, Wallet } from "@anchor-lang/core";
import { Connection, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { PmAmmClient, estimateSwapOutput, i80f48ToNumber, priceFromReserves } from "@pm-amm/sdk";

export const RPC_URL = "https://api.devnet.solana.com";
export const PM_AMM_PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
export const MOCK_USDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");

const STATE_URLS = [
  // GitHub API serves the file near-fresh; the CDNs below cache for minutes,
  // which is an eternity for a 5-minute round — they are only fallbacks.
  "https://api.github.com/repos/Revaaa28/yessolno/contents/state/markets.json?ref=master",
  "https://raw.githubusercontent.com/Revaaa28/yessolno/master/state/markets.json",
  "https://cdn.jsdelivr.net/gh/Revaaa28/yessolno@master/state/markets.json",
];

export function makeConnection() {
  return new Connection(RPC_URL, "confirmed");
}

export function makeClient(conn, keypair) {
  const provider = new AnchorProvider(conn, new Wallet(keypair), { commitment: "confirmed" });
  return PmAmmClient.fromProvider(provider, PM_AMM_PROGRAM_ID, MOCK_USDC_MINT);
}

// The keeper publishes its rounds to state/markets.json (committed back to the
// repo every pass). Pick the live SOL 5-minute round: unresolved, not expired,
// and — when two overlap — the one closing soonest that still has > 25s left.
export async function fetchLiveRound(nowSecs) {
  let state = null;
  for (const url of STATE_URLS) {
    try {
      const res = await fetch(url, { cache: "no-store", headers: { accept: "application/vnd.github.raw+json" } });
      if (res.ok) { state = await res.json(); break; }
    } catch { /* try the next mirror */ }
  }
  if (!state || !state.markets) return null;
  const open = Object.entries(state.markets)
    .map(([pda, m]) => ({ pda, ...m }))
    .filter((m) => m.asset === "SOL" && m.durationSecs === 330 && !m.resolvedSide && m.endTs > nowSecs + 5)
    .sort((a, b) => a.endTs - b.endTs);
  if (!open.length) return null;
  const comfortable = open.find((m) => m.endTs - nowSecs > 25);
  return comfortable || open[0];
}

export function marketState(m) {
  const now = Math.floor(Date.now() / 1000);
  const endTs = m.endTs.toNumber();
  const lZero = i80f48ToNumber(m.lZero);
  const lEff = lZero * Math.sqrt(Math.max(endTs - now, 1));
  const lLast = lZero * Math.sqrt(Math.max(endTs - m.lastAccrualTs.toNumber(), 1));
  const x = i80f48ToNumber(m.reserveYes) * (lEff / lLast);
  const y = i80f48ToNumber(m.reserveNo) * (lEff / lLast);
  return { x, y, lEff, price: priceFromReserves(x, y, lEff), endTs, winningSide: m.winningSide };
}

export function quoteBuy(state, side, amountUsdc) {
  const amountIn = Math.round(amountUsdc * 1_000_000);
  const { output } = estimateSwapOutput(state.x, state.y, state.lEff, amountIn * 0.98, side);
  return { amountIn, output, minOut: Math.floor(output * 0.99) };
}

export async function tokenBalance(conn, mint, owner) {
  try {
    const ata = getAssociatedTokenAddressSync(mint, owner);
    const v = await conn.getTokenAccountBalance(ata);
    return Number(v.value.uiAmount || 0);
  } catch { return 0; }
}

export async function fetchPositions(conn, client, marketPk, owner) {
  const [yes, no] = await Promise.all([
    tokenBalance(conn, client.yesMint(marketPk), owner),
    tokenBalance(conn, client.noMint(marketPk), owner),
  ]);
  return { yes, no };
}
