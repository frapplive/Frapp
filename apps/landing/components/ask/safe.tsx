import styles from "./vault.module.css";

const FOLDERS = [
  { x: -120, fill: "#d9a94c" },
  { x: -58, fill: "#c9973c" },
  { x: 4, fill: "#e8bf6c" },
  { x: 66, fill: "#c9973c" },
];
const BOLTS = Array.from({ length: 16 }, (_, i) => i * 22.5);
const SPOKES = Array.from({ length: 6 }, (_, i) => 30 + i * 60);

function Shelf({ y }: { y: number }) {
  return <path d={`M-150 ${y}H150`} stroke="#8a6a3a" strokeWidth="9" />;
}

/** What's in it: folders and boxes on three shelves, with the budget in front. */
function Inside() {
  return (
    <>
      <circle r="182" fill="#0f1c22" />
      <g clipPath="url(#ask-safe)">
        <rect
          x="-190"
          y="-190"
          width="380"
          height="380"
          fill="url(#ask-safe-light)"
        />
        <Shelf y={-40} />
        <Shelf y={52} />
        {FOLDERS.map(({ x, fill }) => (
          <path key={x} d={`M${x}-117h22l6 8h26v64h-54Z`} fill={fill} />
        ))}
        <g data-pipe="budget">
          <path d="M-92-32h70l12 16H92V48H-92Z" fill="#f7cf62" />
          <path d="M-92-6H92V44q0 4-4 4H-88q-4 0-4-4Z" fill="#fbdc86" />
          <text y="32" fill="#3a2708" fontSize="30">
            Budget
          </text>
        </g>
        <rect x="-120" y="86" width="62" height="42" rx="4" fill="#5b727f" />
        <rect x="-46" y="78" width="80" height="50" rx="4" fill="#6f8896" />
        <rect x="46" y="86" width="66" height="42" rx="4" fill="#5b727f" />
        <Shelf y={130} />
      </g>
    </>
  );
}

function Door() {
  return (
    <g className={styles.door}>
      <circle r="196" fill="#8fa7b5" stroke="#c9d8e0" strokeWidth="5" />
      <circle r="170" fill="#6f8896" stroke="#4d6472" strokeWidth="4" />
      {BOLTS.map((turn) => (
        <circle
          key={turn}
          cx="183"
          r="6.5"
          fill="#dbe6ec"
          stroke="#5b727f"
          strokeWidth="1.5"
          transform={`rotate(${turn})`}
        />
      ))}
      <rect x="-67" y="-106" width="134" height="44" rx="6" fill="#d6ab55" />
      <rect x="-62" y="-101" width="124" height="34" rx="3" fill="#fbf4e2" />
      <text y="-76" fill="#2b2118" fontSize="24">
        Budget
      </text>
      <g transform="translate(0 34)">
        <g className={styles.wheel}>
          {SPOKES.map((turn) => (
            <g key={turn} transform={`rotate(${turn})`}>
              <path
                d="M0 0H84"
                stroke="#d6ab55"
                strokeWidth="13"
                strokeLinecap="round"
              />
              <circle cx="84" r="12" fill="#f0c874" />
            </g>
          ))}
          <circle r="50" fill="none" stroke="#d6ab55" strokeWidth="12" />
          <circle r="24" fill="#f0c874" />
          <circle r="11" fill="#a77d2e" />
        </g>
      </g>
    </g>
  );
}

/** A round safe with the chapter's budget in it. */
export function Safe({ ref }: { ref: React.RefObject<SVGSVGElement | null> }) {
  return (
    <svg
      ref={ref}
      className={styles.safe}
      viewBox="-305 -230 610 460"
      textAnchor="middle"
      fontWeight="600"
      aria-hidden="true"
    >
      <defs>
        <clipPath id="ask-safe">
          <circle r="180" />
        </clipPath>
        <radialGradient id="ask-safe-light">
          <stop stopColor="#7a5a2c" />
          <stop offset="1" stopColor="#2c1f14" />
        </radialGradient>
      </defs>
      <circle r="224" fill="#0c2a31" />
      <circle r="218" fill="#d6ab55" />
      <circle r="204" fill="#7c5b22" />
      <Inside />
      <path d="M182-44h34v24h-34ZM182 20h34v24h-34Z" fill="#a77d2e" />
      <Door />
    </svg>
  );
}
