"use strict";
// Shared constants for YesSOLNo (keeper + tooling). All values VERIFIED in the study loop.
const { PublicKey } = require("@solana/web3.js");

module.exports = {
  CLUSTER: "devnet",
  RPC: process.env.YESSOLNO_RPC || "https://api.devnet.solana.com",
  PM_AMM_PROGRAM_ID: new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"),
  MOCK_USDC_MINT: new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"),
  FAUCET_URL: "https://pm-amm-devnet.vercel.app/api/faucet",
  // Round series: SOL 5m is the flagship (shard-0 cadence ~32s VERIFIED);
  // BTC floor is 15m (shard-0 BTC stalled for days in the study loop; freshest-of-shards rule applies).
  // DURATION FLOOR (VERIFIED on-chain 2026-12-02 by simulation probe): the pm-AMM
  // program rejects endTs-now <= ~301s with InvalidDuration (6012) despite the IDL
  // claiming "5 min <= d". 305s passes; the flagship uses 330s for landing-delay
  // margin and is created so it ENDS on the 5-minute boundary grid.
  SERIES: [
    { asset: "SOL", durationSecs: 330, label: "5m", seedUsdc: 50 },
    { asset: "SOL", durationSecs: 900, label: "15m", seedUsdc: 50 },
    { asset: "BTC", durationSecs: 900, label: "15m", seedUsdc: 50 },
    { asset: "BTC", durationSecs: 3600, label: "1h", seedUsdc: 50 },
  ],
  INITIAL_PRICE_BPS: 5000,
  // Burner economics (VERIFIED drip-sizing iteration): fee 5,000 lamports/tx,
  // token-account rent 1,488,440 lamports dominates. 0.01 SOL per burner is the drip.
  BURNER_DRIP_LAMPORTS: 10_000_000,
};
