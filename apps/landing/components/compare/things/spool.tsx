const PINK = "#c0567e";
const TURNS = Array.from({ length: 8 }, (_, i) => -29 + i * 9);

/** A spool with some of it pulled out: threads. */
export function Spool() {
  return (
    <>
      <g fill="#a8703d">
        <rect x="-26" y="-46" width="52" height="10" rx="4" />
        <rect x="-26" y="34" width="52" height="10" rx="4" />
      </g>
      <path d="M-20-36H20V34H-20Z" fill={PINK} />
      <path
        d={TURNS.map((y) => `M-20 ${y}Q0 ${y + 6} 20 ${y}`).join("")}
        fill="none"
        stroke={`color-mix(in srgb, ${PINK}, #fff 28%)`}
        strokeWidth="2.4"
      />
      <path
        d="M20 26C52 26 30 56 58 48"
        fill="none"
        stroke={PINK}
        strokeWidth="3.4"
        strokeLinecap="round"
      />
    </>
  );
}

export function SpoolShadow() {
  return <path d="M-26-46H26V44H-26Z" />;
}
