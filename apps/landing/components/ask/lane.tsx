import { Arm } from "../building/arms";
import { YOU } from "../building/people";
import type { Point } from "../building/pipes";
import { Someone } from "../building/standing";
import { ArmDown } from "./arm-down";
import styles from "./bowling-alley.module.css";
import { December } from "./december";

type End = { from: number; to: number; y: number };
type View = {
  size: readonly [width: number, height: number];
  /** The lane where the pins are, and as wide and as far down as it would be at the bottom of the picture. */
  pins: End;
  bottom: End;
  /** How far down the lane gets before it's the floor you bowl from. */
  line: number;
  pinSize: number;
  month: { at: Point; width: number; height: number; hung: boolean };
  you: { at: Point; scale: number };
};

const VIEWS = {
  wide: {
    size: [760, 720],
    pins: { from: 220, to: 404, y: 384 },
    bottom: { from: 50, to: 574, y: 720 },
    line: 0.86,
    pinSize: 0.92,
    month: { at: [486, 140], width: 280, height: 262, hung: true },
    you: { at: [560, 714], scale: 1.16 },
  },
  narrow: {
    size: [402, 640],
    pins: { from: 86, to: 198, y: 404 },
    bottom: { from: -14, to: 290, y: 640 },
    line: 0.82,
    pinSize: 0.66,
    month: { at: [10, 12], width: 290, height: 226, hung: false },
    you: { at: [324, 646], scale: 0.86 },
  },
} satisfies Record<string, View>;

/** The lane at `share` of the way from the pins to you, `out` wider on both sides. */
function acrossAt({ pins, bottom }: View, share: number, out = 0): End {
  const at = (far: number, near: number) =>
    +(far + (near - far) * share).toFixed(1);
  return {
    from: at(pins.from, bottom.from) - out,
    to: at(pins.to, bottom.to) + out,
    y: at(pins.y, bottom.y),
  };
}

/** Straight down the lane from one `End` to the next. */
const boards = (far: End, near: End) =>
  `M${far.from} ${far.y}H${far.to}L${near.to} ${near.y}H${near.from}Z`;

const BOARDS = [1, 2, 3, 4, 5, 6, 7, 8];
const ARROWS = [0, 1, 2, 3, 4, 5, 6];
const FLOORBOARDS = Array.from({ length: 81 }, (_, i) => i - 40);

function Boards({ view }: { view: View }) {
  const { pins } = view;
  const line = acrossAt(view, view.line);
  const middle = (pins.from + pins.to) / 2;
  const between = (end: End, share: number) =>
    (end.from + (end.to - end.from) * share).toFixed(1);
  return (
    <>
      <path
        d={boards(acrossAt(view, 0, 34), acrossAt(view, view.line, 32))}
        fill="#7d3a26"
      />
      <path
        d={boards(acrossAt(view, 0, 15), acrossAt(view, view.line, 18))}
        fill="#2a1520"
      />
      <path d={boards(pins, line)} fill="#e6b678" />
      <path
        d={BOARDS.map(
          (i) =>
            `M${between(pins, i / 9)} ${pins.y}L${between(line, i / 9)} ${line.y}`,
        ).join("")}
        stroke="#c98f52"
        strokeWidth="2"
        strokeOpacity=".7"
      />
      <path
        d={boards(pins, acrossAt(view, 0.1))}
        fill="#fff"
        fillOpacity=".22"
      />
      <path
        d={ARROWS.map((i) => {
          const end = acrossAt(view, 0.5 + Math.abs(i - 3) * 0.03);
          return `M${between(end, (i + 1) / 8)} ${end.y}l6 20h-12Z`;
        }).join("")}
        fill="#b5502f"
      />
      <rect x="-3000" y={line.y} width="8000" height="1400" fill="#cf9558" />
      <path
        d={FLOORBOARDS.map(
          (i) => `M${middle + i * 46} ${line.y}l${i * 16} 150`,
        ).join("")}
        stroke="#a8713c"
        strokeWidth="2"
        strokeOpacity=".6"
      />
      <rect x="-3000" y={line.y - 1} width="8000" height="6" fill="#2a1520" />
      <rect
        x="-3000"
        y={line.y + 5}
        width="8000"
        height="5"
        fillOpacity=".14"
      />
    </>
  );
}

/** How many pins in each row, back to front, and how far down it stands. */
const ROWS = [
  [4, 0],
  [3, 9],
  [2, 19],
  [1, 30],
] as const;
const PINS = ROWS.flatMap(([count, down]) =>
  Array.from({ length: count }, (_, i) => ({
    across: i - (count - 1) / 2,
    down,
    size: 0.92 + 0.03 * (4 - count),
  })),
);

function Pins({ pins: { from, to, y }, pinSize }: View) {
  const apart = (to - from) / 3.9;
  return PINS.map(({ across, down, size }, i) => (
    <g
      key={i}
      transform={`translate(${(from + to) / 2 + across * apart} ${y + down * pinSize}) scale(${size * pinSize})`}
    >
      <g
        className={styles.pin}
        style={{ "--pin": i } as React.CSSProperties}
        fill="none"
      >
        <path
          d="M0-62C8-62 10-54 8-46 6-40 7-36 11-28 17-16 15 0 0 0S-17-16-11-28C-7-36-6-40-8-46-10-54-8-62 0-62Z"
          fill="#fbf7ee"
          stroke="#33202a"
          strokeWidth="2"
        />
        <path
          d="M7-22C11-15 10-6 4-2"
          stroke="#d9cdbb"
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path d="M-7.2-41H7.2M-7.6-36H7.6" stroke="#d2422f" strokeWidth="2.6" />
      </g>
    </g>
  ));
}

/** The painted board over the pins that hides the machine. */
function Machine({ from, to, y }: End) {
  const width = to - from + 88;
  return (
    <g transform={`translate(${from - 44} ${y - 120})`}>
      <rect width={width} height="66" rx="6" fill="#f3e3c4" />
      <rect y="24" width={width} height="12" fill="#d2422f" />
      <rect y="36" width={width} height="12" fill="#fdc554" />
      <path d={`M0 48H${width}v12q0 6-6 6H6q-6 0-6-6Z`} fill="#2f7f88" />
    </g>
  );
}

const HELD: Point = [-88, -48];
const BALL = 0.86;

/** You at the line, with the ball. From your feet, it goes down onto the floor and then to `pins`. */
function You({ at, scale, pins }: View["you"] & { pins: Point }) {
  const across = (pins[0] - at[0]) / scale - HELD[0];
  const down = (pins[1] - at[1]) / scale - HELD[1];
  const floor = -10 / scale - 34 * BALL - HELD[1];
  return (
    <g transform={`translate(${at.join(" ")}) scale(${scale})`}>
      <Someone who={YOU} trousers="#3d2b4d" />
      <ArmDown who={YOU} side="right" />
      <g transform={`translate(${HELD.join(" ")}) scale(${BALL})`}>
        <g
          className={styles.ball}
          style={
            {
              "--across": `${across / BALL}px`,
              "--down": `${down / BALL}px`,
              "--floor": `${floor / BALL}px`,
            } as React.CSSProperties
          }
        >
          <circle r="34" fill="#4a3a9c" />
          <path
            d="M-22-14q8-13 20-14"
            fill="none"
            stroke="#a99af0"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <g fill="#1d1546">
            <circle cx="-2" cy="2" r="4" />
            <circle cx="10" cy="8" r="4" />
            <circle cx="-3" cy="14" r="4.5" />
          </g>
        </g>
      </g>
      <g className={styles.arm}>
        <Arm who={YOU} elbow={[-66, -108]} hand={[-86, -76]} />
      </g>
    </g>
  );
}

/** You and a bowling lane, with the chapter's calendar up beside it. */
export function Lane({ size }: { size: keyof typeof VIEWS }) {
  const view: View = VIEWS[size];
  const { pins, month, you } = view;
  return (
    <svg
      className={styles[size]}
      viewBox={`0 0 ${view.size.join(" ")}`}
      aria-hidden="true"
    >
      <rect x="-3000" y={pins.y} width="8000" height="2000" fill="#a34229" />
      <rect x="-3000" y={pins.y} width="8000" height="7" fill="#d9775a" />
      <rect
        x={pins.from - 34}
        y={pins.y - 86}
        width={pins.to - pins.from + 68}
        height="86"
        fill="#1b0e14"
      />
      <Boards view={view} />
      <Pins {...view} />
      <Machine {...pins} />
      <g transform={`translate(${month.at.join(" ")})`}>
        <December {...month} />
      </g>
      <You {...you} pins={[(pins.from + pins.to) / 2, pins.y + 4]} />
    </svg>
  );
}
