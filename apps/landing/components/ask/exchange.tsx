import { useId } from "react";

const WIDTH = 2600;
const FLOOR = 446;
const BOARDS = Array.from({ length: 12 }, (_, i) => 40 + i * 212);
/** The sockets on each of them, a row at a time. */
const SOCKETS = Array.from({ length: 30 }, (_, i) => ({
  row: Math.floor(i / 6),
  column: i % 6,
  x: 34 + (i % 6) * 23.6,
  y: 168 + Math.floor(i / 6) * 27,
}));

/** The rest of the exchange along the wall behind you: the same boards, out of the light. */
export function Exchange({ className }: { className?: string }) {
  const board = useId();
  return (
    <svg className={className} viewBox={`0 0 ${WIDTH} 520`} aria-hidden="true">
      <defs>
        <g id={board}>
          <path
            d={`M0 ${FLOOR}V132q0-14 14-14h46q30-22 66 0h46q14 0 14 14V${FLOOR}Z`}
            fill="#4b3560"
          />
          <rect x="16" y="146" width="154" height="150" rx="5" fill="#33254a" />
          <path d="M-6 318H192l10 26H-16Z" fill="#5a4070" />
          <path
            d={SOCKETS.map(({ x, y }) => `M${x} ${y}h0`).join("")}
            stroke="#241a36"
            strokeWidth="9.2"
            strokeLinecap="round"
          />
          <rect x="18" y="360" width="150" height="66" rx="4" fill="#3d2b52" />
        </g>
      </defs>
      {BOARDS.map((left, i) => (
        <g key={left} transform={`translate(${left})`}>
          <use href={`#${board}`} />
          {SOCKETS.filter(
            ({ row, column }) => (row * 7 + column * 3 + i * 5) % 11 === 0,
          ).map(({ x, y }) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="4.6" fill="#e2b04f" />
          ))}
        </g>
      ))}
      <path d={`M0 ${FLOOR}H${WIDTH}v74H0Z`} fill="#4a2c33" />
      <path d={`M0 ${FLOOR}H${WIDTH}v8H0Z`} fill="#6d4648" />
      <g stroke="#38202a" strokeWidth="2.5">
        {Array.from({ length: 22 }, (_, i) => 20 + i * 118).map((x) => (
          <path
            key={x}
            d={`M${x} ${FLOOR + 8}l${Math.round((x - WIDTH / 2) * 0.12)} 66`}
          />
        ))}
      </g>
    </svg>
  );
}
