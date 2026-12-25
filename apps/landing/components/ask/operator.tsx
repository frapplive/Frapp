import { Arm } from "../building/arms";
import { YOU } from "../building/people";
import type { Point } from "../building/pipes";
import { Someone } from "../building/standing";
import { ArmDown } from "./arm-down";

const ELBOW: Point = [-64, -104];
const HAND: Point = [-76, -150];

const Headset = () => (
  <g fill="#17121f">
    <path
      d="M-32-200A32 32 0 0 1 32-200"
      fill="none"
      stroke="#17121f"
      strokeWidth="6"
    />
    <rect x="-38" y="-209" width="13" height="23" rx="6" />
    <rect x="25" y="-209" width="13" height="23" rx="6" />
    <path
      d="M-31-188q2 16 17 17"
      fill="none"
      stroke="#17121f"
      strokeWidth="3.5"
      strokeLinecap="round"
    />
    <circle cx="-13" cy="-171" r="4.5" />
  </g>
);

/** You at the switchboard, with the next plug in your hand. Its cord goes back to `cordTo`, from your feet. */
export function Operator({
  at: [left, floor],
  cordTo: [cordX, cordY],
}: {
  at: Point;
  cordTo: Point;
}) {
  const [x, y] = HAND;
  return (
    <g transform={`translate(${left} ${floor}) scale(.98)`}>
      <Someone who={YOU} trousers="#3d2b4d" />
      <Headset />
      <ArmDown who={YOU} side="right" />
      <Arm who={YOU} elbow={ELBOW} hand={HAND}>
        <path
          d={`M${x + 2} ${y + 4}C${x + 20} ${y + 74} ${x + 10} ${cordY + 44} ${cordX} ${cordY}`}
          fill="none"
          stroke="#c98f2a"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <g transform={`translate(${x} ${y}) rotate(-24)`}>
          <rect x="-9" y="-30" width="18" height="34" rx="4" fill="#fdc554" />
          <rect x="-4" y="-48" width="8" height="19" rx="3" fill="#f0c874" />
        </g>
      </Arm>
    </g>
  );
}
