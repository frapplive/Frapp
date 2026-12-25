import { Arm, Holding } from "../building/arms";
import { YOU } from "../building/people";
import { FoldedChair } from "./crew";
import { Someone } from "./people";

const you = { who: YOU } as const;

const LeftArm = () => <Arm {...you} elbow={[-56, -88]} hand={[-52, -50]} />;

export const EmptyHanded = () => (
  <>
    <Someone {...you} />
    <LeftArm />
    <Arm {...you} elbow={[56, -88]} hand={[52, -50]} />
  </>
);

/** From the bottom one up. */
const BOXES = ["#fbf7ee", "#f3ead9", "#fbf7ee"];

export const WithThePizza = () => (
  <>
    <Someone {...you} />
    <Holding {...you} elbow={[70, -94]} hand={[48, -70]}>
      {BOXES.map((fill, i) => (
        <g key={i} transform={`translate(0 ${-74 - i * 18})`}>
          <path d="M-55-17H55V0H-55Z" fill={fill} stroke="#c9b896" />
          <path d="M-28-8.5h56" stroke="#c0392b" strokeWidth="4" />
        </g>
      ))}
    </Holding>
  </>
);

export const WithTheKeys = () => (
  <>
    <Someone {...you} />
    <LeftArm />
    <Arm {...you} elbow={[58, -92]} hand={[62, -142]}>
      <g transform="translate(62 -142)">
        <circle cy="19" r="14" fill="none" stroke="#e9e4f0" strokeWidth="4" />
        <g transform="translate(-6 32) rotate(16)">
          <rect x="-11" width="22" height="30" rx="8" fill="#241d2c" />
          <circle cy="10" r="4" fill="#fdc554" />
          <path d="M-4 30h8v28l-5 5-3-4 3-4-3-4 3-4-3-4Z" fill="#d9d4e2" />
        </g>
        <g transform="translate(7 31) rotate(-20)">
          <rect x="-9.5" width="19" height="25" rx="4" fill="#2f8f8a" />
          <path
            d="M-5 9H5M-5 15H5"
            stroke="#c4efe8"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </g>
      </g>
    </Arm>
  </>
);

export const WithTheChairs = () => (
  <>
    {[56, 70, 84].map((x) => (
      <FoldedChair key={x} x={x} y={-4} />
    ))}
    <Someone {...you} />
    <LeftArm />
    <Arm {...you} elbow={[50, -78]} hand={[62, -58]} />
  </>
);
