"use client";
import { useState } from "react";

// Passkey sign-in (LazorKit) is built and simulation-verified, but its SDK
// provider currently render-loops on mount (React #185, bisected 2026-12-02),
// so live connect is paused rather than risk the page. Guest play needs no
// signup at all — this button says so instead of failing silently.
export default function PasskeyButton() {
  const [note, setNote] = useState(false);
  return (
    <button
      className="btn-ghost"
      type="button"
      title="Passkey sign-in is paused — guest play needs no signup"
      onClick={() => {
        setNote(true);
        document.getElementById("play")?.scrollIntoView({ behavior: "smooth" });
        setTimeout(() => setNote(false), 4000);
      }}
    >
      {note ? "Guest play below — no signup ↓" : "🔑 Passkey"}
    </button>
  );
}
