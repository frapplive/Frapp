import { Arm } from "../building/arms";
import { SHIRTS, trousersOf } from "../building/clothes";
import { mix } from "../building/numbers";
import { tintFor } from "../building/people";
import { UpperBody } from "../building/standing";

/** Somebody tucked up in the air, holding their knees. */
export function Jumper({ who }: { who: string }) {
  const { back, front, ...usual } = tintFor(who);
  const shirt = SHIRTS[who] ?? usual.shirt;
  return (
    <>
      <path
        d="M-34 6C-38-26-16-44 10-40 36-36 44-10 38 14 30 36-26 38-34 6Z"
        fill={shirt}
      />
      <path d="M-34 14Q-52-16-26-24L4-8 8 22-20 34Z" fill={trousersOf(who)} />
      <path d="M-44 8l24 22-8 11-26-19Z" fill="#17121f" />
      <circle
        cx="16"
        cy="-62"
        r="31"
        fill={back}
        stroke={front}
        strokeWidth="2"
      />
      <text
        x="16"
        y="-55.5"
        fill={front}
        fontSize="18"
        fontWeight="600"
        textAnchor="middle"
      >
        {who}
      </text>
      <path
        d="M30-24 6 14-28 6"
        fill="none"
        stroke={mix(shirt, "#fff", 14)}
        strokeWidth="19"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx="-30"
        cy="5"
        r="10"
        fill={back}
        stroke={front}
        strokeWidth="1.7"
      />
    </>
  );
}

/** The same person in the water up to their chest, waving. The origin is a little over the water. */
export function Swimmer({ who }: { who: string }) {
  return (
    <>
      <g transform="translate(-3 124)">
        <Arm who={who} elbow={[61, -164]} hand={[53, -218]} />
      </g>
      <g transform="translate(0 138)">
        <UpperBody who={who} shirt={SHIRTS[who]} />
      </g>
    </>
  );
}

/** How far across each spout of the splash goes up, how high, and how wide it is. */
const SPOUTS = [
  [-74, 46, 20],
  [-46, 92, 24],
  [-14, 124, 26],
  [20, 112, 26],
  [50, 80, 24],
  [78, 40, 18],
] as const;
const DROPS = [
  [-120, -74, 6],
  [-84, -118, 5],
  [-30, -156, 6],
  [34, -150, 5],
  [92, -104, 6],
  [126, -60, 5],
  [6, -178, 4],
] as const;

export function Splash() {
  // Each leans out from the middle as it goes up.
  const spouts = SPOUTS.map(([x, height, width]) => {
    const half = width / 2;
    const at = (across: number, up: number) =>
      `${Math.round(across)} ${Math.round(-height * up)}`;
    return `M${x - half} 0Q${at(x * 1.24 - 3, 0.6)} ${at(x * 1.42, 1)}Q${at(x * 1.3 + 9, 0.5)} ${x + half} 0Z`;
  });
  return (
    <g fill="#e9fbff">
      <path d={spouts.join("")} />
      {DROPS.map(([x, y, r]) => (
        <circle key={x} cx={x} cy={y} r={r} />
      ))}
    </g>
  );
}
