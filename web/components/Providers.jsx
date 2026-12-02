"use client";
import { LazorkitProvider } from "@lazorkit/wallet";

export default function Providers({ children }) {
  return (
    <LazorkitProvider rpcUrl="https://api.devnet.solana.com" cluster="devnet">
      {children}
    </LazorkitProvider>
  );
}
