import "./globals.css";
import Providers from "../components/Providers";

export const metadata = {
  title: "YesSOLNo — SOL, up or down? Call it. Every 5 minutes.",
  description:
    "Five-minute SOL prediction rounds on Solana devnet. Priced by pm-AMM, settled automatically by the Pyth oracle. No wallet. No signup. Play money on devnet.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,600;12..96,700;12..96,800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
