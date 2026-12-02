// Vercel serverless drip — gives a fresh burner wallet 0.01 devnet SOL for
// transaction fees. Guards: only tops up wallets below 0.002 SOL, and stops
// when the drip wallet itself runs low. Keypair comes from the
// DRIP_KEYPAIR_JSON env var (a dedicated devnet-only wallet, funded with a
// small float — never the keeper wallet).
const { Connection, Keypair, PublicKey, SystemProgram, Transaction, LAMPORTS_PER_SOL } = require("@solana/web3.js");

const DRIP_LAMPORTS = 10_000_000; // 0.01 SOL
const NEED_BELOW = 2_000_000; // only wallets under 0.002 SOL
const RESERVE_FLOOR = 200_000_000; // stop when the drip wallet falls under 0.2 SOL
const RPC = "https://api.devnet.solana.com";

function loadDripKeypair() {
  const raw = process.env.DRIP_KEYPAIR_JSON;
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed)) return Keypair.fromSecretKey(Uint8Array.from(parsed));
  return null;
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  let wallet;
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    wallet = new PublicKey(body.wallet);
  } catch {
    return res.status(400).json({ error: "invalid wallet" });
  }

  const drip = loadDripKeypair();
  if (!drip) return res.status(503).json({ error: "drip not configured" });

  const conn = new Connection(RPC, "confirmed");
  try {
    const [targetBal, dripBal] = await Promise.all([conn.getBalance(wallet), conn.getBalance(drip.publicKey)]);
    if (targetBal >= NEED_BELOW) return res.status(200).json({ skipped: "already funded", balance: targetBal / LAMPORTS_PER_SOL });
    if (dripBal - DRIP_LAMPORTS < RESERVE_FLOOR) return res.status(503).json({ error: "drip reserve low" });

    const tx = new Transaction().add(
      SystemProgram.transfer({ fromPubkey: drip.publicKey, toPubkey: wallet, lamports: DRIP_LAMPORTS })
    );
    tx.feePayer = drip.publicKey;
    tx.recentBlockhash = (await conn.getLatestBlockhash("confirmed")).blockhash;
    tx.sign(drip);
    const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: false });
    for (let i = 0; i < 15; i++) {
      const st = await conn.getSignatureStatuses([sig]);
      const v = st.value[0];
      if (v && (v.confirmationStatus === "confirmed" || v.confirmationStatus === "finalized")) break;
      await new Promise((r) => setTimeout(r, 1500));
    }
    return res.status(200).json({ signature: sig, amount: DRIP_LAMPORTS / LAMPORTS_PER_SOL });
  } catch (e) {
    return res.status(502).json({ error: String(e.message || e).slice(0, 160) });
  }
};
