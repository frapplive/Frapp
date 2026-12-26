import styles from "./light-tower.module.css";

/** The crossed bars down a tower start here, and each cross is this tall. */
const FIRST_CROSS = 80;
const CROSS = 90;
const CROSSES = 20;

/** Half of how wide a tower is, `y` down it. */
const half = (y: number) => 9 + 7 * Math.min(1, (y - 70) / 830);

const CROSSED = Array.from({ length: CROSSES }, (_, i) => {
  const [top, bottom] = [
    FIRST_CROSS + i * CROSS,
    FIRST_CROSS + (i + 1) * CROSS,
  ];
  const [above, below] = [half(top), half(bottom)];
  const bar = (side: number) =>
    `M${(70 - side * above).toFixed(1)} ${top}L${(70 + side * below).toFixed(1)} ${bottom}`;
  return bar(1) + bar(-1);
}).join("");

/** A light tower at one side of the field. It goes on down behind the stands. */
export function LightTower({ side }: { side: "left" | "right" }) {
  return (
    <svg
      className={`${styles.tower} ${styles[side]}`}
      viewBox="0 0 140 900"
      preserveAspectRatio="xMidYMin"
      aria-hidden="true"
    >
      <path d="M58 70h24l8 830v1100H50V900Z" fill="#0b2231" />
      <path d={CROSSED} fill="none" stroke="#1c4256" strokeWidth="3" />
      <g className={styles.lights}>
        <rect x="14" y="8" width="112" height="62" rx="6" fill="#1d3f50" />
        {[26, 50].map((y) =>
          [34, 58, 82, 106].map((x) => (
            <circle key={`${x} ${y}`} cx={x} cy={y} r="9.5" fill="#f4fbff" />
          )),
        )}
      </g>
    </svg>
  );
}
