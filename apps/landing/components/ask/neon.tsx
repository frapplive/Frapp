import styles from "./bowling-alley.module.css";

function Tubes({
  edge,
  letters,
  width,
  halo = 0,
}: {
  edge: string;
  letters: string;
  width: number;
  halo?: number;
}) {
  return (
    <>
      <rect
        x="10"
        y="10"
        width="280"
        height="150"
        rx="75"
        fill="none"
        stroke={edge}
        strokeWidth={width}
      />
      <g
        fill={letters}
        stroke={letters}
        strokeWidth={halo}
        strokeLinejoin="round"
        textAnchor="middle"
        fontSize="48"
        fontWeight="500"
        letterSpacing=".48"
      >
        <text x="150" y="78">
          Lakeside
        </text>
        <text x="150" y="127">
          Lanes
        </text>
      </g>
    </>
  );
}

/** The bowling alley's sign, which comes on with the event. */
export function Neon() {
  return (
    <svg className={styles.neon} viewBox="0 0 300 170" aria-hidden="true">
      <rect x="2" y="2" width="296" height="166" rx="83" fill="#7c2f1f" />
      <Tubes edge="#9a4a36" letters="#a8573f" width={5} />
      <g className={styles.on}>
        <g opacity=".3">
          <Tubes edge="#5fe0d8" letters="#ffe08a" width={15} halo={9.3} />
        </g>
        <Tubes edge="#5fe0d8" letters="#ffe9ae" width={5} />
      </g>
    </svg>
  );
}
