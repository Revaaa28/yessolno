// Pyth push-oracle reader (browser ESM twin of shared/pyth.cjs — same verified
// derivation + PriceUpdateV2 layout from the YesSOLNo study loop).
import { PublicKey } from "@solana/web3.js";

export const PUSH_ORACLE_PROGRAM = new PublicKey(
  "pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT"
);

export const FEEDS = {
  SOL: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
  BTC: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
  ETH: "ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace",
};

export function priceUpdatePda(shard, feedIdHex) {
  const s = Buffer.alloc(2);
  s.writeUInt16LE(shard);
  return PublicKey.findProgramAddressSync(
    [s, Buffer.from(feedIdHex, "hex")],
    PUSH_ORACLE_PROGRAM
  )[0];
}

export function parsePriceUpdate(data) {
  let o = 8 + 32;
  const tag = data[o];
  o += 1;
  if (tag === 0) o += 1; // VerificationLevel::Partial carries an extra byte
  o += 32; // feed_id
  const price = data.readBigInt64LE(o);
  o += 8;
  o += 8; // conf
  const exponent = data.readInt32LE(o);
  o += 4;
  const publishTime = Number(data.readBigInt64LE(o));
  return { price: Number(price) * 10 ** exponent, publishTime };
}

export async function readPythPrice(conn, feedIdHex, shards = [0, 1]) {
  let best = null;
  for (const shard of shards) {
    const info = await conn.getAccountInfo(
      priceUpdatePda(shard, feedIdHex),
      "confirmed"
    );
    if (!info) continue;
    const p = parsePriceUpdate(Buffer.from(info.data));
    if (!best || p.publishTime > best.publishTime) best = { ...p, shard };
  }
  return best;
}
