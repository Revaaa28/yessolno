"use client";
// LazorKit's LazorkitProvider (@lazorkit/wallet 3.4.1) is intentionally NOT
// mounted: it enters a max-update-depth render loop (React #185) on mount —
// bisected 2026-12-02 (page renders cleanly with every other component live;
// crash returns the moment the provider mounts; no network storm, pure
// render loop). The passkey integration code (ix builders in lib/game.js)
// stays in the repo, simulation-verified; live connect is paused until the
// SDK loop is fixed upstream. Guest play is the product's front door anyway.
export default function Providers({ children }) {
  return <>{children}</>;
}
