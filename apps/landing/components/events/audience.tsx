import { Bust } from "../building/bust";
import { YOU } from "../building/people";
import { SHIRTS } from "../building/clothes";
import styles from "./theater.module.css";

/** How far apart the seats are, and how low the front of the picture cuts them off. */
const SEAT = 100;
const FOOT = 230;

const ROWS = {
  back: [
    "TV",
    "DO",
    "EM",
    "SW",
    "JP",
    "KT",
    "LA",
    "YD",
    "XC",
    "BP",
    "RS",
    "GM",
    "HG",
    "FN",
  ],
  front: ["ZR", "AC", "QT", "NL", "CH", YOU, "OB", "WC", "PR", "JE", "MK"],
};

/** Who brought a blanket. */
const BLANKETS: Record<string, { wool: string; stripe: string }> = {
  SW: { wool: "#2f6f58", stripe: "#7fc4a0" },
  RS: { wool: "#7a5a1e", stripe: "#f4cb63" },
  QT: { wool: "#34659a", stripe: "#a9cdf0" },
  OB: { wool: "#2f6f58", stripe: "#7fc4a0" },
  JE: { wool: "#7a5a1e", stripe: "#f4cb63" },
};
const blanketOf = (who: string) => `blanket-${who}`;

const POPPED = [
  [20, 38, 11, "#fff3cf"],
  [36, 30, 12, "#ffe7a0"],
  [54, 30, 12, "#fff3cf"],
  [70, 38, 11, "#ffe7a0"],
  [45, 40, 12, "#fff8e4"],
  [30, 18, 8, "#fff3cf"],
  [60, 17, 8, "#ffe7a0"],
] as const;

function Popcorn() {
  return (
    <g transform="translate(22 36) scale(.62)">
      <path d="M14 44h62l-8 84H22Z" fill="#fbf5ea" />
      <path
        d="M26 44h10l2 84h-8ZM46 44h10l-3 84h-6ZM66 44h10l-8 84h-5Z"
        fill="#c8392f"
      />
      {POPPED.map(([x, y, r, fill]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill={fill} />
      ))}
    </g>
  );
}

/** Somebody in the row, in what they came in or wrapped up in their blanket. */
function Viewer({ who }: { who: string }) {
  const blanket = BLANKETS[who];
  if (!blanket) return <Bust who={who} to={FOOT} shirt={SHIRTS[who]} />;
  return (
    <>
      <pattern
        id={blanketOf(who)}
        patternUnits="userSpaceOnUse"
        x="-60"
        y="80"
        width="120"
        height="160"
      >
        <path d="M0 0h120v160H0Z" fill={blanket.wool} />
        <path
          d="M0 20q60-14 120 0M0 37q60-14 120 0M0 54q60-14 120 0"
          fill="none"
          stroke={blanket.stripe}
          strokeWidth="6.4"
        />
      </pattern>
      <Bust who={who} to={FOOT} shirt={`url(#${blanketOf(who)})`} />
      <path
        d="M-17 83q17 16 34 0"
        fill="none"
        stroke={blanket.stripe}
        strokeWidth="5.3"
        strokeLinecap="round"
      />
    </>
  );
}

function Row({ people, className }: { people: string[]; className?: string }) {
  const at = (i: number) => SEAT / 2 + i * SEAT;
  return (
    <svg className={className} viewBox={`0 0 ${people.length * SEAT} ${FOOT}`}>
      {people.map((who, i) => (
        <g key={who} transform={`translate(${at(i)})`}>
          {who === YOU ? <Popcorn /> : null}
          {/* Nobody is quite the same height. */}
          <g transform={`translate(0 ${(i * 37) % 11}) scale(.94)`}>
            <Viewer who={who} />
          </g>
        </g>
      ))}
      {people.map((who, i) => (
        <g key={who} transform={`translate(${at(i)})`}>
          <path
            d={`M-49 ${FOOT}v-90q0-20 20-20h58q20 0 20 20v90Z`}
            fill="#7c2436"
          />
          <path
            d="M-49 146v-6q0-20 20-20h58q20 0 20 20v6q0-18-20-18h-58q-20 0-20 18Z"
            fill="#a63a4d"
          />
        </g>
      ))}
    </svg>
  );
}

/** Two rows of people from behind, watching the screen. */
export function Audience() {
  return (
    <div className={styles.audience} aria-hidden="true">
      <Row people={ROWS.back} className={styles.back} />
      <Row people={ROWS.front} className={styles.front} />
    </div>
  );
}
