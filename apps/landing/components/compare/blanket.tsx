import type { Other } from "./pages";
import { Thing, type ThingName } from "./things/sheet";

type Owner = Other | "frapp";

/** What each blanket is made of: checks, and on the other apps' a thin line through them. */
const CLOTHS: Record<
  Owner,
  { check: number; ground: string; bands: string; line?: string; hem: string }
> = {
  groupme: {
    check: 64,
    ground: "#5f87b8",
    bands: "rgb(255 255 255 / .16)",
    line: "rgb(33 63 102 / .45)",
    hem: "#e6eef8",
  },
  discord: {
    check: 64,
    ground: "#7d74b4",
    bands: "rgb(255 255 255 / .15)",
    line: "rgb(56 48 107 / .45)",
    hem: "#ebe8f8",
  },
  frapp: {
    check: 72,
    ground: "#f3e6cb",
    bands: "rgb(192 70 63 / .5)",
    hem: "#a63a34",
  },
};
const clothOf = (owner: Owner) => `cloth-${owner}`;

/** The cloth of one of the blankets, for the page's `defs`. */
export function Cloth({ owner }: { owner: Owner }) {
  const { check, ground, bands, line } = CLOTHS[owner];
  const half = check / 2;
  return (
    <pattern
      id={clothOf(owner)}
      width={check}
      height={check}
      patternUnits="userSpaceOnUse"
    >
      <path d={`M0 0h${check}v${check}H0Z`} fill={ground} />
      <path d={`M0 0h${half}v${check}H0Z`} fill={bands} />
      <path d={`M0 0h${check}v${half}H0Z`} fill={bands} />
      {line ? (
        <path d="M46 0v64M0 46h64" stroke={line} strokeWidth="3" />
      ) : null}
    </pattern>
  );
}

/** How far each thing is from the middle of its own square, and how it's turned, so that nobody seems to have measured. */
const PUT_DOWN = {
  other: [
    [-2.6, 0.4, -1.8],
    [1, 1, -6.1],
    [-4.9, 2.7, -3.4],
    [-2.7, 4, -0.4],
    [3.4, -0.2, 1.9],
    [-3.5, 1.1, 5.2],
    [0.2, 1.9, 2.4],
    [-4.4, 2.1, 1.3],
  ],
  frapp: [
    [1.2, 1.9, 4.1],
    [4.4, 1.9, 5.9],
    [-4.7, -0.3, 6.2],
    [1.5, 3.2, -5.4],
    [-0.3, -2, 0.6],
    [0.7, -3.9, -4],
    [-2.2, 3.3, 3.7],
    [-3.4, 2.4, -5.1],
    [1.2, -3, -7],
    [3.7, -2.3, -4],
    [4.8, 3, -2.9],
  ],
} as const;

/** Rows of `columns` squares, with the last row in the middle. */
function squares(
  count: number,
  {
    width,
    height,
    columns,
  }: { width: number; height: number; columns: number },
) {
  const rows = Math.ceil(count / columns);
  const across = (width - 46) / columns;
  const down = (height - 34) / rows;
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / columns);
    const inRow = Math.min(columns, count - row * columns);
    return {
      x: ((i % columns) - (inRow - 1) / 2) * across,
      y: 17 - height / 2 + down * (row + 0.5),
    };
  });
}

export type Spread = {
  width: number;
  height: number;
  columns: number;
  /** How big the things on it are. */
  scale: number;
  /** How far along the top its label is sewn on. */
  label: number;
  fringe: number;
};

function Label({ name }: { name: string }) {
  const width = name.length * 15 + 38;
  return (
    <g transform="rotate(-2)">
      <rect
        x={-width / 2}
        y="-24"
        width={width}
        height="44"
        rx="4"
        fill="#fffaf0"
      />
      <rect
        x={5 - width / 2}
        y="-19"
        width={width - 10}
        height="34"
        rx="2"
        fill="none"
        stroke="#b9ab90"
        strokeWidth="1.6"
        strokeDasharray="5 4"
      />
      <text
        y="6"
        fill="#241f2c"
        fontSize="25"
        fontWeight="700"
        letterSpacing="-.02em"
        textAnchor="middle"
      >
        {name}
      </text>
    </g>
  );
}

/** A picnic blanket from above, with `things` laid out on it. The origin is its middle. */
export function Blanket({
  owner,
  name,
  things,
  spread,
}: {
  owner: Owner;
  name: string;
  things: readonly ThingName[];
  spread: Spread;
}) {
  const { width, height, scale, label, fringe } = spread;
  const [right, bottom] = [width / 2, height / 2];
  const { hem } = CLOTHS[owner];
  const threads = Math.floor(height / 11);
  const threadAt = (i: number) =>
    (6 - bottom + (i * (height - 12)) / (threads - 1)).toFixed(1);
  const placed = PUT_DOWN[owner === "frapp" ? "frapp" : "other"];
  const middles = squares(things.length, spread);
  return (
    <>
      <path
        d={`M${8 - right} ${12 - bottom}H${right + 8}V${bottom + 14}H${8 - right}Z`}
        fill="#0d2a18"
        opacity=".34"
      />
      <path
        d={Array.from({ length: threads }, (_, i) =>
          [-1, 1].map(
            (side) => `M${side * right} ${threadAt(i)}h${side * fringe}`,
          ),
        )
          .flat()
          .join("")}
        stroke={hem}
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <rect
        x={-right}
        y={-bottom}
        width={width}
        height={height}
        fill={`url(#${clothOf(owner)})`}
      />
      <path
        d={`M${-right} ${-bottom}H${right}M${-right} ${bottom}H${right}`}
        stroke={hem}
        strokeWidth="7"
      />
      {things.map((thing, i) => {
        const { x, y } = middles[i]!;
        const [across, down, turn] = placed[i]!;
        return (
          <g
            key={thing}
            transform={`translate(${(x + across).toFixed(1)} ${(y + down).toFixed(1)}) rotate(${turn}) scale(${scale})`}
          >
            <Thing name={thing} />
          </g>
        );
      })}
      <g transform={`translate(${label} ${-bottom})`}>
        <Label name={name} />
      </g>
    </>
  );
}
