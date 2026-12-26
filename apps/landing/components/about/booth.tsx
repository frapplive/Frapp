import { Arm } from "../building/arms";
import { SHIRTS } from "../building/clothes";
import { tenths } from "../building/numbers";
import { tintFor, YOU } from "../building/people";
import type { Point } from "../building/pipes";
import { UpperBody } from "../building/standing";
import styles from "./diner.module.css";
import { Mug } from "./mug";

const WIDTH = 760;
const HEIGHT = 640;

/** The two leaning in from either side. The one on the right mirrors the left one. */
const LEANING = [
  { who: "YD", side: -1 },
  { who: YOU, side: 1 },
] as const;
const lean = (side: -1 | 1) =>
  `translate(${side < 0 ? 118 : WIDTH - 118} 523) rotate(${side * -10})`;
/** Where their left elbow and hand are, by how wide the paper is. */
const HOLDING: Record<"wide" | "narrow", { elbow: Point; hand: Point }> = {
  wide: { elbow: [-49, -56], hand: [14, -55] },
  narrow: { elbow: [-54, -43], hand: [-1, -17] },
};

/** Somebody in the booth. The table hides where they end. */
function Reader({ who }: { who: string }) {
  const shirt = SHIRTS[who] ?? tintFor(who).shirt;
  return (
    <g transform="scale(1.36)">
      <path d="M-40-61h80v360h-80Z" fill={shirt} />
      <UpperBody who={who} shirt={shirt} />
    </g>
  );
}

/** The window over the booth, with its blinds halfway up. */
function Outside() {
  return (
    <>
      <rect x="70" y="-60" width="620" height="236" rx="6" fill="#f0e3c8" />
      <path d="M84-46H382V162H84ZM394-46H676V162H394Z" fill="#7cc0d0" />
      <path
        d="M84 162V96q60-34 130-14t168-10v90ZM394 162V84q80-22 140-6t142-10v94Z"
        fill="#4f9a7a"
      />
      <path
        d="M84 162v-30q90-16 298-6v36ZM394 162v-34q120-6 282 4v30Z"
        fill="#3a7d62"
      />
      <circle cx="600" cy="-6" r="24" fill="#ffe9ad" />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect
          key={i}
          x="78"
          y={-52 + i * 15}
          width="604"
          height="9"
          rx="2"
          fill="#fff8e8"
          opacity={(0.95 - 0.04 * i).toFixed(2)}
        />
      ))}
    </>
  );
}

const SEAMS = [1, 2, 3, 4, 5, 6, 7].map((i) => `M${4 + i * 94} 206V960`);

/** A red booth under a window, and the three people in it. */
export function Booth() {
  return (
    <svg
      className={styles.seats}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      aria-hidden="true"
    >
      <g transform="translate(0 -18)">
        <Outside />
      </g>
      <path d="M-10 214q0-26 26-26H744q26 0 26 26V960H-10Z" fill="#8f2f33" />
      <path d="M4 224q0-20 20-20H736q20 0 20 20V960H4Z" fill="#c1454a" />
      <path d={SEAMS.join("")} stroke="#8f2f33" strokeWidth="4" />
      <path d="M4 224q0-20 20-20H736q20 0 20 20v14H4Z" fill="#e0686a" />
      {LEANING.map(({ who, side }) => (
        <g key={who} transform={lean(side)}>
          <Reader who={who} />
        </g>
      ))}
      <g transform="translate(380 495)">
        <Reader who="PR" />
      </g>
    </svg>
  );
}

/** The arms of the two at the sides, over the paper they hold up. */
export function HoldingThePaper({ size }: { size: keyof typeof HOLDING }) {
  const { elbow, hand } = HOLDING[size];
  const mirrored = ([x, y]: Point, side: -1 | 1): Point => [-side * x, y];
  return (
    <svg
      className={`${styles.arms} ${styles[size]}`}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      aria-hidden="true"
    >
      {LEANING.map(({ who, side }) => (
        <g key={who} transform={`${lean(side)} scale(1.36)`}>
          <Arm
            who={who}
            elbow={mirrored(elbow, side)}
            hand={mirrored(hand, side)}
          />
        </g>
      ))}
    </svg>
  );
}

function Pancakes() {
  return (
    <>
      <ellipse cy="48" rx="64" ry="12" fill="#fff" />
      <path d="M-40 44q0-9 40-9t40 9v3q-8 7-40 7t-40-7Z" fill="#d79a4e" />
      <path d="M-38 34q0-9 38-9t38 9v4q-8 7-38 7t-38-7Z" fill="#e6b063" />
      <path d="M-36 24q0-9 36-9t36 9v4q-8 7-36 7t-36-7Z" fill="#edbf78" />
      <rect x="-9" y="10" width="19" height="9" rx="2" fill="#fff2b8" />
    </>
  );
}

function Syrup() {
  return (
    <>
      <path d="M-15 0v-34q0-8 8-10v-10H7v10q8 2 8 10V0Z" fill="#7d3416" />
      <path d="M-8-54H8v-8H-8Z" fill="#c1454a" />
      <path d="M-15-27h30v16h-30Z" fill="#fff3da" />
    </>
  );
}

/** The table in front of them, with breakfast on it, and the dark under it. */
export function Table() {
  const shadow = (x: number, y: number, across: number) => (
    <ellipse
      cx={x}
      cy={y}
      rx={across}
      ry={tenths(across * 0.2)}
      opacity=".22"
    />
  );
  return (
    <svg className={styles.table} viewBox="0 0 760 150" aria-hidden="true">
      <defs>
        <linearGradient id="about-under-table" x2="0" y2="1">
          <stop stopOpacity=".42" />
          <stop offset="1" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M-10 94H770V520H-10Z" fill="#2c0d13" opacity=".66" />
      <path d="M-10 94H770V136H-10Z" fill="url(#about-under-table)" />
      <path d="M364 94h32V150h-32Z" fill="#aeb5c1" />
      <path d="M371 94h7V150h-7Z" fill="#e4e8ef" />
      <path d="M300 150q4-14 64-16h32q60 2 64 16Z" fill="#8d949f" />
      <path d="M-40 34H800L830 72H-70Z" fill="#b9753f" />
      <path d="M-40 34H800l3 4H-43Z" fill="#d6965c" />
      <path
        d="M20 47H330M420 58H770M-30 62H210M480 44H690"
        stroke="#a2622f"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M-70 72H830v22H-70Z" fill="#bcc2cc" />
      <path d="M-70 78H830M-70 86H830" stroke="#8d949f" strokeWidth="2" />
      <path d="M146 34H614l16 13H130Z" opacity=".2" />
      {shadow(78, 57, 72)}
      <g transform="translate(78)">
        <Pancakes />
      </g>
      {shadow(174, 64, 26)}
      <g transform="translate(170 54) scale(1.2)">
        <Mug colour="#2f8ba0" />
      </g>
      {shadow(696, 64, 28)}
      <g transform="translate(692 52) scale(1.3)">
        <Mug colour="#fdc554" />
      </g>
      {shadow(634, 61, 24)}
      <g transform="translate(632 60)">
        <Syrup />
      </g>
    </svg>
  );
}
