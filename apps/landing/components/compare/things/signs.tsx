/** The one in front last. */
const SIGNS = [
  { place: "translate(-31 -16) rotate(-12)", fill: "#4c9a68" },
  { place: "translate(32 -14) rotate(11)", fill: "#c0567e" },
  { place: "translate(1 4) rotate(-2)", fill: "#e0a63a" },
];
const BOARD = <rect x="-25" y="-24" width="50" height="40" rx="6" />;

/** Three little signs on sticks, a subject each: topics, or channels. */
export function Signs() {
  return SIGNS.map(({ place, fill }) => (
    <g key={fill} transform={place}>
      <path d="M-3 14h6V50l-3 6-3-6Z" fill="#b98a55" />
      <g fill={fill}>{BOARD}</g>
      <path
        d="M-4-14l-4 21M8-14L4 7M-13-7h26M-15 1h26"
        stroke="#fffaf0"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </g>
  ));
}

export function SignsShadow() {
  return (
    <>
      {SIGNS.map(({ place, fill }) => (
        <g key={fill} transform={place}>
          {BOARD}
        </g>
      ))}
      <path d="M-3 14h6V56h-6Z" transform={SIGNS[2]!.place} />
    </>
  );
}
