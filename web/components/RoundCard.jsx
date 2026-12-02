"use client";
import { useEffect, useRef, useState } from "react";
import { Connection } from "@solana/web3.js";
import { FEEDS, readPythPrice } from "../lib/pyth";

const RPC = "https://api.devnet.solana.com";
const ROUND_SECS = 300;

function fmtPrice(p) {
  return p == null ? "—" : `$${p.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function fmtClock(s) {
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export default function RoundCard() {
  const [price, setPrice] = useState(null);
  const [history, setHistory] = useState([]);
  const [secsLeft, setSecsLeft] = useState(ROUND_SECS);
  const [flash, setFlash] = useState("");
  const prev = useRef(null);

  useEffect(() => {
    const conn = new Connection(RPC, "confirmed");
    let stop = false;
    async function tick() {
      try {
        const p = await readPythPrice(conn, FEEDS.SOL);
        if (stop || !p) return;
        if (prev.current != null && p.price !== prev.current) {
          setFlash(p.price > prev.current ? "up" : "down");
          setTimeout(() => setFlash(""), 600);
        }
        prev.current = p.price;
        setPrice(p.price);
        setHistory((h) => [...h.slice(-39), p.price]);
      } catch { /* devnet RPC hiccup — keep last price */ }
    }
    tick();
    const id = setInterval(tick, 10000);
    return () => { stop = true; clearInterval(id); };
  }, []);

  useEffect(() => {
    const id = setInterval(() => {
      const now = Math.floor(Date.now() / 1000);
      setSecsLeft(ROUND_SECS - (now % ROUND_SECS));
    }, 250);
    return () => clearInterval(id);
  }, []);

  const min = history.length ? Math.min(...history) : 0;
  const max = history.length ? Math.max(...history) : 1;
  const pts = history
    .map((v, i) => `${(i / Math.max(history.length - 1, 1)) * 100},${34 - ((v - min) / (max - min || 1)) * 30}`)
    .join(" ");
  const ringPct = secsLeft / ROUND_SECS;

  return (
    <div className="round-card">
      <div className="rc-head">
        <span className="coin" aria-hidden="true"><span className="coin-inner"><span className="coin-face coin-front">▲</span><span className="coin-face coin-back">▼</span></span></span>
        <span className="rc-pair">SOL / USD</span>
        <span className="rc-live"><span className="dot" /> LIVE · PYTH</span>
      </div>
      <div className={`rc-price ${flash}`}>{fmtPrice(price)}</div>
      <div className="rc-sub">Will SOL close this round higher than it opened?</div>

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
          <circle cx="22" cy="22" r="19" fill="none" stroke="#14F195" strokeWidth="4" strokeLinecap="round"
            className="progress" strokeDasharray={`${ringPct * 119.4} 119.4`} transform="rotate(-90 22 22)" />
        </svg>
        <div>
          <div className="rc-timer">{fmtClock(secsLeft)}</div>
          <div className="rc-timer-label">until this round closes</div>
        </div>
        <div className="rc-devnet">DEVNET · PLAY MONEY</div>
      </div>

      <div className="rc-actions">
        <button className="btn-yes" type="button" disabled>▲ YES — SOL goes up</button>
        <button className="btn-no" type="button" disabled>▼ NO — SOL goes down</button>
      </div>
      <div className="rc-note">First rounds open at launch — the keeper is warming up.</div>
    </div>
  );
}
