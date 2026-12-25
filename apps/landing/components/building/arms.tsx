import { SHIRTS } from "./clothes";
import { tintFor } from "./people";
import type { Point } from "./pipes";

const SHOULDER = 33;

/** One sleeve of somebody `Standing`, bent at the elbow. Points are from their feet. */
function Sleeve({
  who,
  elbow: [elbowX, elbowY],
  hand: [handX, handY],
  width = 23,
}: {
  who: string;
  elbow: Point;
  hand: Point;
  width?: number;
}) {
  const shirt = SHIRTS[who] ?? tintFor(who).shirt;
  return (
    <path
      d={`M${Math.sign(elbowX) * SHOULDER}-116 ${elbowX} ${elbowY} ${handX} ${handY}`}
      fill="none"
      stroke={`color-mix(in srgb, ${shirt}, #fff 14%)`}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

function Hand({ who, at: [x, y] }: { who: string; at: Point }) {
  const tint = tintFor(who);
  return (
    <circle
      cx={x}
      cy={y}
      r="11"
      fill={tint.back}
      stroke={tint.front}
      strokeWidth="1.8"
    />
  );
}

/** One arm, with their hand around what is in it (`children`). */
export function Arm({
  children,
  ...arm
}: {
  who: string;
  elbow: Point;
  hand: Point;
  children?: React.ReactNode;
}) {
  return (
    <>
      <Sleeve {...arm} />
      {children}
      <Hand who={arm.who} at={arm.hand} />
    </>
  );
}

/** One arm down at somebody's side, the left or the right one as you look at them. */
export function ArmDown({
  who,
  side,
}: {
  who: string;
  side: "left" | "right";
}) {
  const across = side === "left" ? -1 : 1;
  return <Arm who={who} elbow={[across * 52, -84]} hand={[across * 47, -46]} />;
}

/** Both arms around something: the sleeves behind it (`children`), the hands over it. */
export function Holding({
  who,
  elbow: [elbowX, elbowY],
  hand: [handX, handY],
  width,
  children,
}: {
  who: string;
  /** Their left elbow and hand. The right ones mirror them. */
  elbow: Point;
  hand: Point;
  width?: number;
  children: React.ReactNode;
}) {
  const sides = [-1, 1] as const;
  return (
    <>
      {sides.map((side) => (
        <Sleeve
          key={side}
          who={who}
          elbow={[side * elbowX, elbowY]}
          hand={[side * handX, handY]}
          width={width}
        />
      ))}
      {children}
      {sides.map((side) => (
        <Hand key={side} who={who} at={[side * handX, handY]} />
      ))}
    </>
  );
}
