import { Face } from "../building/face";
import { mix, tenths } from "../building/numbers";
import { tintFor } from "../building/people";
import { CLOTHS, type TentName } from "./chapters";

/*
 * The fair at dusk: a tent for each chapter on the lawn, with campus behind
 * them and lights strung from roof to roof. A laptop sees five tents and a
 * phone three, so each has its own drawing.
 */

type Point = readonly [x: number, y: number];
/** Who is in a tent, and how far across it. */
type InTent = readonly [who: string, across: number];

const PEOPLE: Record<TentName, readonly InTent[]> = {
  "Kappa Omega Rho": [
    ["KS", 0.36],
    ["BW", 0.66],
  ],
  "Delta Rho": [
    ["MH", 0.35],
    ["AV", 0.64],
  ],
  "Gamma Sigma Rho": [["JT", 0.5]],
  "Lambda Mu": [
    ["PC", 0.34],
    ["RB", 0.65],
  ],
  "Beta Theta Omega": [["EL", 0.42]],
};

/** One building's windows, floor by floor: `w` has its light on. */
type Lit = readonly string[];

type Drawing = {
  width: number;
  height: number;
  tents: readonly TentName[];
  tent: number;
  gap: number;
  /** Where the tents stand. */
  ground: number;
  trees: readonly (readonly [x: number, y: number, scale: number])[];
  /** The left, middle and right buildings. */
  campus: readonly [Lit, Lit, Lit];
  /** Campus is further away on a phone. */
  campusAt?: string;
  /** The two ends of the lights. */
  lights: readonly [Point, Point];
};

const DRAWINGS = {
  wide: {
    width: 1000,
    height: 900,
    tents: [
      "Kappa Omega Rho",
      "Delta Rho",
      "Gamma Sigma Rho",
      "Lambda Mu",
      "Beta Theta Omega",
    ],
    tent: 176,
    gap: 18,
    ground: 400,
    trees: [
      [4, 366, 1],
      [996, 366, 1.1],
    ],
    campus: [
      ["......ww.", "..www..ww", "w..w.w.ww", ".ww..w..."],
      ["w....", "wwwww", "www.w", "w.www"],
      [".w.w..w.w.w", "ww.w...ww..", "w...w.ww..w"],
    ],
    lights: [
      [20, 163],
      [995, 189],
    ],
  },
  narrow: {
    width: 390,
    height: 800,
    tents: ["Delta Rho", "Gamma Sigma Rho", "Lambda Mu"],
    tent: 116,
    gap: 9,
    ground: 330,
    trees: [
      [6, 300, 0.8],
      [386, 300, 0.8],
    ],
    campus: [
      ["...", "...", "ww.", "..w"],
      ["w", "w", "w", "w"],
      ["www", "..w", ".w."],
    ],
    campusAt: "translate(55 83) scale(.72)",
    lights: [
      [-40, 163],
      [450, 163],
    ],
  },
} as const satisfies Record<string, Drawing>;

/** The stripes on a tent's edge. */
const STRIPES = 8;

function Tent({
  name,
  x,
  width: w,
  ground,
  fills,
}: {
  name: TentName;
  x: number;
  width: number;
  ground: number;
  fills: { inside: string; folds: string };
}) {
  const { cloth, shade } = CLOTHS[name];
  const h = w * 1.06;
  const peak = tenths(ground - h);
  const eave = tenths(ground - h * 0.62);
  const table = tenths(ground - h * 0.235);
  const stripe = (w + 8) / STRIPES;
  const head = w * 0.088;
  const headY = ground - h * 0.415;
  const front = `M13 ${tenths(table + 5)}H${w - 13}L${w - 9} ${ground}H9Z`;
  return (
    <g transform={`translate(${x})`}>
      <path d={`M7 ${eave + 4}H${w - 7}V${ground}H7Z`} fill={fills.inside} />
      {PEOPLE[name].map(([who, across]) => {
        const half = head * 1.28;
        const top = headY + head * 1.05;
        return (
          <g key={who} transform={`translate(${tenths(w * across)})`}>
            <path
              d={`M${tenths(-half)} ${tenths(ground - h * 0.2)}V${tenths(top + half * 0.75)}q0-${tenths(half * 0.62)} ${tenths(half * 0.74)}-${tenths(half * 0.66)}h${tenths(half * 0.52)}q${tenths(half * 0.74)} ${tenths(half * 0.04)} ${tenths(half * 0.74)} ${tenths(half * 0.66)}V${tenths(ground - h * 0.2)}Z`}
              fill={mix(tintFor(who).front, "#2a2030", 42)}
            />
            <Face who={who} y={tenths(headY)} r={tenths(head)} />
          </g>
        );
      })}
      <rect x="4" y={eave} width="5" height={ground - eave} fill="#cfc6d8" />
      <rect
        x={w - 9}
        y={eave}
        width="5"
        height={ground - eave}
        fill="#9b90aa"
      />
      <path d={`M${w / 2} ${peak}L-4 ${eave}H${w + 4}Z`} fill={cloth} />
      <path
        d={`M${w / 2} ${peak}L${tenths(w * 0.3)} ${eave}H${tenths(w * 0.7)}Z`}
        fill={mix(cloth, "#fff", 16)}
      />
      <path
        d={`M${w / 2} ${peak}L${tenths(w * 0.7)} ${eave}H${w + 4}Z`}
        fill={shade}
        opacity=".55"
      />
      {Array.from({ length: STRIPES }, (_, i) => (
        <path
          key={i}
          d={`M${tenths(i * stripe - 4)} ${eave - 0.5}h${tenths(stripe + 0.3)}v${tenths(h * 0.055)}a${tenths(stripe / 2)} ${tenths(stripe * 0.42)} 0 0 1-${tenths(stripe + 0.3)} 0Z`}
          fill={i % 2 ? "#f3e9d6" : cloth}
        />
      ))}
      <path d={front} fill={cloth} />
      <path d={front} fill={fills.folds} />
      <rect
        x="8"
        y={table}
        width={w - 16}
        height="6"
        rx="1.5"
        fill={mix(cloth, "#fff", 42)}
      />
      <text
        x={w / 2}
        y={tenths(table + h * 0.15)}
        fill="#fff"
        fontSize={tenths(w * 0.083)}
        fontWeight="600"
        letterSpacing="-.01em"
        textAnchor="middle"
      >
        {name}
      </text>
    </g>
  );
}

function Windows({
  lit,
  x,
  across,
  y,
  apart: [dx, dy],
  size: [width, height],
}: {
  lit: Lit;
  /** The wall they are in the middle of. */
  x: number;
  across: number;
  y: number;
  apart: Point;
  size: Point;
}) {
  const left = x + (across - (lit[0]!.length - 1) * dx - width) / 2;
  return lit.flatMap((floor, row) =>
    [...floor].map((light, i) => (
      <rect
        key={`${row}-${i}`}
        x={tenths(left + i * dx)}
        y={y + row * dy}
        width={width}
        height={height}
        rx="1"
        fill={light === "w" ? "#ffcf80" : "#2a2342"}
      />
    )),
  );
}

/** Two halls with a clock tower between them, on the same ground. */
function Campus({
  width,
  ground,
  lit: [left, middle, right],
}: {
  width: number;
  ground: number;
  lit: Drawing["campus"];
}) {
  const at = (share: number) => tenths(width * share);
  const wall = { left: at(0.02), middle: at(0.385), right: at(0.625) };
  const across = { left: at(0.33), middle: at(0.2), right: at(0.37) };
  const tower = tenths(wall.middle + across.middle / 2);
  return (
    <>
      <path
        d={`M${wall.left} ${ground}v-196h${across.left}v196Z`}
        fill="#40365a"
      />
      <path
        d={`M${tenths(wall.left - 7)} ${ground - 204}h${across.left + 14}v10h${-across.left - 14}Z`}
        fill="#6d6090"
      />
      <Windows
        lit={left}
        x={wall.left}
        across={across.left}
        y={ground - 176}
        apart={[33, 42]}
        size={[18, 25]}
      />
      <path
        d={`M${wall.middle} ${ground}v-236h${across.middle}v236Z`}
        fill="#4a3f66"
      />
      <path
        d={`M${tenths(wall.middle - 8)} ${ground - 236}L${tower} ${ground - 292}L${tenths(wall.middle + across.middle + 8)} ${ground - 236}Z`}
        fill="#5f5380"
      />
      <path
        d={`M${tenths(tower - 18)} ${ground - 318}h36v46h-36Z`}
        fill="#4a3f66"
      />
      <path
        d={`M${tenths(tower - 24)} ${ground - 318}l24-30l24 30Z`}
        fill="#6d6090"
      />
      <circle cx={tower} cy={ground - 297} r="11.5" fill="#ffe3a6" />
      <path
        d={`M${tower} ${ground - 304}v7h5`}
        fill="none"
        stroke="#4a2f12"
        strokeWidth="2"
      />
      <Windows
        lit={middle}
        x={wall.middle}
        across={across.middle}
        y={ground - 214}
        apart={[34, 46]}
        size={[17, 28]}
      />
      <path
        d={`M${wall.right} ${ground}v-170h${across.right}v170Z`}
        fill="#3a3152"
      />
      <path
        d={`M${tenths(wall.right - 7)} ${ground - 178}h${across.right + 14}v10h${-across.right - 14}Z`}
        fill="#5f5380"
      />
      <Windows
        lit={right}
        x={wall.right}
        across={across.right}
        y={ground - 150}
        apart={[32, 44]}
        size={[20, 24]}
      />
    </>
  );
}

function Tree({ x, y, scale }: { x: number; y: number; scale: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path d="M-3 0v-44h6v44Z" fill="#2a1f2c" />
      <circle cy="-64" r="34" fill="#2c4a45" />
      <circle cx="-22" cy="-48" r="23" fill="#264039" />
      <circle cx="22" cy="-50" r="24" fill="#31554d" />
    </g>
  );
}

/** How far the wire hangs between two of its hooks, and how far apart the bulbs are. */
const SAG = 40;
const BULBS_APART = 27;

function Lights({ hooks }: { hooks: readonly Point[] }) {
  const spans = hooks.slice(1).map((to, i) => {
    const from = hooks[i]!;
    const middle: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + SAG];
    const pieces = Math.max(4, Math.round((to[0] - from[0]) / BULBS_APART));
    const bulbs = Array.from({ length: pieces - 1 }, (_, k): Point => {
      const t = (k + 1) / pieces;
      const along = (axis: 0 | 1) =>
        (1 - t) ** 2 * from[axis] +
        2 * t * (1 - t) * middle[axis] +
        t * t * to[axis];
      return [tenths(along(0)), tenths(along(1) + 4)];
    });
    return {
      d: `M${from.map(tenths)}Q${middle.map(tenths)} ${to.map(tenths)}`,
      bulbs,
    };
  });
  return (
    <>
      {spans.map(({ d }) => (
        <path key={d} d={d} fill="none" stroke="#1c1726" strokeWidth="1.8" />
      ))}
      {spans.flatMap(({ bulbs }) =>
        bulbs.map(([x, y]) => (
          <g key={`${x}-${y}`}>
            <circle cx={x} cy={y} r="9" fill="#ffd98a" opacity=".16" />
            <circle cx={x} cy={y} r="3.3" fill="#fff0c4" />
          </g>
        )),
      )}
    </>
  );
}

export function Tents({
  size,
  className,
}: {
  size: keyof typeof DRAWINGS;
  className?: string;
}) {
  const drawing: Drawing = DRAWINGS[size];
  const { width, height, tents, tent, gap, ground, trees, lights } = drawing;
  // Each drawing has its own fills: one that isn't shown has none to lend.
  const id = (fill: string) => `fair-${size}-${fill}`;
  const row = tents.length * (tent + gap) - gap;
  const places = tents.map((name, i) => ({
    name,
    x: (width - row) / 2 + i * (tent + gap),
  }));
  const far = ground - 34;
  const campus = <Campus width={width} ground={far} lit={drawing.campus} />;
  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id("inside")} x2="0" y2="1">
          <stop stopColor="#ffd98a" />
          <stop offset="1" stopColor="#e8954a" />
        </linearGradient>
        <linearGradient id={id("folds")}>
          <stop stopOpacity=".22" />
          <stop offset=".12" stopOpacity="0" />
          <stop offset=".3" stopOpacity=".14" />
          <stop offset=".46" stopOpacity="0" />
          <stop offset=".66" stopOpacity=".16" />
          <stop offset=".84" stopOpacity="0" />
          <stop offset="1" stopOpacity=".3" />
        </linearGradient>
        <linearGradient id={id("lawn")} x2="0" y2="1">
          <stop stopColor="#33584f" />
          <stop offset=".5" stopColor="#1d3537" />
          <stop offset="1" stopColor="#16262a" />
        </linearGradient>
      </defs>
      {drawing.campusAt ? <g transform={drawing.campusAt}>{campus}</g> : campus}
      {trees.map(([x, y, scale]) => (
        <Tree key={x} x={x} y={y} scale={scale} />
      ))}
      <rect
        x="-3000"
        y={ground - 36}
        width={width + 6000}
        height={3 * height}
        fill={`url(#${id("lawn")})`}
      />
      <Lights
        hooks={[
          lights[0],
          ...places.map(({ x }): Point => [
            x + tent / 2,
            ground - tent * 1.06 + 2,
          ]),
          lights[1],
        ]}
      />
      {places.map(({ name, x }) => (
        <Tent
          key={name}
          name={name}
          x={x}
          width={tent}
          ground={ground}
          fills={{
            inside: `url(#${id("inside")})`,
            folds: `url(#${id("folds")})`,
          }}
        />
      ))}
    </svg>
  );
}
