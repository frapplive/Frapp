import { Arm, Holding } from "../building/arms";
import { YOU } from "../building/people";
import { Someone } from "../building/standing";
import { Cabinet, Lamp, LastYear, Plant } from "./cabinet";
import { Folder, MANILA } from "./folder";

const MINUTES = [
  "Meeting Minutes",
  "New members",
  "Philanthropy",
  "Recruitment",
];
const BUDGET = ["Budget", "Bylaws", "Events", "Housing"];

type Size = "wide" | "middle" | "narrow";
/** How far across everything stands, by how much room there is for it. */
const ROOMS: Record<
  Size,
  {
    width: number;
    height: number;
    minutes?: number;
    budget: number;
    you: number;
    priya?: number;
  }
> = {
  wide: {
    width: 800,
    height: 352,
    minutes: 168,
    budget: 384,
    you: 724,
    priya: 72,
  },
  middle: { width: 620, height: 352, minutes: 12, budget: 224, you: 560 },
  narrow: { width: 412, height: 350, budget: 8, you: 350 },
};
/** How far up the floor is. */
const FLOOR = 14;

/** You, with the budget out of its drawer. */
function You() {
  return (
    <>
      <Someone who={YOU} trousers="#3d2b4d" />
      <Arm who={YOU} elbow={[52, -84]} hand={[48, -46]} />
      <Arm who={YOU} elbow={[-62, -108]} hand={[-62, -158]}>
        <g transform="translate(-184 -232) rotate(-5 64 42)" data-pipe="budget">
          <Folder
            width={128}
            height={84}
            colour="#f7cf62"
            tab={[0.08, 0.42]}
            label={["Budget,", "fall 2026"]}
          />
        </g>
      </Arm>
    </>
  );
}

const PILE = [0, 1, 2, 3, 4];

/** Priya, with an armful of folders. */
function Priya() {
  return (
    <>
      <Someone who="PR" />
      <Holding who="PR" elbow={[64, -90]} hand={[44, -62]}>
        {PILE.map((i) => (
          <g key={i} transform={`translate(0 ${-77 - i * 11})`}>
            <rect
              x={-46 + (i % 2) * 4}
              width="90"
              height="10"
              rx="2"
              fill={MANILA[i % 3]}
            />
            <rect
              x={-40 + (i % 3) * 22}
              y="-2"
              width="20"
              height="4"
              rx="2"
              fill={MANILA[(i + 1) % 3]}
            />
          </g>
        ))}
      </Holding>
    </>
  );
}

/** The chapter's files: the cabinets, and whoever is at them. */
export function Filing({
  className,
  size,
}: {
  className?: string;
  size: Size;
}) {
  const { width, height, minutes, budget, you, priya } = ROOMS[size];
  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <g transform={`translate(0 ${height - FLOOR})`}>
        {minutes === undefined ? null : (
          <g transform={`translate(${minutes})`}>
            <Cabinet drawers={MINUTES}>
              <g transform="translate(44) scale(.74)">
                <Plant />
              </g>
              <g transform="translate(98)">
                <LastYear />
              </g>
            </Cabinet>
          </g>
        )}
        <g transform={`translate(${budget})`}>
          <Cabinet drawers={BUDGET} open="Budget">
            <g transform="translate(58)">
              <Lamp />
            </g>
          </Cabinet>
        </g>
        {priya === undefined ? null : (
          <g transform={`translate(${priya}) scale(.98)`}>
            <Priya />
          </g>
        )}
        <g transform={`translate(${you}) scale(.98)`}>
          <You />
        </g>
      </g>
    </svg>
  );
}
