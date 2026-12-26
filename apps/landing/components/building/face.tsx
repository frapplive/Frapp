import { tintFor, YOU } from "./people";

/** A small round face with somebody's initials, for the drawings. It's too small to say more than "@" for you. */
export function Face({
  who,
  x = 0,
  y,
  r,
  outline = 1.3,
}: {
  who: string;
  x?: number;
  y: number;
  r: number;
  outline?: number;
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
        strokeWidth={outline}
      />
      <text
        x={x}
        y={+(y + r * 0.32).toFixed(1)}
        fill={front}
        fontSize={+(r * 0.88).toFixed(1)}
        fontWeight="600"
        textAnchor="middle"
      >
        {who === YOU ? "@" : who}
      </text>
    </>
  );
}
