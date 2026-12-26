const CUPS = [
  { place: "translate(-38 -8) rotate(24)", fill: "#e2674a" },
  { place: "translate(38 -12) rotate(-158)", fill: "#4f8fd0" },
];

/** Two paper cups on a string: a chat. */
export function Cups() {
  return (
    <>
      <path
        d="M-34 14C-20 52 6 40 0 12-6-14 20-26 33-8"
        fill="none"
        stroke="#f3ecdc"
        strokeWidth="3"
        strokeLinecap="round"
      />
      {CUPS.map(({ place, fill }) => (
        <g key={fill} transform={place}>
          <path d="M-19-24H19L15 24H-15Z" fill={fill} />
          <path d="M-19-24H19l-.8 9H-18.2Z" fill="#fff" opacity=".35" />
          <path d="M-16.8 4H16.8L16 13H-16Z" fill="#fff" opacity=".55" />
          <ellipse cy="24" rx="15" ry="4" opacity=".18" />
          <circle cy="24" r="2.6" fill="#fff" />
        </g>
      ))}
    </>
  );
}

export function CupsShadow() {
  return CUPS.map(({ place, fill }) => (
    <path key={fill} d="M-19-24H19L15 26H-15Z" transform={place} />
  ));
}
