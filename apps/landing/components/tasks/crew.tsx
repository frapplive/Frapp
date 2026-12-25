import { Arm, ArmDown, Holding } from "../building/arms";
import { YOU } from "../building/people";
import { Someone } from "../building/standing";
import { LeafPile, Rake } from "./leaves";
import { PhoneInHand } from "./phone-in-hand";
import { Slip, type Badge } from "./slip";

/** A folding chair, folded up and leaning on somebody. */
export function FoldedChair({ x, y = 0 }: { x: number; y?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(8)`}>
      <path
        d="M-14 0V-122q0-12 12-12h14q12 0 12 12V0"
        fill="none"
        stroke="#b9b2c6"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <rect x="-11" y="-120" width="32" height="34" rx="4" fill="#8d8499" />
      <rect x="-10" y="-72" width="30" height="46" rx="4" fill="#a79eb4" />
    </g>
  );
}

function Raking({ who }: { who: string }) {
  return (
    <>
      <g transform="translate(-116 4)">
        <ellipse rx="66" ry="8" opacity=".3" />
        <LeafPile width={108} height={56} count={110} leaf={4.5} />
      </g>
      <Someone who={who} />
      <ArmDown who={who} side="right" />
      <Arm who={who} elbow={[-60, -88]} hand={[-74, -122]}>
        <g transform="translate(-78 -44) rotate(3)">
          <Rake length={132} />
        </g>
      </Arm>
    </>
  );
}

function OnThePhone({ who }: { who: string }) {
  return (
    <>
      <Someone who={who} />
      <PhoneInHand who={who} />
    </>
  );
}

function HoldingTheShirt({ who }: { who: string }) {
  return (
    <>
      <Someone who={who} />
      <ArmDown who={who} side="left" />
      <Arm who={who} elbow={[50, -92]} hand={[72, -140]}>
        <g transform="translate(74 -116) rotate(5)" fill="none">
          <path d="M-34-26H34V68H-34Z" fill="#fbf7ee" stroke="#cdbfa6" />
          <path
            d="M-9-12-24-4-20 9-14 6V32H14V6L20 9 24-4 9-12Q0-4-9-12Z"
            stroke="#6a56c0"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <path
            d="M-24 44H24M-24 55H8"
            stroke="#cdbfa6"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </g>
      </Arm>
    </>
  );
}

function CarryingTheSpeaker({ who }: { who: string }) {
  return (
    <>
      <Someone who={who} />
      <Holding who={who} elbow={[62, -88]} hand={[47, -62]}>
        <g transform="translate(0 -56)" fill="#37323f" stroke="#6f687e">
          <rect
            x="-46"
            y="-94"
            width="92"
            height="118"
            rx="7"
            fill="#1e1a28"
            stroke="#4a4458"
            strokeWidth="2"
          />
          <circle cy="-10" r="29" strokeWidth="3" />
          <circle cy="-10" r="11" fill="#17131f" stroke="none" />
          <circle cy="-64" r="14" strokeWidth="3" />
        </g>
      </Holding>
    </>
  );
}

function BringingChairs({ who }: { who: string }) {
  return (
    <>
      <ellipse cx="66" rx="34" ry="6" opacity=".3" />
      <FoldedChair x={58} y={-6} />
      <FoldedChair x={72} y={-2} />
      <Someone who={who} />
      <Arm who={who} elbow={[50, -78]} hand={[62, -60]} />
    </>
  );
}

type Job = {
  /** What their slip says, on its two lines. */
  job: readonly [string, string];
  doing: React.ComponentType<{ who: string }>;
  badge?: Badge;
  /** How far the slip is from being right over their head. */
  aside?: number;
};

const JOBS = {
  AB: {
    job: ["Rake the", "front lawn"],
    doing: Raking,
    badge: "done",
    aside: -10,
  },
  BP: {
    job: ["Order", "the shirts"],
    doing: HoldingTheShirt,
    badge: "late",
    aside: 14,
  },
  OB: {
    job: ["Return", "the speaker"],
    doing: CarryingTheSpeaker,
    badge: "late",
  },
  SW: { job: ["Get prices", "for the bus"], doing: OnThePhone },
  [YOU]: { job: ["Bring the", "folding chairs"], doing: BringingChairs },
} as const satisfies Record<string, Job>;
/** Whose slip the phone's first task is piped to. */
const RAKED = "AB";

/** How tall somebody is with their head, and the gap between that and their slip. */
const TALL = 236;
const OVER = 8;

type Place = {
  who: keyof typeof JOBS;
  x: number;
  /** How many degrees their slip hangs off straight. */
  turn: number;
  /** How far in front of the others they stand. */
  nearer?: number;
};
type Crew = {
  width: number;
  height: number;
  scale: number;
  people: readonly Place[];
};

/** As many of them as there is room for beside the phone, or over it. */
const CREWS = {
  five: {
    width: 800,
    height: 352,
    scale: 0.96,
    people: [
      { who: YOU, x: 62, turn: -3 },
      { who: "OB", x: 240, turn: 2, nearer: 6 },
      { who: "BP", x: 384, turn: -2 },
      { who: "SW", x: 552, turn: 3, nearer: 6 },
      { who: "AB", x: 738, turn: -2, nearer: 2 },
    ],
  },
  three: {
    width: 560,
    height: 352,
    scale: 0.96,
    people: [
      { who: "OB", x: 70, turn: 2 },
      { who: "SW", x: 250, turn: -2, nearer: 6 },
      { who: "AB", x: 460, turn: 2, nearer: 2 },
    ],
  },
  two: {
    width: 360,
    height: 330,
    scale: 0.92,
    people: [
      { who: "OB", x: 72, turn: -3 },
      { who: "AB", x: 274, turn: 2, nearer: 2 },
    ],
  },
} as const satisfies Record<string, Crew>;

/** People out on the lawn, each doing the job on the slip over them. */
export function Crew({
  size,
  className,
}: {
  size: keyof typeof CREWS;
  className?: string;
}) {
  const { width, height, scale, people }: Crew = CREWS[size];
  const said = people.map(({ who }) => JOBS[who].job.join(" ").toLowerCase());
  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`People on the front lawn with a job each: ${said.join(", ")}`}
    >
      {people.map(({ who, x, turn, nearer = 0 }) => {
        const { job, doing: Doing, badge, aside = 0 }: Job = JOBS[who];
        return (
          <g key={who} transform={`translate(${x} ${height - 14 + nearer})`}>
            <g transform={`scale(${scale})`}>
              <Doing who={who} />
            </g>
            <g
              transform={`translate(${aside * scale} ${-TALL * scale - OVER})`}
              data-pipe={who === RAKED ? "raked" : undefined}
            >
              <Slip job={job} turn={turn} badge={badge} />
            </g>
          </g>
        );
      })}
    </svg>
  );
}
