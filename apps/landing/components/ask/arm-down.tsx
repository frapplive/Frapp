import { Arm } from "../building/arms";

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
