"use strict";
// Pyth push-oracle reader for Solana devnet/mainnet — free, permissionless, on-chain.
// Derivation + PriceUpdateV2 layout VERIFIED in the YesSOLNo study loop (2026-11-24 → 12-01):
//   PDA seeds = [shard u16 LE, feedId bytes] under the push-oracle program.
//   Resolution is defined on Pyth publishTime, never wall clock.
//   Read shards 0+1 and take the freshest publishTime per feed.
const { PublicKey } = require("@solana/web3.js");

const PUSH_ORACLE_PROGRAM = new PublicKey("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT");

const FEEDS = {
  SOL: "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d",
  BTC: "e62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
  ETH: "ff61491a931112ddf1bd8147cd1b641375f79f5825126d665480874634fd0ace",
};

function priceUpdatePda(shard, feedIdHex) {
  const s = Buffer.alloc(2);
  s.writeUInt16LE(shard);
  return PublicKey.findProgramAddressSync([s, Buffer.from(feedIdHex, "hex")], PUSH_ORACLE_PROGRAM)[0];
}

// PriceUpdateV2 layout after the 8-byte discriminator:
// write_authority 32 | verification_level (tag byte; Partial=0 adds 1 byte) |
// feed_id 32 | price i64 | conf u64 | exponent i32 | publish_time i64 | ...
function parsePriceUpdate(data) {
  let o = 8 + 32;
  const tag = data[o];
  o += 1;
  if (tag === 0) o += 1; // VerificationLevel::Partial carries an extra byte
  o += 32; // feed_id
  const price = data.readBigInt64LE(o); o += 8;
  o += 8; // conf
  const exponent = data.readInt32LE(o); o += 4;
  const publishTime = Number(data.readBigInt64LE(o));
  return { price: Number(price) * 10 ** exponent, publishTime };
}

// Freshest update across shards 0 and 1, or null if no account exists.
async function readPythPrice(conn, feedIdHex, shards = [0, 1]) {
  let best = null;
  for (const shard of shards) {
    const info = await conn.getAccountInfo(priceUpdatePda(shard, feedIdHex), "confirmed");
    if (!info) continue;
    const p = parsePriceUpdate(Buffer.from(info.data));
    if (!best || p.publishTime > best.publishTime) best = { ...p, shard };
  }
  return best;
}

// First price whose publishTime is >= boundaryTs (the resolution price for a
// round ending at boundaryTs). Caller polls until it appears; devnet cadence
// measured in the study loop: SOL shard 0 ~32s, BTC can stall on shard 0 —
// always read both shards and never assume a fixed cadence.
async function readResolutionPrice(conn, feedIdHex, boundaryTs) {
  const p = await readPythPrice(conn, feedIdHex);
  if (!p) return null;
  return p.publishTime >= boundaryTs ? p : null;
}

module.exports = { PUSH_ORACLE_PROGRAM, FEEDS, priceUpdatePda, parsePriceUpdate, readPythPrice, readResolutionPrice };
