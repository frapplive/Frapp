const TIN = "#6fa9a2";
const darker = (share: number) => `color-mix(in srgb, ${TIN}, #000 ${share}%)`;

/** A wind-up robot: bots. */
export function Robot() {
  return (
    <>
      <path d="M-30-6H30V38H-30Z" fill={TIN} />
      <path
        d="M-22 38h16v12h-20q0-8 4-12ZM22 38H6v12h20q0-8-4-12Z"
        fill={darker(35)}
      />
      <path
        d="M-30 2h-12q-6 0-6 6v14M30 2h12q6 0 6 6v14"
        fill="none"
        stroke={darker(25)}
        strokeWidth="8"
        strokeLinecap="round"
      />
      <rect
        x="-24"
        y="-44"
        width="48"
        height="36"
        rx="7"
        fill={`color-mix(in srgb, ${TIN}, #fff 16%)`}
      />
      <path d="M0-44v-9" stroke="#241f2c" strokeWidth="3" />
      <circle cy="-55" r="5" fill="#e0a63a" />
      <rect x="-17" y="-34" width="34" height="13" rx="6.5" fill="#241f2c" />
      <g fill="#9ff0e4">
        <circle cx="-8" cy="-27.5" r="3.6" />
        <circle cx="8" cy="-27.5" r="3.6" />
      </g>
      <rect x="-16" y="6" width="32" height="18" rx="3" fill={darker(30)} />
      <circle cx="-8" cy="15" r="3.5" fill="#e2674a" />
      <circle cx="2" cy="15" r="3.5" fill="#e0a63a" />
      <path
        d="M8 11h5M8 15h5M8 19h5"
        stroke="#fff"
        strokeOpacity=".6"
        strokeWidth="2"
      />
    </>
  );
}

export function RobotShadow() {
  return <path d="M-24-44H24V-8H30V50H-30V-8H-24Z" />;
}
