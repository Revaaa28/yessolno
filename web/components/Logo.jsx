// Split-coin mark (locked logo, concept D): circle split horizontally,
// green top with dark up-triangle, coral bottom with dark down-triangle,
// Solana-gradient ring. Wordmark: SOL in the Solana gradient.
export default function Logo({ size = 34, withWordmark = true }) {
  return (
    <span className="logo" aria-label="YesSOLNo">
      <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-hidden="true">
        <defs>
          <linearGradient id="solRing" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#9945FF" />
            <stop offset="100%" stopColor="#14F195" />
          </linearGradient>
          <clipPath id="coinClip">
            <circle cx="24" cy="24" r="19" />
          </clipPath>
        </defs>
        <circle cx="24" cy="24" r="21" fill="none" stroke="url(#solRing)" strokeWidth="3" />
        <g clipPath="url(#coinClip)">
          <rect x="5" y="5" width="38" height="19" fill="#14F195" />
          <rect x="5" y="24" width="38" height="19" fill="#FF5C5C" />
        </g>
        <path d="M24 13 L30 20 L18 20 Z" fill="#0A0E14" />
        <path d="M24 35 L18 28 L30 28 Z" fill="#0A0E14" />
      </svg>
      {withWordmark && (
        <span className="wordmark">
          Yes<span className="sol-grad">SOL</span>No
        </span>
      )}
    </span>
  );
}
