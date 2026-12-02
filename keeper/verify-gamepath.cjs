const { Connection, PublicKey, Keypair } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { PmAmmClient, estimateSwapOutput, i80f48ToNumber, priceFromReserves } = require("@pm-amm/sdk");
(async () => {
  const res = await fetch("https://api.github.com/repos/Revaaa28/yessolno/contents/state/markets.json?ref=master", { headers: { accept: "application/vnd.github.raw+json" } });
  const state = await res.json();
  const now = Math.floor(Date.now() / 1000);
  const open = Object.entries(state.markets).map(([pda, m]) => ({ pda, ...m }))
    .filter(m => m.asset === "SOL" && m.durationSecs === 330 && !m.resolvedSide && m.endTs > now + 5)
    .sort((a, b) => a.endTs - b.endTs);
  console.log("open SOL 5m rounds:", open.length);
  const round = open.find(m => m.endTs - now > 25) || open[0];
  if (!round) { console.log("NO LIVE ROUND"); return; }
  console.log("picked:", round.pda, "start", round.startPrice, "ends in", round.endTs - now, "s");
  const conn = new Connection("https://api.devnet.solana.com", "confirmed");
  const dummy = Keypair.generate();
  const client = PmAmmClient.fromProvider(new AnchorProvider(conn, new Wallet(dummy), { commitment: "confirmed" }),
    new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"), new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"));
  const m = await client.fetchMarket(new PublicKey(round.pda));
  const endTs = m.endTs.toNumber();
  const lZero = i80f48ToNumber(m.lZero);
  const lEff = lZero * Math.sqrt(Math.max(endTs - now, 1));
  const lLast = lZero * Math.sqrt(Math.max(endTs - m.lastAccrualTs.toNumber(), 1));
  const x = i80f48ToNumber(m.reserveYes) * (lEff / lLast);
  const y = i80f48ToNumber(m.reserveNo) * (lEff / lLast);
  const price = priceFromReserves(x, y, lEff);
  const q = estimateSwapOutput(x, y, lEff, 10_000_000 * 0.98, "yes");
  console.log("on-chain: winningSide", m.winningSide, "| YES price", (price * 100).toFixed(1) + "%", "| quote 10 mUSDC -> YES out", (q.output / 1e6).toFixed(2));
  console.log("GAMEPATH OK");
})().catch(e => console.log("FATAL:", e.message.slice(0, 200)));
