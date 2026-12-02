// Vercel serverless drip — gives a fresh burner wallet 0.01 devnet SOL for
// transaction fees. ZERO dependencies on purpose: @solana/web3.js's transitive
// rpc-websockets package breaks under Vercel's function bundler
// (FUNCTION_INVOCATION_FAILED), so this speaks raw JSON-RPC and signs with
// Node's built-in ed25519. Guards: only tops up wallets below 0.002 SOL, and
// stops when the drip wallet itself runs low. Keypair comes from the
// DRIP_KEYPAIR_JSON env var (a dedicated devnet-only wallet — never the keeper).
const crypto = require("crypto");

const RPC = "https://api.devnet.solana.com";
const DRIP_LAMPORTS = 10_000_000n; // 0.01 SOL
const NEED_BELOW = 2_000_000; // only wallets under 0.002 SOL
const RESERVE_FLOOR = 200_000_000; // stop when the drip wallet falls under 0.2 SOL
const SYSTEM_PROGRAM = Buffer.alloc(32);
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function b58decode(str) {
  const bytes = [0];
  for (const ch of str) {
    const v = B58.indexOf(ch);
    if (v < 0) throw new Error("bad base58");
    let carry = v;
    for (let i = 0; i < bytes.length; i++) { carry += bytes[i] * 58; bytes[i] = carry & 0xff; carry >>= 8; }
    while (carry) { bytes.push(carry & 0xff); carry >>= 8; }
  }
  let zeros = 0;
  while (zeros < str.length && str[zeros] === "1") zeros++;
  return Buffer.concat([Buffer.alloc(zeros), Buffer.from(bytes.reverse())]);
}
function b58encode(buf) {
  const digits = [0];
  for (const byte of buf) {
    let carry = byte;
    for (let i = 0; i < digits.length; i++) { carry += digits[i] << 8; digits[i] = carry % 58; carry = Math.floor(carry / 58); }
    while (carry) { digits.push(carry % 58); carry = Math.floor(carry / 58); }
  }
  let zeros = 0;
  while (zeros < buf.length && buf[zeros] === 0) zeros++;
  return "1".repeat(zeros) + digits.reverse().map((d) => B58[d]).join("");
}
function shortvec(n) {
  const out = [];
  for (;;) { let b = n & 0x7f; n >>= 7; if (n) { out.push(b | 0x80); } else { out.push(b); break; } }
  return Buffer.from(out);
}
async function rpc(method, params) {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const j = await res.json();
  if (j.error) throw new Error(`${method}: ${j.error.message || JSON.stringify(j.error)}`);
  return j.result;
}
function ed25519KeyFromSeed(seed32, pub32) {
  // PKCS8 wrap for an ed25519 seed: fixed 16-byte prefix + seed.
  const pkcs8 = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), seed32]);
  const priv = crypto.createPrivateKey({ key: pkcs8, format: "der", type: "pkcs8" });
  return { priv, pub: pub32 };
}

module.exports = async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const target = b58decode(String(body.wallet || ""));
    if (target.length !== 32) throw new Error("invalid wallet");

    const raw = process.env.DRIP_KEYPAIR_JSON;
    if (!raw) return res.status(503).json({ error: "drip not configured" });
    const secret = Buffer.from(JSON.parse(raw));
    const { priv, pub: dripPub } = ed25519KeyFromSeed(secret.subarray(0, 32), secret.subarray(32, 64));

    const [targetBal, dripBal] = await Promise.all([
      rpc("getBalance", [b58encode(target)]).then((r) => r.value),
      rpc("getBalance", [b58encode(dripPub)]).then((r) => r.value),
    ]);
    if (targetBal >= NEED_BELOW) return res.status(200).json({ skipped: "already funded", balance: targetBal / 1e9 });
    if (dripBal - Number(DRIP_LAMPORTS) < RESERVE_FLOOR) return res.status(503).json({ error: "drip reserve low" });

    const blockhash = b58decode((await rpc("getLatestBlockhash", [{ commitment: "confirmed" }])).value.blockhash);

    // Legacy message: accounts [drip (signer, writable), target (writable), system (readonly)]
    const header = Buffer.from([1, 0, 1]);
    const keys = Buffer.concat([shortvec(3), dripPub, target, SYSTEM_PROGRAM]);
    const ixData = Buffer.alloc(12);
    ixData.writeUInt32LE(2, 0); // SystemProgram.transfer
    ixData.writeBigUInt64LE(DRIP_LAMPORTS, 4);
    const ix = Buffer.concat([Buffer.from([2]), shortvec(2), Buffer.from([0, 1]), shortvec(ixData.length), ixData]);
    const message = Buffer.concat([header, keys, blockhash, shortvec(1), ix]);

    const sig = crypto.sign(null, message, priv);
    const tx = Buffer.concat([shortvec(1), sig, message]);
    const signature = await rpc("sendTransaction", [tx.toString("base64"), { encoding: "base64", skipPreflight: false }]);
    return res.status(200).json({ signature, amount: 0.01 });
  } catch (e) {
    return res.status(502).json({ error: String(e.message || e).slice(0, 160) });
  }
};
