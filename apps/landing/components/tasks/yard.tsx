import { useId } from "react";
import { dice } from "../building/dice";
import { LeafPile, Rake } from "./leaves";

const WIDTH = 1600;
const HEIGHT = 760;

type Row = {
  y: number;
  sizes: [smallest: number, biggest: number];
  sway: number;
  colours: string[];
};

/** The rows of trees at the end of the lawn from the back, then the hedge in front of them. */
const ROWS: Row[] = [
  { y: 304, sizes: [40, 58], sway: 10, colours: ["#6e4a3f"] },
  { y: 346, sizes: [34, 50], sway: 9, colours: ["#8f4f31", "#96542f"] },
  {
    y: 384,
    sizes: [28, 44],
    sway: 8,
    colours: ["#b1622f", "#a4572d", "#bd7236"],
  },
  {
    y: 429,
    sizes: [20, 29],
    sway: 5,
    colours: ["#41573a", "#4a6340", "#3a5036"],
  },
];

/** One row, its crowns close enough together to hide what is behind them. */
function Trees({ y, sizes, sway, colours }: Row) {
  const { between, oneOf } = dice(y);
  const crowns = [];
  for (let x = -30; x < WIDTH + 40;) {
    const size = between(...sizes);
    crowns.push(
      <circle
        key={crowns.length}
        cx={x.toFixed()}
        cy={(y + between(-sway, sway)).toFixed()}
        r={size.toFixed()}
        fill={oneOf(colours)}
      />,
    );
    x += size * 0.98;
  }
  return (
    <>
      <path d={`M0 ${y}h${WIDTH}v167H0Z`} fill={colours[0]} />
      {crowns}
    </>
  );
}

const STRIPES = 9;

/** The front lawn in the morning, mowed in stripes, with nothing on it. */
export function Yard({ className }: { className?: string }) {
  const sky = useId();
  const grass = useId();
  return (
    <svg
      className={className}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={sky} x2="0" y2="1">
          <stop stopColor="#2c4a55" />
          <stop offset="1" stopColor="#6f8c86" />
        </linearGradient>
        <linearGradient id={grass} x2="0" y2="1">
          <stop stopColor="#6d9a52" />
          <stop offset="1" stopColor="#3f6d3f" />
        </linearGradient>
      </defs>
      <path d={`M0 0h${WIDTH}v${HEIGHT}H0Z`} fill={`url(#${sky})`} />
      {ROWS.map((row) => (
        <Trees key={row.y} {...row} />
      ))}
      <path d="M0 456Q640 437 1600 456V760H0Z" fill={`url(#${grass})`} />
      {Array.from({ length: STRIPES }, (_, i) => {
        const far = (WIDTH * (i + 0.5)) / STRIPES;
        const near = WIDTH / 2 + (far - WIDTH / 2) * 1.9;
        return (
          <path
            key={i}
            d={`M${far - 40} 450h80L${near + 80} ${HEIGHT}h-160Z`}
            fill="#fff"
            opacity=".05"
          />
        );
      })}
    </svg>
  );
}

/** A paper bag full of leaves. */
function Bag() {
  return (
    <>
      <path
        d="M-40-112-30-122-18-112-6-124 8-112 20-123 32-112 42-120 44 0H-44Z"
        fill="#c4874c"
      />
      <path d="M14-117 20-123 32-112 42-120 44 0H22Z" fill="#a96f3a" />
      <path d="M-40-112Q-30-140-8-132T36-114Z" fill="#c8622f" />
      <path
        d="M-30-122q12-14 24-6M2-130q14-4 22 10"
        fill="none"
        stroke="#e09a3e"
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path
        d="M-40-112-30-122-18-112-6-124 8-112 20-123 32-112 42-120 43-98H-41Z"
        fill="#cf955b"
      />
      <path d="M-14-94-18-4" stroke="#a96f3a" strokeWidth="2" opacity=".6" />
    </>
  );
}

/** From the back. The one that faces the other way is flipped. */
const BAGS = [
  { x: 318, y: 406, scale: [0.98, 0.98], shadow: 58 },
  { x: 422, y: 412, scale: [-1.04, 1.04], shadow: 62 },
  { x: 370, y: 432, scale: [1.1, 1.1], shadow: 66 },
];

function Shadow({ x, y, width }: { x: number; y: number; width: number }) {
  return (
    <ellipse cx={x} cy={y} rx={width} ry="9" fill="#16301c" opacity=".35" />
  );
}

/** What the finished job looks like: a pile, three full bags and the rake, on 640 by 480. */
export function Raked({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 640 480" aria-hidden="true">
      <Shadow x={150} y={418} width={108} />
      <g transform="translate(150 416)">
        <LeafPile width={196} height={84} count={190} leaf={8.6} />
      </g>
      <Shadow x={526} y={428} width={46} />
      <g transform="translate(522 388) rotate(-29)">
        <Rake length={190} />
      </g>
      {BAGS.map(({ x, y, scale, shadow }) => (
        <g key={x}>
          <Shadow x={x + 4} y={y + 2} width={shadow} />
          <g transform={`translate(${x} ${y}) scale(${scale.join(" ")})`}>
            <Bag />
          </g>
        </g>
      ))}
    </svg>
  );
}
