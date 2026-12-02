# YesSOLNo

**SOL, up or down? Call it. Every 5 minutes.**

Five-minute SOL prediction rounds on Solana devnet — priced by Predict's
[pm-AMM](https://github.com/sparkfun-labs/pm-amm), settled automatically by the
Pyth oracle. No wallet install, no signup, play money only.

Built for the Solana Perps & Prediction Markets Hackathon (Dec 2026), targeting
the PREDICT bounty.

## How it works

1. **Call it.** A keeper opens a fresh pm-AMM market every round (SOL 5m / 15m,
   BTC 15m / 1h), seeded with play-money liquidity and priced 50/50.
2. **Trade it.** Players buy YES or NO from the pm-AMM curve. Positions stay
   tradable until the round closes — sell back any time.
3. **The oracle settles it.** At the close, the keeper reads the Pyth
   push-oracle on-chain: YES wins iff the first Pyth price with
   `publishTime >= endTs` is higher than the round's opening price. Ties
   resolve NO — the rule is public before anyone plays. Winners claim in one tap.

No human ever resolves a market. Resolution is the oracle adapter the pm-AMM
kit lists as its own idea #1: the kit resolves markets manually by the creator
authority; YesSOLNo replaces that step with a deterministic Pyth rule that
anyone can verify from on-chain data (start price, end price, publish times,
resolve transaction).

## Why pm-AMM

pm-AMM's effective liquidity scales with √(T−t): deep early in a market,
decaying as expiry approaches. That curve is at its best on *short* expiries,
and short expiries multiply everything a prediction product lives on — rounds
per day, trades per user, fees per market. A 5-minute cadence turns one market
into 288 markets a day.

## Layout

- `keeper/` — the oracle keeper (Node, CommonJS). Creates rounds, resolves them
  from Pyth publish times, tops itself up from the pm-AMM faucet. Idempotent:
  chain state is the truth; `state/markets.json` only carries opening prices.
  Runs as a GitHub Actions cron (`.github/workflows/keeper.yml`).
- `shared/` — config + the Pyth push-oracle reader (PDA derivation and
  PriceUpdateV2 parsing verified against live accounts).
- `web/` — the player-facing site (Next.js, static export). The hero *is* the
  live round: real Pyth price, countdown, pm-AMM odds, YES/NO in two taps.

## Run it

```bash
# keeper (needs a devnet keypair JSON at keeper/keeper-wallet.json)
cd keeper && npm install
KEEPER_KEYPAIR_PATH=/path/to/keypair.json node keeper.cjs          # one pass
DRY_RUN=1 KEEPER_KEYPAIR_PATH=/path/to/keypair.json node keeper.cjs # decide only

# web
cd web && npm install && npm run build   # static export in web/out
```

## Honest notes

- Devnet only. Mock USDC has no real-world value; all traction is play-money
  activity and is labelled as such everywhere it appears.
- Market durations on pm-AMM start at 300s — 5 minutes is the shortest legal
  round, and the product is built around exactly that floor.
- Devnet Pyth cadence is feed-dependent (SOL shard 0 ≈ 32s; BTC can stall on
  a shard), so the keeper reads shards 0+1 and defines resolution on Pyth
  publish time, never on wall clock.

## License

MIT
