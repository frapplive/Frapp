import { Arm } from "../building/arms";
import { SHIRTS } from "../building/clothes";
import { tenths } from "../building/numbers";
import { YOU } from "../building/people";
import { Standing } from "../building/standing";
import { dice } from "../building/dice";
import { Dog } from "../building/dog";
import { FloatRing } from "./float-ring";
import { Jumper, Splash, Swimmer } from "./jumper";
import styles from "./lake.module.css";

type OnTheDock = { x: number; doing: React.ComponentType };
type Lake = {
  size: readonly [width: number, height: number];
  /** How far down the other shore, the top of the dock and the water under it are. */
  shore: number;
  deck: number;
  water: number;
  scale: number;
  /** How far everything goes on past either edge of the picture. */
  beyond: number;
  /** Where the dock starts, and the posts it stands on. */
  end: number;
  posts: readonly number[];
  onTheDock: readonly OnTheDock[];
  /** From where they stand, how far over the dock they go, and where they come down. */
  jump: { from: number; up: number; to: number };
  /** The two rings on the water around them. */
  rings: readonly [number, number];
  clouds: readonly { x: number; y: number; scale: number }[];
  waves: number;
};

function Cheering() {
  return (
    <>
      <Standing who="KT" shirt={SHIRTS.KT} />
      <Arm who="KT" elbow={[-54, -126]} hand={[-57, -164]} />
      <Arm who="KT" elbow={[54, -126]} hand={[57, -164]} />
    </>
  );
}

function WithATowel() {
  return (
    <>
      <Standing who="JP" shirt={SHIRTS.JP} />
      <path d="M-30-150q12-10 26-4l-4 76h-24Z" fill="#f2e6cf" />
      <path d="M-29-96h23v6h-23.5Z" fill="#fff" opacity=".55" />
      <Arm who="JP" elbow={[50, -82]} hand={[34, -54]} />
      <Arm who="JP" elbow={[-50, -86]} hand={[-20, -98]} />
    </>
  );
}

function InAFloatRing() {
  return (
    <>
      <g transform="translate(0 -88)">
        <FloatRing half="far" />
      </g>
      <Standing who={YOU} />
      <g transform="translate(0 -88)">
        <FloatRing half="near" />
      </g>
      <Arm who={YOU} elbow={[-54, -108]} hand={[-52, -90]} />
      <Arm who={YOU} elbow={[54, -108]} hand={[52, -90]} />
    </>
  );
}

const LookingOut = () => (
  <g transform="scale(-1.02 1.02)">
    <Dog />
  </g>
);

const LAKES = {
  wide: {
    size: [1440, 800],
    shore: 330,
    deck: 500,
    water: 610,
    scale: 0.98,
    beyond: 1250,
    end: 800,
    posts: [836, 1150, 1470, 1790, 2110, 2430],
    onTheDock: [
      { x: 966, doing: LookingOut },
      { x: 1078, doing: Cheering },
      { x: 1200, doing: WithATowel },
      { x: 1336, doing: InAFloatRing },
    ],
    jump: { from: 858, up: -150, to: 480 },
    rings: [70, 122],
    clouds: [
      { x: 690, y: 112, scale: 1.25 },
      { x: 1120, y: 66, scale: 1 },
    ],
    waves: 54,
  },
  narrow: {
    size: [430, 540],
    shore: 158,
    deck: 300,
    water: 404,
    scale: 0.72,
    beyond: 200,
    end: 134,
    posts: [166, 318, 470, 630],
    onTheDock: [
      { x: 258, doing: Cheering },
      { x: 357, doing: InAFloatRing },
    ],
    jump: { from: 172, up: -46, to: 88 },
    rings: [56, 82],
    clouds: [],
    waves: 26,
  },
} as const satisfies Record<string, Lake>;

/** The hills over the other shore, and the pines along it. */
function OtherShore({ size: [width], shore, scale, beyond }: Lake) {
  const { between } = dice(9);
  const [left, right] = [-beyond, width + beyond];
  const up = (height: number) => Math.round(shore - height * scale);
  const tiers = ["", "", ""];
  let trunks = "";
  for (let x = left; x < right;) {
    const height = between(56, 112) * scale;
    const width = height * 0.42;
    const middle = Math.round(x);
    tiers.forEach((_, i) => {
      const half = Math.round(width * (0.32 + 0.24 * i));
      const top = Math.round(shore + 4 - height * (1 - 0.13 * i));
      tiers[i] +=
        `M${middle} ${top}l${half} ${Math.round(height * (0.36 + 0.21 * i))}h${-2 * half}Z`;
    });
    trunks += `M${middle - 2} ${shore + 6}v${-Math.round(height * 0.14)}h4V${shore + 6}Z`;
    x += width * between(0.62, 1.15);
  }
  return (
    <>
      <path
        d={`M-900 ${shore}C-400 ${up(150)} ${width * 0.1} ${up(176)} ${tenths(width * 0.36)} ${up(96)}S${width * 0.75} ${up(190)} ${width} ${up(132)} ${width + 700} ${up(60)} ${width + 900} ${up(90)}H${width + 1300}V${shore + 4}H-900Z`}
        fill="#2d7480"
      />
      <path d={tiers[2]} fill="#1c545b" />
      <path d={tiers[1]} fill="#255b62" />
      <path d={tiers[0]} fill="#2e6268" />
      <path d={trunks} fill="#3a2a2a" />
    </>
  );
}

function Water({
  size: [width, height],
  shore,
  scale,
  beyond,
  waves,
  fill,
}: Lake & { fill: string }) {
  const { between } = dice(6);
  const [left, right] = [-beyond, width + beyond];
  return (
    <>
      <path
        d={`M${left} ${shore}H${right}V${height + 500}H${left}Z`}
        fill={fill}
      />
      <path
        d={`M${left} ${shore}H${right}v3H${left}Z`}
        fill="#a9dfe0"
        opacity=".7"
      />
      <g fill="none" stroke="#c9f0ee" strokeLinecap="round">
        {Array.from({ length: waves }, (_, i) => {
          // Longer, and further apart, towards you.
          const near = between(0, 1) ** 1.3;
          const half = Math.round((between(40, 150) * (0.4 + near)) / 2);
          return (
            <path
              key={i}
              d={`M${Math.round(between(-260, width + 260))} ${Math.round(shore + 14 + (height - shore) * near)}q${tenths(half / 2)}-${4 * scale} ${half} 0t${half} 0`}
              strokeOpacity={between(0.2, 0.42).toFixed(2)}
              strokeWidth={tenths(between(1.6, 3))}
            />
          );
        })}
      </g>
    </>
  );
}

const PLANK = 46;

/** The dock, from its end out over the water, with everybody who is waiting on it. */
function Dock({ size: [width], beyond, ...lake }: Lake) {
  const { deck, water, scale, end, posts, onTheDock } = lake;
  const long = Math.round((width + beyond - end) / scale);
  const deep = tenths((water - deck) / scale);
  return (
    <>
      {posts.map((x) => (
        <g key={x} transform={`translate(${x} ${deck}) scale(${scale})`}>
          <path d={`M-9-20H9V${deep + 26}H-9Z`} fill="#6b4630" />
          <path
            d={`M-9 ${deep + 26}H9l-3 52H-6Z`}
            fill="#123f4e"
            opacity=".55"
          />
          <path
            d={`M-24 ${deep + 26}q24-8 48 0`}
            fill="none"
            stroke="#dff7f5"
            strokeOpacity=".7"
            strokeWidth="3"
          />
          <path d="M-12-24h24v7h-24Z" fill="#8a5d40" />
        </g>
      ))}
      <g transform={`translate(${end} ${deck}) scale(${scale})`}>
        <path d={`M0 0H${long}v20H0Z`} fill="#a8744c" />
        <path d={`M0 0H${long}v5H0Z`} fill="#d6a573" />
        <path
          d={Array.from(
            { length: Math.floor(long / PLANK) },
            (_, i) => `M${(i + 1) * PLANK} 0v20`,
          ).join("")}
          stroke="#6b4630"
          strokeWidth="2"
        />
        <path d={`M0 20H${long}v7H0Z`} opacity=".25" />
      </g>
      {onTheDock.map(({ x, doing: Doing }) => (
        <g key={x} transform={`translate(${x} ${deck}) scale(${scale})`}>
          <Doing />
        </g>
      ))}
    </>
  );
}

/** One half of the rings on the water, behind whoever is in it or in front of them. */
function Rings({
  half,
  across,
}: {
  half: "far" | "near";
  across: Lake["rings"];
}) {
  const [inner, outer] = across;
  const arc = (x: number, y: number) =>
    `M-${x} 0A${x} ${y} 0 0 ${half === "far" ? 1 : 0} ${x} 0`;
  return (
    <g className={styles.rings} fill="none" stroke="#e9fbff">
      <path d={arc(inner, 11)} strokeWidth="3" />
      <path d={arc(outer, 20)} strokeOpacity=".5" strokeWidth="2.4" />
    </g>
  );
}

function Cloud() {
  return (
    <path
      d="M0 0c0-22 34-26 44-10 8-34 62-34 70-2 30-12 52 2 48 12Z"
      fill="#fff"
      opacity=".16"
    />
  );
}

/** A lake with a dock, and somebody who goes in first while the others watch. */
export function Lakeside({ size }: { size: keyof typeof LAKES }) {
  const lake: Lake = LAKES[size];
  const { deck, water, scale, jump, rings, clouds } = lake;
  const [width, height] = lake.size;
  const depths = `about-lake-${size}`;
  const waterline = `about-waterline-${size}`;
  return (
    <svg
      className={`${styles.drawing} ${styles[size]}`}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={depths} x2="0" y2="1">
          <stop stopColor="#4fa9b4" />
          <stop offset=".45" stopColor="#2c8193" />
          <stop offset="1" stopColor="#17566a" />
        </linearGradient>
        <clipPath id={waterline}>
          <path d="M-200-600H200V15H44Q0 31-44 15H-200Z" />
        </clipPath>
      </defs>
      <OtherShore {...lake} />
      <Water {...lake} fill={`url(#${depths})`} />
      {clouds.map(({ x, y, scale }) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${scale})`}>
          <Cloud />
        </g>
      ))}
      <Dock {...lake} />
      <g transform={`translate(${jump.to} ${water}) scale(${scale})`}>
        <g transform="translate(0 16)">
          <Rings half="far" across={rings} />
        </g>
        <g clipPath={`url(#${waterline})`}>
          <g className={styles.swimmer}>
            <Swimmer who="AC" />
          </g>
        </g>
        <g transform="translate(0 16)">
          <Rings half="near" across={rings} />
        </g>
        <g transform="translate(0 14)">
          <g className={styles.splash}>
            <Splash />
          </g>
        </g>
      </g>
      <g transform={`translate(${jump.from} ${deck}) scale(${scale})`}>
        <g className={styles.standing}>
          <Standing who="AC" shirt={SHIRTS.AC} />
        </g>
      </g>
      <g
        transform={`translate(${jump.to} ${tenths(water - 30 * scale)}) scale(${scale})`}
        style={
          {
            "--from": `${tenths((jump.from - jump.to) / scale - 32.5)}px`,
            "--dock": `${tenths((deck - water) / scale - 86.8)}px`,
            "--up": `${tenths(jump.up / scale)}px`,
          } as React.CSSProperties
        }
      >
        <g className={styles.across}>
          <g className={styles.over}>
            <g className={styles.tumbling}>
              <Jumper who="AC" />
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}
