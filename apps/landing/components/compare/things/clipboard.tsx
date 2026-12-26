import { Face } from "../../building/face";

const BOARD = <rect x="-42" y="-52" width="84" height="108" rx="7" />;
const ROLL = [
  { who: "JP", name: 24, here: true },
  { who: "KT", name: 18, here: true },
  { who: "AC", name: 26, here: true },
  { who: "SW", name: 20, here: false },
];

/** A clipboard with the roll on it: attendance. */
export function Clipboard() {
  return (
    <>
      <g fill="#a8703d">{BOARD}</g>
      <path d="M-35-42H35V49H-35Z" fill="#fffaf0" />
      <g fill="#8b93a7">
        <path d="M-17-58h34v11q0 5-5 5h-24q-5 0-5-5Z" />
        <circle cy="-57" r="7" />
      </g>
      <circle cy="-57" r="3" fill="#a8703d" />
      {ROLL.map(({ who, name, here }, i) => (
        <g key={who} transform={`translate(0 ${-24 + i * 18})`}>
          <Face who={who} x={-22} y={0} r={7} outline={0.8} />
          <rect x="-9" y="-3" width={name} height="6" rx="3" fill="#c9bda4" />
          <path
            d={here ? "M21-1l3.5 4 7-8" : "M22 0h9"}
            fill="none"
            stroke={here ? "#3f8a5a" : "#b4a88e"}
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      ))}
    </>
  );
}

export function ClipboardShadow() {
  return BOARD;
}
