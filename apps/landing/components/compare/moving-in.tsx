import { landingAuthUrls } from "../../lib/auth-urls";
import { Dog } from "../building/dog";
import { Arm } from "../building/arms";
import { SHIRTS } from "../building/clothes";
import { YOU } from "../building/people";
import type { Point } from "../building/pipes";
import { LitOnceSeen, Room } from "../building/room";
import { Standing } from "../building/standing";
import buttons from "../site/button.module.css";
import { StartLink } from "../site/start-link";
import { Couch } from "./couch";
import styles from "./moving-in.module.css";
import { Staircase, stairAt, steepness, type Stairs } from "./staircase";

type Reach = { elbow: Point; hand: Point };
type OnTheStairs = { who: string; x: number; stair: number };
type Stairwell = {
  stairs: Stairs;
  /** How big people are. */
  scale: number;
  couch: Point;
  /** Who has an end of the couch, one arm behind them and one in front. */
  carrying: (OnTheStairs & { behind: Reach; inFront: Reach })[];
  /** Who is up ahead, waving them on, when there is room. */
  ahead?: OnTheStairs;
  pictures: Picture[];
};

const LAKE = { sky: "#7cc0d0", hills: "#3a7d62" };
const DESERT = { sky: "#f0b27a", hills: "#8f4e3d" };

const STAIRWELLS = {
  wide: {
    stairs: {
      width: 1440,
      height: 820,
      from: 430,
      deep: 124,
      tall: 60,
      floor: 44,
      rail: 118,
      scale: 0.98,
    },
    scale: 1,
    couch: [870, 430],
    carrying: [
      {
        who: YOU,
        x: 642,
        stair: 2,
        behind: { elbow: [38, -119], hand: [53, -165] },
        inFront: { elbow: [52, -85], hand: [86, -96] },
      },
      {
        who: "JP",
        x: 1135,
        stair: 6,
        behind: { elbow: [-66, -79], hand: [-109, -86] },
        inFront: { elbow: [-47, -51], hand: [-75, -17] },
      },
    ],
    ahead: { who: "KT", x: 1345, stair: 8 },
    pictures: [
      { at: [980, 96], width: 150, height: 112, turn: 3, of: LAKE },
      { at: [690, 150], width: 108, height: 132, turn: -4, of: DESERT },
    ],
  },
  narrow: {
    stairs: {
      width: 430,
      height: 520,
      from: 54,
      deep: 66,
      tall: 34,
      floor: 26,
      rail: 162,
      scale: 0.6,
    },
    scale: 0.612,
    couch: [222, 280],
    carrying: [
      {
        who: YOU,
        x: 85,
        stair: 1,
        behind: { elbow: [37, -150], hand: [51, -229] },
        inFront: { elbow: [52, -117], hand: [86, -161] },
      },
      {
        who: "JP",
        x: 384,
        stair: 5,
        behind: { elbow: [-67, -124], hand: [-110, -175] },
        inFront: { elbow: [-47, -97], hand: [-75, -107] },
      },
    ],
    pictures: [{ at: [290, 122], width: 84, height: 60, turn: 4, of: LAKE }],
  },
} satisfies Record<string, Stairwell>;

type Picture = {
  at: Point;
  width: number;
  height: number;
  turn: number;
  of: { sky: string; hills: string };
};

/** Some hills in a gold frame. */
function HungPicture({ at: [x, y], width, height, turn, of }: Picture) {
  const across = width - 18;
  const crest = width * 0.45;
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <rect
        x={-width / 2}
        y={-height / 2}
        width={width}
        height={height}
        fill="#d6ab55"
      />
      <rect
        x={-across / 2}
        y={9 - height / 2}
        width={across}
        height={height - 18}
        fill={of.sky}
      />
      <path
        d={`M${-across / 2} ${height / 2 - 9}V${Math.round(height * 0.12)}q${Math.round(crest / 2)}-${Math.round(height * 0.22)} ${Math.round(crest)}-4t${Math.round(across - crest)}-8V${height / 2 - 9}Z`}
        fill={of.hills}
      />
    </g>
  );
}

/** The couch on its way up, tipped as steeply as the stairs, and the dog, who tips less. */
function CouchGoingUp({ stairs, at: [x, y] }: { stairs: Stairs; at: Point }) {
  const tipped = steepness(stairs);
  return (
    <g
      className={styles.couch}
      style={{ transformOrigin: `${x}px ${y + 80 * stairs.scale}px` }}
    >
      <g
        transform={`translate(${x} ${y}) rotate(${-tipped.toFixed(2)}) scale(${stairs.scale})`}
      >
        <Couch />
        <g
          transform={`translate(30 14) rotate(${(tipped * 0.55).toFixed(1)}) scale(.98)`}
        >
          <Dog />
        </g>
      </g>
    </g>
  );
}

/** Two people getting a couch up the stairs, with the dog still on it. */
function Carrying({ size }: { size: keyof typeof STAIRWELLS }) {
  const { stairs, scale, couch, carrying, ahead, pictures }: Stairwell =
    STAIRWELLS[size];
  const standingAt = ({ x, stair }: OnTheStairs) =>
    `translate(${x} ${stairAt(stairs, stair)}) scale(${scale})`;
  return (
    <svg
      className={`${styles.stairs} ${styles[size]}`}
      viewBox={`0 0 ${stairs.width} ${stairs.height}`}
      aria-hidden="true"
    >
      {pictures.map((picture) => (
        <HungPicture key={picture.at[0]} {...picture} />
      ))}
      <Staircase {...stairs} />
      <CouchGoingUp stairs={stairs} at={couch} />
      {carrying.map(({ who, behind, inFront, ...place }) => (
        <g key={who} transform={standingAt({ who, ...place })}>
          <Arm who={who} {...behind} />
          <Standing who={who} shirt={SHIRTS[who]} />
          <Arm who={who} {...inFront} />
        </g>
      ))}
      {ahead ? (
        <g transform={standingAt(ahead)} className={styles.ahead}>
          <Standing who={ahead.who} shirt={SHIRTS[ahead.who]} />
          <Arm who={ahead.who} elbow={[-60, -132]} hand={[-88, -150]} />
          <Arm who={ahead.who} elbow={[48, -84]} hand={[36, -56]} />
        </g>
      ) : null}
    </svg>
  );
}

/** Moving day, and the button that starts yours. */
export function MovingIn() {
  return (
    <Room className={styles.stairwell} labelledBy="moving-title">
      <div className={styles.words}>
        <h2 id="moving-title">Move your chapter in</h2>
        <div className={`${buttons.pair} ${styles.button}`}>
          <StartLink href={landingAuthUrls().startUrl} surface="cta-band" />
        </div>
      </div>
      {/* The couch in the drawings after it waits until half of it is on screen. */}
      <LitOnceSeen className={styles.halfway} />
      <Carrying size="wide" />
      <Carrying size="narrow" />
    </Room>
  );
}
