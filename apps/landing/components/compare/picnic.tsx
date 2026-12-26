import type { Point } from "../building/pipes";
import { YOU } from "../building/people";
import { Room } from "../building/room";
import words from "../building/words.module.css";
import { Blanket, type Spread } from "./blanket";
import { Grass } from "./grass";
import { LyingDown } from "./lying-down";
import { COMPARE_PAGES, laidOut, type Other } from "./pages";
import styles from "./picnic.module.css";
import { Switch } from "./switch";
import { Unfolding } from "./unfolding";

type Lying = { at: Point; turn: number };
type Lawn = {
  width: number;
  height: number;
  grass: { beyond: number; tufts: number; daisies: number; seed: number };
  blankets: Record<"other" | "frapp", Lying & Spread>;
  people: (Lying & {
    who: string;
    scale: number;
    hands: readonly [Point, Point];
    /** They're only there when there is room for them. */
    extra?: boolean;
  })[];
};

const LAWNS = {
  wide: {
    width: 1440,
    height: 640,
    grass: { beyond: 700, tufts: 150, daisies: 37, seed: 187 },
    blankets: {
      other: {
        at: [404, 306],
        turn: -3,
        width: 520,
        height: 316,
        columns: 4,
        scale: 0.94,
        label: -160,
        fringe: 14,
      },
      frapp: {
        at: [1058, 316],
        turn: 2.5,
        width: 624,
        height: 454,
        columns: 4,
        scale: 1.02,
        label: -236,
        fringe: 14,
      },
    },
    people: [
      {
        who: "JP",
        at: [72, 472],
        turn: 62,
        scale: 0.9,
        hands: [
          [-52, -66],
          [40, -74],
        ],
      },
      {
        who: "KT",
        at: [1406, 420],
        turn: -58,
        scale: 0.94,
        hands: [
          [-46, -70],
          [50, -62],
        ],
        extra: true,
      },
      {
        who: YOU,
        at: [700, 560],
        turn: -14,
        scale: 0.86,
        hands: [
          [-54, -60],
          [48, -70],
        ],
      },
    ],
  },
  narrow: {
    width: 430,
    height: 946,
    grass: { beyond: 160, tufts: 60, daisies: 10, seed: 5056 },
    blankets: {
      other: {
        at: [206, 150],
        turn: -3,
        width: 338,
        height: 226,
        columns: 4,
        scale: 0.62,
        label: -88,
        fringe: 10,
      },
      frapp: {
        at: [213, 540],
        turn: 2,
        width: 338,
        height: 436,
        columns: 3,
        scale: 0.79,
        label: -104,
        fringe: 10,
      },
    },
    people: [
      {
        who: YOU,
        at: [334, 816],
        turn: -20,
        scale: 0.72,
        hands: [
          [-50, -62],
          [46, -68],
        ],
      },
      {
        who: "KT",
        at: [86, 820],
        turn: 16,
        scale: 0.72,
        hands: [
          [-52, -62],
          [50, -62],
        ],
      },
    ],
  },
} satisfies Record<string, Lawn>;

const lyingAt = ({ at: [x, y], turn }: Lying) =>
  `translate(${x} ${y}) rotate(${turn})`;

/** The lawn from above: what the other app has laid out on its blanket, and what Frapp has on ours. */
function Blankets({ size, other }: { size: keyof typeof LAWNS; other: Other }) {
  const { width, height, grass, blankets, people }: Lawn = LAWNS[size];
  return (
    <svg
      className={`${styles.blankets} ${styles[size]}`}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <Grass width={width} height={height} {...grass} />
      <Unfolding>
        <g transform={lyingAt(blankets.other)}>
          <Blanket
            owner={other}
            name={COMPARE_PAGES[other].name}
            things={laidOut(other, "other")}
            spread={blankets.other}
          />
        </g>
      </Unfolding>
      <g transform={lyingAt(blankets.frapp)}>
        <Blanket
          owner="frapp"
          name="Frapp"
          things={laidOut(other, "frapp")}
          spread={blankets.frapp}
        />
      </g>
      {people.map(({ who, at: [x, y], scale, extra, ...lying }) => (
        <g
          key={who}
          transform={`translate(${x} ${y}) scale(${scale})`}
          className={extra ? styles.extra : undefined}
        >
          <LyingDown who={who} {...lying} />
        </g>
      ))}
    </svg>
  );
}

/** A picnic on the lawn, with a blanket for each app. */
export function Picnic({ other }: { other: Other }) {
  return (
    <Room className={styles.lawn} labelledBy="compare-title">
      <div className={styles.words}>
        <Switch here={other} />
        <h1 id="compare-title">{`Frapp and ${COMPARE_PAGES[other].name}`}</h1>
        <p className={words.say}>
          A group chat with your meetings, tasks and files in it.
        </p>
      </div>
      <Blankets size="wide" other={other} />
      <Blankets size="narrow" other={other} />
    </Room>
  );
}
