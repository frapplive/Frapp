import { Arm } from "../building/arms";

/** A phone they're looking at, held up on the right or the left (`side`). */
export function PhoneInHand({ who, side = 1 }: { who: string; side?: 1 | -1 }) {
  return (
    <>
      <rect
        x={side * 50 - 8}
        y="-182"
        width="16"
        height="34"
        rx="4"
        fill="#141218"
        stroke="#6b6478"
        strokeWidth="1.5"
      />
      <Arm who={who} elbow={[side * 60, -90]} hand={[side * 50, -142]} />
    </>
  );
}
