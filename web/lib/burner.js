// In-browser burner wallet — the zero-friction play path (and the guest door
// under the passkey login). A fresh keypair is generated on first visit and
// kept in localStorage; it holds play money only (devnet mUSDC), is funded
// from the pm-AMM faucet (CORS-open, verified 2026-12-02), and receives a
// small SOL drip for fees from the keeper's drip endpoint.
import { Keypair } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";

const STORAGE_KEY = "yessolno.burner.v1";
export const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";
export const DRIP_URL = process.env.NEXT_PUBLIC_DRIP_URL || "/api/drip";

export function loadOrCreateBurner() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const secret = Uint8Array.from(JSON.parse(raw));
      return Keypair.fromSecretKey(secret);
    }
  } catch { /* corrupted storage — fall through and recreate */ }
  const kp = Keypair.generate();
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(kp.secretKey)));
  } catch { /* private mode — wallet lives for this session only */ }
  return kp;
}

// Claim 1,000 play-money mUSDC from the pm-AMM faucet (1 claim / wallet / hour).
export async function claimFaucet(pubkey) {
  const res = await fetch(FAUCET_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: pubkey.toBase58() }),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

// Ask the keeper drip endpoint for fee SOL (0.01 SOL per burner, rate-limited
// server-side). No-op when no drip endpoint is configured.
export async function claimDrip(pubkey) {
  if (!DRIP_URL) return { skipped: true };
  const res = await fetch(DRIP_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet: pubkey.toBase58() }),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

export async function musdcBalance(conn, mint, owner) {
  try {
    const ata = getAssociatedTokenAddressSync(mint, owner);
    const v = await conn.getTokenAccountBalance(ata);
    return Number(v.value.uiAmount || 0);
  } catch { return 0; }
}
