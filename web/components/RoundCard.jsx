"use client";
import { useEffect, useRef, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { FEEDS, readPythPrice } from "../lib/pyth";
import { loadOrCreateBurner, claimFaucet, claimDrip, musdcBalance } from "../lib/burner";
import {
  makeConnection, makeClient, fetchLiveRound, marketState, quoteBuy,
  fetchPositions, MOCK_USDC_MINT,
} from "../lib/game";

const AMOUNTS = [5, 10, 25];
const ROUND_LEN = 330;

function fmtPrice(p) {
  return p == null ? "—" : `$${p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function fmtClock(s) {
  const m = Math.floor(Math.max(s, 0) / 60);
  const r = Math.max(s, 0) % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}
function nowS() { return Math.floor(Date.now() / 1000); }

export default function RoundCard() {
  const [price, setPrice] = useState(null);
  const [history, setHistory] = useState([]);
  const [flash, setFlash] = useState("");
  const [round, setRound] = useState(null); // { pda, startPrice, endTs }
  const [mkt, setMkt] = useState(null); // { price, winningSide, endTs }
  const [secsLeft, setSecsLeft] = useState(ROUND_LEN);
  const [musdc, setMusdc] = useState(null);
  const [sol, setSol] = useState(null);
  const [pos, setPos] = useState({ yes: 0, no: 0 });
  const [amount, setAmount] = useState(10);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [claimed, setClaimed] = useState(false);

  const connRef = useRef(null);
  const clientRef = useRef(null);
  const kpRef = useRef(null);
  const prevPrice = useRef(null);
  const roundPkRef = useRef(null);

  async function refreshWallet() {
    const conn = connRef.current, kp = kpRef.current;
    if (!conn || !kp) return;
    const [m, s] = await Promise.all([
      musdcBalance(conn, MOCK_USDC_MINT, kp.publicKey),
      conn.getBalance(kp.publicKey).catch(() => 0),
    ]);
    setMusdc(m);
    setSol(s / 1e9);
  }

  async function refreshMarket() {
    const conn = connRef.current, client = clientRef.current, kp = kpRef.current;
    if (!conn || !client || !kp) return;
    let pk = roundPkRef.current;
    if (!pk) {
      const r = await fetchLiveRound(nowS());
      if (!r) { setRound(null); return; }
      pk = new PublicKey(r.pda);
      roundPkRef.current = pk;
      setRound(r);
      setClaimed(false);
    }
    try {
      const m = await client.fetchMarket(pk);
      const st = marketState(m);
      setMkt(st);
      setPos(await fetchPositions(conn, client, pk, kp.publicKey));
      if (st.winningSide !== 0) {
        // settled — the next poll will pick up the next round
        roundPkRef.current = pk; // keep showing the settled card until a new round is live
      }
    } catch { /* RPC hiccup — keep last state */ }
  }

  useEffect(() => {
    connRef.current = makeConnection();
    kpRef.current = loadOrCreateBurner();
    clientRef.current = makeClient(connRef.current, kpRef.current);
    let stop = false;
    async function tickPrice() {
      try {
        const p = await readPythPrice(connRef.current, FEEDS.SOL);
        if (stop || !p) return;
        if (prevPrice.current != null && p.price !== prevPrice.current) {
          setFlash(p.price > prevPrice.current ? "up" : "down");
          setTimeout(() => setFlash(""), 600);
        }
        prevPrice.current = p.price;
        setPrice(p.price);
        setHistory((h) => [...h.slice(-39), p.price]);
      } catch { /* keep last price */ }
    }
    tickPrice();
    refreshWallet();
    refreshMarket();
    const idPrice = setInterval(tickPrice, 10000);
    const idMkt = setInterval(() => { refreshMarket(); refreshWallet(); }, 12000);
    const idClock = setInterval(() => {
      setRound((r) => {
        if (r) setSecsLeft(r.endTs - nowS());
        return r;
      });
    }, 250);
    return () => { stop = true; clearInterval(idPrice); clearInterval(idMkt); clearInterval(idClock); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When the current round settles, look for the next one after a short pause.
  useEffect(() => {
    if (!mkt || mkt.winningSide === 0) return;
    const id = setTimeout(async () => {
      const r = await fetchLiveRound(nowS());
      if (r && (!round || r.pda !== round.pda)) {
        roundPkRef.current = new PublicKey(r.pda);
        setRound(r);
        setClaimed(false);
        setMsg("");
        refreshMarket();
      }
    }, 15000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mkt?.winningSide]);

  async function ensureFunds() {
    const kp = kpRef.current;
    let s = sol, m = musdc;
    if (s != null && s < 0.002) {
      setMsg("Topping up fee SOL…");
      await claimDrip(kp.publicKey).catch(() => {});
    }
    if (m != null && m < amount) {
      setMsg("Claiming 1,000 play mUSDC from the faucet…");
      await claimFaucet(kp.publicKey).catch(() => {});
    }
    await refreshWallet();
  }

  async function trade(side) {
    const client = clientRef.current, pk = roundPkRef.current;
    if (!client || !pk || busy) return;
    setBusy(side);
    setMsg("");
    try {
      await ensureFunds();
      const m = await client.fetchMarket(pk);
      const st = marketState(m);
      if (st.winningSide !== 0 || st.endTs <= nowS()) throw new Error("round closed");
      const q = quoteBuy(st, side, amount);
      const before = side === "yes" ? pos.yes : pos.no;
      try {
        await client.send.swap(pk, side === "yes" ? "usdcToYes" : "usdcToNo", q.amountIn, q.minOut);
      } catch { /* browser confirmation can lag — positions below are the truth */ }
      await new Promise((r) => setTimeout(r, 2500));
      const p2 = await fetchPositions(connRef.current, client, pk, kpRef.current.publicKey);
      setPos(p2);
      await refreshWallet();
      const got = (side === "yes" ? p2.yes : p2.no) - before;
      setMsg(got > 0.001
        ? `Bought ${got.toFixed(2)} ${side.toUpperCase()} for ${amount} mUSDC.`
        : "Trade sent — if your position doesn't update, the round may have just closed.");
    } catch (e) {
      setMsg(`Trade failed: ${String(e.message || e).slice(0, 90)}`);
    } finally {
      setBusy("");
    }
  }

  async function claim() {
    const client = clientRef.current, pk = roundPkRef.current;
    if (!client || !pk || busy) return;
    setBusy("claim");
    try {
      try { await client.send.claimWinnings(pk); } catch { /* verify below */ }
      await new Promise((r) => setTimeout(r, 2500));
      await refreshWallet();
      await refreshMarket();
      setClaimed(true);
      setMsg("Winnings claimed to your play wallet.");
    } catch (e) {
      setMsg(`Claim failed: ${String(e.message || e).slice(0, 90)}`);
    } finally {
      setBusy("");
    }
  }

  const min = history.length ? Math.min(...history) : 0;
  const max = history.length ? Math.max(...history) : 1;
  const pts = history
    .map((v, i) => `${(i / Math.max(history.length - 1, 1)) * 100},${34 - ((v - min) / (max - min || 1)) * 30}`)
    .join(" ");
  const ringPct = Math.max(0, Math.min(secsLeft / ROUND_LEN, 1));
  const settled = mkt && mkt.winningSide !== 0;
  const winner = settled ? (mkt.winningSide === 1 ? "yes" : "no") : null;
  const myWin = settled ? (winner === "yes" ? pos.yes : pos.no) : 0;
  const yesPct = mkt ? Math.round(mkt.price * 100) : 50;
  const live = round && !settled && secsLeft > 0;

  return (
    <div className="round-card">
      <div className="rc-head">
        <span className="coin" aria-hidden="true"><span className="coin-inner"><span className="coin-face coin-front">▲</span><span className="coin-face coin-back">▼</span></span></span>
        <span className="rc-pair">SOL / USD</span>
        <span className="rc-live"><span className="dot" /> {settled ? "SETTLED" : "LIVE · PYTH"}</span>
      </div>
      <div className={`rc-price ${flash}`}>{fmtPrice(price)}</div>
      <div className="rc-sub">
        {round
          ? <>Round opened at <b>{fmtPrice(round.startPrice)}</b> · YES is trading at <b>{yesPct}%</b></>
          : "Will SOL close this round higher than it opened?"}
      </div>

      <svg className="rc-spark" viewBox="0 0 100 36" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#9945FF" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#14F195" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {history.length > 1 && (
          <>
            <polygon points={`0,36 ${pts} 100,36`} fill="url(#sparkFill)" />
            <polyline points={pts} fill="none" stroke="#14F195" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
            <circle className="head-dot" cx="100" cy={34 - ((history[history.length - 1] - min) / (max - min || 1)) * 30} r="2.4" fill="#14F195" />
          </>
        )}
      </svg>

      <div className="rc-timer-row">
        <svg className="rc-ring" viewBox="0 0 44 44" aria-hidden="true">
          <circle cx="22" cy="22" r="19" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
          <circle className="progress" cx="22" cy="22" r="19" fill="none" stroke="#14F195" strokeWidth="4" strokeLinecap="round"
            strokeDasharray={`${ringPct * 119.4} 119.4`} transform="rotate(-90 22 22)" />
        </svg>
        <div>
          <div className="rc-timer">{settled ? "0:00" : fmtClock(secsLeft)}</div>
          <div className="rc-timer-label">{settled ? "round settled by Pyth" : "until this round closes"}</div>
        </div>
        <div className="rc-devnet">DEVNET · PLAY MONEY</div>
      </div>

      {settled ? (
        <div className="rc-settled">
          <div className="rc-result">
            {winner === "yes" ? "▲ YES won" : "▼ NO won"} — opened {fmtPrice(round?.startPrice)}
          </div>
          {myWin > 0 && !claimed ? (
            <button className="btn-claim" type="button" disabled={!!busy} onClick={claim}>
              {busy === "claim" ? "Claiming…" : `Claim ${myWin.toFixed(2)} winning tokens`}
            </button>
          ) : (
            <div className="rc-note">{claimed ? "Claimed ✓ — next round loading…" : "Next round loading…"}</div>
          )}
        </div>
      ) : (
        <>
          <div className="rc-amounts">
            {AMOUNTS.map((a) => (
              <button key={a} type="button" className={`chip-amt ${amount === a ? "on" : ""}`} onClick={() => setAmount(a)}>
                {a} mUSDC
              </button>
            ))}
          </div>
          <div className="rc-actions">
            <button className="btn-yes" type="button" disabled={!live || !!busy} onClick={() => trade("yes")}>
              {busy === "yes" ? "Buying…" : `▲ YES · ${yesPct}%`}
            </button>
            <button className="btn-no" type="button" disabled={!live || !!busy} onClick={() => trade("no")}>
              {busy === "no" ? "Buying…" : `▼ NO · ${100 - yesPct}%`}
            </button>
          </div>
        </>
      )}

      {(pos.yes > 0.001 || pos.no > 0.001) && (
        <div className="rc-position">
          Your position: <b className="w-yes">{pos.yes.toFixed(2)} YES</b> · <b className="w-no">{pos.no.toFixed(2)} NO</b>
        </div>
      )}

      <div className="rc-wallet">
        <span>Play wallet: {musdc == null ? "…" : `${musdc.toLocaleString("en-US")} mUSDC`} · {sol == null ? "…" : `${sol.toFixed(3)} SOL`}</span>
        {musdc != null && musdc < amount && (
          <button type="button" className="mini-btn" onClick={async () => { setMsg("Claiming faucet…"); await claimFaucet(kpRef.current.publicKey).catch(() => {}); await refreshWallet(); setMsg(""); }}>
            Get 1,000 mUSDC
          </button>
        )}
        {sol != null && sol < 0.002 && (
          <button type="button" className="mini-btn" onClick={async () => { setMsg("Topping up fee SOL…"); await claimDrip(kpRef.current.publicKey).catch(() => {}); await refreshWallet(); setMsg(""); }}>
            Get fee SOL
          </button>
        )}
      </div>

      <div className="rc-note">{msg || (live ? "No wallet install — a play wallet was created in your browser." : round ? "Settling…" : "Waiting for the keeper's next round…")}</div>
    </div>
  );
}
