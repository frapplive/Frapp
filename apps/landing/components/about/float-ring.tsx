import { tenths } from "../building/numbers";

const STRIPES = 10;
/** The ring from the front, a little from above: its outside, and the hole, which looks higher. */
const OUTSIDE = { rx: 61, ry: 20, y: 0 };
const HOLE = { rx: 39, ry: 8, y: -5 };

const on = ({ rx, ry, y }: typeof HOLE, turn: number) =>
  `${tenths(rx * Math.cos(turn))} ${tenths(y + ry * Math.sin(turn))}`;

/** Half of a striped ring for the water: the far half goes behind whoever wears it. */
export function FloatRing({ half }: { half: "far" | "near" }) {
  const stripes = Array.from({ length: STRIPES }, (_, i) => i).slice(
    ...(half === "near" ? [0, STRIPES / 2] : [STRIPES / 2]),
  );
  return (
    <>
      {stripes.map((i) => {
        const from = (2 * Math.PI * i) / STRIPES;
        const to = (2 * Math.PI * (i + 1)) / STRIPES;
        const colour = i % 2 ? "#e9604a" : "#fff3e2";
        return (
          <path
            key={i}
            d={`M${on(OUTSIDE, from)}A${OUTSIDE.rx} ${OUTSIDE.ry} 0 0 1 ${on(OUTSIDE, to)}L${on(HOLE, to)}A${HOLE.rx} ${HOLE.ry} 0 0 0 ${on(HOLE, from)}Z`}
            fill={colour}
            stroke={colour}
            strokeWidth=".8"
          />
        );
      })}
      {half === "near" ? (
        <path
          d="M-58 7A61 20 0 0 0 58 7"
          fill="none"
          stroke="#000"
          strokeOpacity=".13"
          strokeWidth="6"
          strokeLinecap="round"
        />
      ) : null}
    </>
  );
}
