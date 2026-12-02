"use client";
import { useState } from "react";
import { useWallet } from "@lazorkit/wallet";

function short(pk) {
  const s = pk.toBase58();
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}

// Optional passkey sign-in (LazorKit smart wallet). The game is fully playable
// as a guest — this is the "real account" door for players who want one.
export default function PasskeyButton() {
  const { connect, disconnect, isConnected, isConnecting, vaultPubkey } = useWallet();
  const [err, setErr] = useState("");

  if (isConnected && vaultPubkey) {
    return (
      <button
        className="btn-ghost"
        type="button"
        title={`Passkey wallet ${vaultPubkey.toBase58()} — tap to disconnect`}
        onClick={() => disconnect().catch(() => {})}
      >
        🔑 {short(vaultPubkey)}
      </button>
    );
  }
  return (
    <button
      className="btn-ghost"
      type="button"
      disabled={isConnecting}
      title={err || "Sign in with Face ID, fingerprint or PIN"}
      onClick={async () => {
        setErr("");
        try { await connect(); }
        catch (e) { setErr(String(e.message || e).slice(0, 90)); }
      }}
    >
      {isConnecting ? "Connecting…" : "🔑 Passkey"}
    </button>
  );
}
