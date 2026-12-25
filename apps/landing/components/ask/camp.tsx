import { Holding } from "../building/arms";
import { YOU } from "../building/people";
import type { Point } from "../building/pipes";
import { Seated } from "../building/sitting";
import styles from "./bonfire.module.css";
import { Glow } from "./glow";
import { Pines } from "./pines";

type Seat = { who: string; at: Point; scale: number };
type Log = { from: number; to: number; top: number; thick: number };
type Camp = {
  size: readonly [width: number, height: number];
  /** Where the ground meets the woods, and how tall those are. */
  ground: number;
  woods: { from: number; across: number; tallest: number };
  /** The logs, back to front, each with who is sitting on it. */
  logs: (Log & { seats: Seat[] })[];
  fire: { at: Point; scale: number };
  firelight: { at: Point; rx: number; ry: number };
};

const CAMPS = {
  wide: {
    size: [2000, 560],
    ground: 310,
    woods: { from: 0, across: 2000, tallest: 270 },
    logs: [
      {
        from: 966,
        to: 1452,
        top: 362,
        thick: 34,
        seats: [
          { who: "JP", at: [1030, 410], scale: 0.94 },
          { who: "CH", at: [1132, 410], scale: 0.94 },
          { who: "LA", at: [1352, 410], scale: 0.94 },
        ],
      },
      {
        from: 760,
        to: 964,
        top: 408,
        thick: 38,
        seats: [{ who: YOU, at: [860, 462], scale: 1.04 }],
      },
      {
        from: 1470,
        to: 1676,
        top: 408,
        thick: 38,
        seats: [{ who: "NL", at: [1572, 462], scale: 1.04 }],
      },
    ],
    fire: { at: [1240, 520], scale: 0.98 },
    firelight: { at: [1240, 440], rx: 620, ry: 190 },
  },
  narrow: {
    size: [430, 470],
    ground: 206,
    woods: { from: -420, across: 1270, tallest: 170 },
    logs: [
      {
        from: 98,
        to: 336,
        top: 232,
        thick: 28,
        seats: [
          { who: "JP", at: [152, 276], scale: 0.74 },
          { who: "CH", at: [276, 276], scale: 0.74 },
        ],
      },
      {
        from: 8,
        to: 132,
        top: 318,
        thick: 30,
        seats: [{ who: YOU, at: [68, 364], scale: 0.84 }],
      },
      {
        from: 300,
        to: 424,
        top: 318,
        thick: 30,
        seats: [{ who: "NL", at: [364, 364], scale: 0.84 }],
      },
    ],
    fire: { at: [215, 424], scale: 0.72 },
    firelight: { at: [215, 360], rx: 260, ry: 130 },
  },
} satisfies Record<string, Camp>;

type CampSize = keyof typeof CAMPS;

function Log({ from, to, top, thick }: Log) {
  const round = thick / 2;
  const end = to - round * 0.7;
  return (
    <>
      <ellipse
        cx={(from + to) / 2}
        cy={top + thick + 2}
        rx={(to - from) * 0.54}
        ry="9"
        opacity=".35"
      />
      <rect
        x={from}
        y={top}
        width={to - from}
        height={thick}
        rx={round}
        fill="#6b4128"
      />
      <path
        d={`M${from + round} ${top + 8}H${to - round - 18}M${from + round + 30} ${top + thick - 9}H${to - round - 60}`}
        stroke="#8a5a38"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <ellipse
        cx={end}
        cy={top + round}
        rx={round * 0.7}
        ry={round}
        fill="#d9a873"
      />
      <ellipse
        cx={end}
        cy={top + round}
        rx={round * 0.36}
        ry={round * 0.52}
        fill="none"
        stroke="#a06f42"
        strokeWidth="2.5"
      />
    </>
  );
}

/** Somebody on a log with their phone in both hands, which lights them up when the answer is on it. */
function ByTheFire({
  who,
  at: [x, y],
  scale,
  turn,
  size,
}: Seat & { turn: number; size: CampSize }) {
  return (
    <g
      transform={`translate(${x} ${y - 6 * scale}) scale(${scale})`}
      className={styles.seat}
      data-you={who === YOU || undefined}
      style={{ "--turn": turn } as React.CSSProperties}
    >
      <Seated who={who} trousers="#3d3556" />
      <circle
        cy="-200"
        r="31"
        fill={`url(#ask-face-${size})`}
        className={styles.shine}
      />
      <Holding who={who} elbow={[38, -92]} hand={[15, -100]} width={18}>
        <circle
          cy="-120"
          r="58"
          fill={`url(#ask-phone-${size})`}
          className={styles.shine}
        />
        <g transform="rotate(-4 0 -112)">
          <rect x="-15" y="-138" width="30" height="50" rx="5" fill="#0d0b12" />
          <rect
            x="-12"
            y="-135"
            width="24"
            height="44"
            rx="3"
            className={styles.screen}
          />
        </g>
      </Holding>
    </g>
  );
}

const STONES = [
  [-104, 2],
  [-68, 14],
  [-26, 19],
  [18, 19],
  [62, 14],
  [102, 3],
] as const;

function Fire({ at: [x, y], scale }: Camp["fire"]) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <ellipse cy="4" rx="118" ry="18" fill="#1b1018" />
      {STONES.map(([cx, cy], i) => (
        <ellipse
          key={cx}
          cx={cx}
          cy={cy}
          rx="19"
          ry="12"
          fill={i % 2 ? "#5a5068" : "#4b4258"}
        />
      ))}
      <g strokeLinecap="round">
        <path d="M-74 6L52-30M74 6L-52-30" stroke="#5a3420" strokeWidth="22" />
        <path d="M-70 2L48-32M70 2L-48-32" stroke="#7d4b2c" strokeWidth="6" />
      </g>
      <g className={styles.flame}>
        <path
          d="M0-206C22-160 74-136 66-74 62-34 34-18 0-18S-62-34-66-74C-70-112-34-124-30-164-10-152 0-176 0-206Z"
          fill="#e8682f"
        />
        <path
          className={styles.flame}
          d="M4-158C16-124 46-108 42-66 38-36 22-22 0-22S-38-36-42-66C-44-92-20-100-16-128-4-122 4-138 4-158Z"
          fill="#f7a63c"
        />
        <path
          className={styles.flame}
          d="M0-104C10-82 26-72 24-50 22-32 12-24 0-24S-22-32-24-50C-26-68-8-78 0-104Z"
          fill="#ffe9a8"
        />
      </g>
    </g>
  );
}

/** A bonfire at the edge of the woods, and who is around it. */
export function Camp({ size }: { size: CampSize }) {
  const { ground, woods, logs, fire, firelight }: Camp = CAMPS[size];
  const [width, height] = CAMPS[size].size;
  const everyone = logs.flatMap(({ seats }) => seats);
  return (
    <svg
      className={styles[size]}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <defs>
        <Glow id={`ask-phone-${size}`} />
        <radialGradient id={`ask-face-${size}`} cy="1" r=".9">
          <stop stopColor="#ffd977" stopOpacity=".5" />
          <stop offset="1" stopColor="#ffd977" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`ask-fire-${size}`}>
          <stop stopColor="#ff9a45" stopOpacity=".62" />
          <stop offset=".5" stopColor="#e8682f" stopOpacity=".22" />
          <stop offset="1" stopColor="#e8682f" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g transform={`translate(${woods.from})`}>
        <Pines
          across={woods.across}
          ground={ground + 4}
          tallest={woods.tallest}
        />
      </g>
      <rect x="-3000" y={ground} width="8000" height="2600" fill="#1a2330" />
      <ellipse
        cx={firelight.at[0]}
        cy={firelight.at[1]}
        rx={firelight.rx}
        ry={firelight.ry}
        fill={`url(#ask-fire-${size})`}
      />
      {logs.map(({ seats, ...log }) => (
        <g key={log.from}>
          <Log {...log} />
          {seats.map((seat) => (
            <ByTheFire
              key={seat.who}
              {...seat}
              size={size}
              turn={everyone.indexOf(seat)}
            />
          ))}
        </g>
      ))}
      <Fire {...fire} />
    </svg>
  );
}
