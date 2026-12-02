"use client";
import { useEffect, useState } from "react";

const FALLBACK = [
  { html: <>SOL 5m · $72.67 → $72.54 · <span className="w-no">NO won</span> · Pyth verified ✓</> },
  { html: <>Keeper online · a round settles <b>every 5 minutes</b></> },
  { html: <><b>0</b> manual resolutions — the oracle decides</> },
  { html: <>BTC rounds live · 15m + 1h</> },
  { html: <>Devnet · play money · <b>no wallet install</b></> },
];

export default function Ticker() {
  const [items, setItems] = useState(FALLBACK);
  useEffect(() => {
    fetch("https://api.github.com/repos/Revaaa28/yessolno/contents/state/stats.json?ref=master", { headers: { accept: "application/vnd.github.raw+json" } }).catch(() => fetch(`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/stats.json`))
      .then((r) => r.json())
      .then((s) => {
        if (Array.isArray(s.recent) && s.recent.length) {
          setItems(s.recent.map((t) => ({ html: <>{t}</> })));
        }
      })
      .catch(() => {});
  }, []);
  const row = [...items, ...items];
  return (
    <div className="ticker" aria-hidden="true">
      <div className="ticker-track">
        {row.map((it, i) => (
          <span className="tick-item" key={i}>{it.html}</span>
        ))}
      </div>
    </div>
  );
}
