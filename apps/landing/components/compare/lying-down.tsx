import { SHIRTS, trousersOf } from "../building/clothes";
import { tintFor, YOU } from "../building/people";
import type { Point } from "../building/pipes";

/** Somebody lying on their front in the grass, seen from above, with their hands out in front of them. The origin is between their shoulders. */
export function LyingDown({
  who,
  turn,
  hands: [left, right],
}: {
  who: string;
  turn: number;
  hands: readonly [Point, Point];
}) {
  const tint = tintFor(who);
  const shirt = SHIRTS[who] ?? tint.shirt;
  const you = who === YOU;
  return (
    <g transform={`rotate(${turn})`}>
      <path
        d="M-30 60C-40 120-34 190-30 232H-8L-2 110 4 110 12 232H34C38 190 40 120 30 60Z"
        transform="translate(9 12)"
        fill="#0d2a18"
        opacity=".28"
      />
      <path
        d="M-32 60C-36 120-34 170-30 214H-8L-2 116H4L10 214H32C36 170 36 120 32 60Z"
        fill={trousersOf(who)}
      />
      <path
        d="M-32 208h26v26q0 6-6 6h-14q-6 0-6-6ZM8 208h26v26q0 6-6 6H14q-6 0-6-6Z"
        fill="#f4eee2"
      />
      {[
        { side: -1, hand: left },
        { side: 1, hand: right },
      ].map(({ side, hand: [x, y] }) => (
        <g key={side}>
          <path
            d={`M${side * 34} 14Q${side * 66} -4 ${x} ${y}`}
            fill="none"
            stroke={`color-mix(in srgb, ${shirt}, #fff 14%)`}
            strokeWidth="23"
            strokeLinecap="round"
          />
          <circle
            cx={x}
            cy={y}
            r="11"
            fill={tint.back}
            stroke={tint.front}
            strokeWidth="1.8"
          />
        </g>
      ))}
      <path
        d="M-42 26C-42-4-22-14 0-14S42-4 42 26C42 60 36 84 34 96H-34C-36 84-42 60-42 26Z"
        fill={shirt}
      />
      <circle
        cy="-14"
        r="33"
        fill={tint.back}
        stroke={tint.front}
        strokeWidth={you ? 2.6 : 2}
      />
      <text
        transform={`translate(0 -14) rotate(${-turn})`}
        y="6.5"
        fill={tint.front}
        fontSize={you ? 16.5 : 18}
        fontWeight="600"
        textAnchor="middle"
      >
        {who}
      </text>
    </g>
  );
}
