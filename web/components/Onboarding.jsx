"use client";
import { useEffect, useState } from "react";

const FLAG = "yessolno.onboarded.v1";

const CARDS = [
  {
    title: "Call it.",
    body: "SOL — up or down in the next 5 minutes? Pick a side, pick an amount, done.",
    visual: "call",
  },
  {
    title: "The oracle settles it.",
    body: "When the round closes, the Pyth price feed decides — read on-chain by an automated keeper. No human touches the result.",
    visual: "oracle",
  },
  {
    title: "Win? Claim it.",
    body: "Winning tokens pay out in one tap. You start with 1,000 play-money mUSDC — this is devnet, no real funds, ever.",
    visual: "claim",
  },
];

function Visual({ kind }) {
  if (kind === "call") {
    return (
      <div className="ob-visual">
        <span className="coin big" aria-hidden="true"><span className="coin-inner"><span className="coin-face coin-front">▲</span><span className="coin-face coin-back">▼</span></span></span>
        <div className="ob-mini-actions">
          <span className="ob-yes">▲ YES · 52%</span>
          <span className="ob-no">▼ NO · 48%</span>
        </div>
      </div>
    );
  }
  if (kind === "oracle") {
    return (
      <div className="ob-visual ob-receipt">
        <div className="ob-row"><span>Round opened</span><b>$72.67</b></div>
        <div className="ob-row"><span>Round closed</span><b>$72.54</b></div>
        <div className="ob-row"><span>Result</span><b className="w-no">▼ NO wins</b></div>
        <div className="ob-stamp">PYTH VERIFIED ✓</div>
      </div>
    );
  }
  return (
    <div className="ob-visual ob-receipt">
      <div className="ob-row"><span>Your position</span><b className="w-yes">18.27 YES</b></div>
      <div className="ob-row"><span>Result</span><b className="w-yes">▲ YES wins</b></div>
      <div className="ob-claim">Claim 18.27 mUSDC</div>
      <div className="ob-note-sm">1 tap · straight to your play wallet</div>
    </div>
  );
}

export function IntroButton({ className }) {
  return (
    <button
      type="button"
      className={className || "mini-btn"}
      onClick={() => window.dispatchEvent(new Event("yessolno:show-intro"))}
    >
      Replay the intro
    </button>
  );
}

export default function Onboarding() {
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    try { if (!localStorage.getItem(FLAG)) setOpen(true); } catch { /* private mode — just don't show */ }
    const show = () => { setIdx(0); setOpen(true); };
    window.addEventListener("yessolno:show-intro", show);
    return () => window.removeEventListener("yessolno:show-intro", show);
  }, []);

  function close() {
    try { localStorage.setItem(FLAG, "1"); } catch { /* ignore */ }
    setOpen(false);
  }

  if (!open) return null;
  const last = idx === CARDS.length - 1;
  return (
    <div className="ob-overlay" role="dialog" aria-modal="true" aria-label="How YesSOLNo works">
      <div className="ob-card">
        <button className="ob-skip" type="button" onClick={close}>Skip</button>
        <div className="ob-track" style={{ transform: `translateX(-${idx * 100}%)` }}>
          {CARDS.map((c) => (
            <div className="ob-slide" key={c.title}>
              <Visual kind={c.visual} />
              <h3 className="ob-title">{c.title}</h3>
              <p className="ob-body">{c.body}</p>
            </div>
          ))}
        </div>
        <div className="ob-dots">
          {CARDS.map((c, i) => (
            <span key={c.title} className={`ob-dot ${i === idx ? "on" : ""}`} />
          ))}
        </div>
        <button className="btn-claim" type="button" onClick={() => (last ? close() : setIdx(idx + 1))}>
          {last ? "Start playing" : "Next"}
        </button>
      </div>
    </div>
  );
}
