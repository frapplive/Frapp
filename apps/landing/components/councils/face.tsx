import { tintFor } from "../building/people";

/** A small round face with somebody's initials, for the drawings. */
export function Face({
  who,
  x = 0,
  y,
  r,
}: {
  who: string;
  x?: number;
  y: number;
  r: number;
}) {
  const { back, front } = tintFor(who);
  return (
    <>
      <circle
        cx={x}
        cy={y}
        r={r}
        fill={back}
        stroke={front}
        strokeWidth="1.3"
      />
      <text
        x={x}
        y={+(y + r * 0.32).toFixed(1)}
        fill={front}
        fontSize={+(r * 0.88).toFixed(1)}
        fontWeight="600"
        textAnchor="middle"
      >
        {who}
      </text>
    </>
  );
}
