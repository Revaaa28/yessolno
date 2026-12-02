"use client";
import { useEffect, useRef, useState } from "react";

function Counter({ value, suffix }) {
  const [n, setN] = useState(0);
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (!entries[0].isIntersecting) return;
        obs.disconnect();
        const t0 = performance.now();
        const dur = 1200;
        (function step(t) {
          const k = Math.min((t - t0) / dur, 1);
          setN(Math.round(value * (1 - (1 - k) ** 3)));
          if (k < 1) requestAnimationFrame(step);
        })(t0);
      },
      { threshold: 0.4 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [value]);
  return (
    <span ref={ref}>
      {n.toLocaleString("en-US")}
      {suffix}
    </span>
  );
}

export default function Stats() {
  const [stats, setStats] = useState(null);
  useEffect(() => {
    fetch("https://api.github.com/repos/Revaaa28/yessolno/contents/state/stats.json?ref=master", { headers: { accept: "application/vnd.github.raw+json" } }).catch(() => fetch(`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/stats.json`))
      .then((r) => r.json())
      .then(setStats)
      .catch(() => setStats(null));
  }, []);
  if (!stats) return null;
  const items = [
    { v: stats.roundsResolved, label: "rounds resolved by the oracle" },
    { v: stats.trades, label: "trades placed" },
    { v: stats.volumeMusdc, label: "mUSDC traded", suffix: "" },
    { v: stats.manualResolutions, label: "manual resolutions. Ever." },
  ];
  return (
    <section className="stats">
      {items.map((it) => (
        <div className="stat" key={it.label}>
          <div className="stat-num"><Counter value={it.v} /></div>
          <div className="stat-label">{it.label}</div>
        </div>
      ))}
    </section>
  );
}
