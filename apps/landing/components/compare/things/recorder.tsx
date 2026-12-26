const REELS = [-24, 24];
const SPOKES = [0, 120, 240];
const BUTTONS = [-22, -3, 16, 35];

/** A tape recorder with what was said coming out of it, typed: minutes. */
export function Recorder() {
  return (
    <>
      <path d="M-24-60H36V2H-24Z" fill="#fffaf0" />
      <rect x="-14" y="-51" width="26" height="6" rx="3" fill="#6a56c0" />
      <path
        d="M-14-37H26M-14-28H26M-14-19H14"
        stroke="#c9bda4"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <rect x="-54" y="-10" width="108" height="62" rx="9" fill="#3c4055" />
      <rect x="-45" y="-2" width="90" height="34" rx="5" fill="#d9c9a5" />
      {REELS.map((x) => (
        <g key={x} transform={`translate(${x} 15)`}>
          <circle r="13" fill="#3c4055" />
          <circle r="5" fill="#fffaf0" />
          {SPOKES.map((turn) => (
            <path
              key={turn}
              d="M0-6v-4"
              transform={`rotate(${turn})`}
              stroke="#fffaf0"
              strokeWidth="2.6"
            />
          ))}
        </g>
      ))}
      <path d="M-11 11H11v8H-11Z" fill="#8f6a4a" />
      <circle cx="-38" cy="42" r="5.5" fill="#e2554a" />
      {BUTTONS.map((x) => (
        <rect
          key={x}
          x={x}
          y="38"
          width="14"
          height="8"
          rx="2.5"
          fill="#8b93a7"
        />
      ))}
    </>
  );
}

export function RecorderShadow() {
  return <path d="M-24-60H36V-10H54V52H-54V-10H-24Z" />;
}
