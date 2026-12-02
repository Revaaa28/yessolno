import Logo from "../components/Logo";
import RoundCard from "../components/RoundCard";
import Reveal from "../components/Reveal";
import Ticker from "../components/Ticker";
import Stats from "../components/Stats";
import PasskeyButton from "../components/PasskeyButton";
import Onboarding, { IntroButton } from "../components/Onboarding";

const STEPS = [
  {
    n: "01",
    title: "Call it.",
    body: "SOL up or down in the next 5 minutes? Pick YES or NO. Your price comes from the pm-AMM curve, live, the moment you tap.",
  },
  {
    n: "02",
    title: "The oracle settles it.",
    body: "When the round closes, the keeper reads Pyth's price feed on-chain and resolves the market. No human in the loop, ever.",
  },
  {
    n: "03",
    title: "Claim your winnings.",
    body: "Called it right? Your payout is one tap. Every round's start price, end price and resolve transaction stay public on-chain.",
  },
];

const FEATURES = [
  { title: "Five-minute rounds", body: "A fresh SOL round every 5 minutes, plus 15-minute and 1-hour rounds for SOL and BTC." },
  { title: "pm-AMM pricing", body: "Positions are priced by Predict's pm-AMM, whose liquidity deepens and decays with time to expiry — built for short rounds." },
  { title: "Tradable positions", body: "Change your mind mid-round? Sell your YES or NO back to the pool before the clock runs out." },
  { title: "Oracle resolution", body: "Pyth publish times decide every round. Start price, end price, verdict — all verifiable on-chain." },
  { title: "Be the house", body: "Provide liquidity to a round and earn its trading fees, with pm-AMM's time-scaled liquidity working for you." },
  { title: "No wallet install", body: "Play in the browser with play money. Nothing to install, nothing real at risk, everything on devnet." },
];

const FAQ = [
  {
    q: "Is this real money?",
    a: "No. YesSOLNo runs on Solana devnet with mock USDC — play money only. It exists to prove the product end-to-end: real markets, real pricing, real oracle settlement, fake money.",
  },
  {
    q: "Who decides whether YES or NO wins?",
    a: "The Pyth price feed, read on-chain by an automated keeper. YES wins when the first Pyth price published at or after the round's close is higher than the price at the round's open. A tie resolves NO — stated up front, before you play.",
  },
  {
    q: "What is pm-AMM?",
    a: "A prediction-market AMM from Paradigm, implemented on Solana by Predict. Its liquidity scales with the square root of time left in the market, which makes it unusually good at pricing very short expiries — exactly what 5-minute rounds need.",
  },
  {
    q: "Can I lose my deposit?",
    a: "There is no deposit. You start with play-money mUSDC from the faucet, and rounds are settled in the same play money.",
  },
];

export default function Home() {
  return (
    <>
      <div className="backdrop" aria-hidden="true">
        <div className="glow glow-purple" />
        <div className="glow glow-green" />
        <div className="glow glow-red" />
        <div className="dotgrid" />
      </div>

      <header className="topbar">
        <Logo />
        <div className="top-actions">
          <PasskeyButton />
          <a href="#play"><button className="btn-pill" type="button">Start playing</button></a>
        </div>
      </header>

      <main>
        <section className="hero" id="play">
          <div>
            <span className="badge rise rise-1"><span className="dot" /> LIVE — new SOL round every 5 minutes</span>
            <h1 className="headline rise rise-2">Up or down?<br /><span className="green">Call it.</span></h1>
            <p className="sub rise rise-3">
              Five-minute SOL prediction rounds, priced by pm-AMM and settled by the Pyth oracle.
              No wallet. No signup. Play money on devnet.
            </p>
            <div className="hero-stats rise rise-3">
              <div className="hero-stat"><b>5 min</b><span>per SOL round</span></div>
              <div className="hero-stat"><b>Pyth</b><span>settles every round</span></div>
              <div className="hero-stat"><b>0</b><span>manual resolutions</span></div>
            </div>
          </div>

          <div className="phone-wrap rise rise-2">
            <div className="chip chip-a">▲ YES wins — Round #127<small>Pyth verified ✓</small></div>
            <div className="phone">
              <div className="phone-screen">
                <RoundCard />
              </div>
            </div>
            <div className="chip chip-b">+16.10 mUSDC<small>claimed · 1 tap</small></div>
          </div>
        </section>

        <Ticker />

        <section className="section">
          <Reveal>
          <div className="kicker">How it works</div>
          <h2>Three steps. No wallet install.</h2>
          <p className="steps-intro-link"><IntroButton /></p>
          <div className="steps">
            {STEPS.map((s) => (
              <div className="step" key={s.n}>
                <div className="num">{s.n}</div>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </div>
            ))}
          </div>
          </Reveal>
        </section>

        <section className="section">
          <Reveal>
          <h2>Everything a round needs.</h2>
          <div className="grid">
            {FEATURES.map((f) => (
              <div className="feature" key={f.title}>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </div>
            ))}
          </div>
          </Reveal>
        </section>

        <Stats />

        <section className="section">
          <Reveal>
          <h2>Honest note.</h2>
          <div className="honest">
            <p>
              <b>This is devnet.</b> Every token here is play money with no real-world value, and the
              traction numbers above are play-money activity, stated as such.
            </p>
            <p>
              <b>Ties resolve NO.</b> If the closing Pyth price exactly equals the opening price, NO
              wins. The rule is public before you play, and every round's prices stay on-chain for
              anyone to check.
            </p>
          </div>
          </Reveal>
        </section>

        <section className="section">
          <Reveal>
          <h2>Questions.</h2>
          <div className="faq">
            {FAQ.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
          </Reveal>
        </section>

        <section className="final-cta">
          <h2>Your call.<br />Every 5 minutes.</h2>
          <p>The next round is already counting down.</p>
          <a href="#play"><button className="btn-pill btn-big" type="button">Start playing</button></a>
        </section>
      </main>
      <Onboarding />

      <footer>
        YesSOLNo — built for the Solana Perps &amp; Prediction Markets Hackathon.
        Markets by <a href="https://pm-amm-devnet.vercel.app" target="_blank" rel="noreferrer">pm-AMM (Predict)</a>,
        prices by Pyth, all on Solana devnet.
      </footer>
    </>
  );
}
