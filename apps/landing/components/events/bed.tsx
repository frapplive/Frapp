import { tintFor, YOU } from "../building/people";
import styles from "./bedroom.module.css";

function Cat() {
  return (
    <>
      <path d="M446 158c-10-44 26-70 74-68 46 2 76 26 72 68Z" fill="#e39a4d" />
      <path
        d="M478 97q12 18 4 40M508 91q12 20 6 44M538 94q12 18 4 40"
        fill="none"
        stroke="#b9702b"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M566 158c-22-4-30-40-6-54l-3-22 16 11h16l15-11-1 24c15 16 10 48-12 52Z"
        fill="#eda75c"
      />
      <g fill="none" stroke="#4a2a10" strokeWidth="2.8" strokeLinecap="round">
        <path d="M570 122q5 5 10 0" />
        <path className={styles.asleep} d="M588 122q5 5 10 0" />
      </g>
      <g className={styles.awake}>
        <circle cx="593" cy="121" r="6.5" fill="#fff6d6" />
        <circle cx="594" cy="121" r="3.2" fill="#241206" />
      </g>
      <path d="M581 131h6l-3 3.5Z" fill="#7a3d1a" />
      <path
        d="M450 152q-26 2-20-22"
        fill="none"
        stroke="#e39a4d"
        strokeWidth="12"
        strokeLinecap="round"
      />
    </>
  );
}

function Laptop() {
  return (
    <>
      <path d="M226 146h110l8 8H222Z" fill="#cfc6d8" />
      <path d="M328 148l34-88q3-7 10-7h4q6 0 4 7l-36 90Z" fill="#a99fb8" />
      <path
        d="M328 148l33-86"
        stroke="#bfe6ff"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path d="M326 146 360 62 232 40 206 136Z" fill="url(#bed-screen)" />
    </>
  );
}

/** The scallops along the bottom of the covers. */
const HEM = `q-20 14-40 0${"q-22 14-44 0".repeat(13)}q-9 8-18 0`;

/** You in bed on your laptop, with the cat on the covers. */
export function Bed() {
  const { back, front, shirt } = tintFor(YOU);
  return (
    <svg className={styles.bed} viewBox="0 0 760 330" aria-hidden="true">
      <defs>
        <linearGradient id="bed-screen" x1="1" x2="0">
          <stop stopColor="#bfe6ff" stopOpacity=".42" />
          <stop offset="1" stopColor="#bfe6ff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <ellipse cx="380" cy="322" rx="376" ry="8" opacity=".3" />
      <path d="M0 26q0-16 16-16h12q16 0 16 16v294H0Z" fill="#a56a3e" />
      <path d="M0 26q0-16 16-16h6v310H0Z" fill="#c08350" />
      <path d="M22 214h716v62H22Z" fill="#8a5536" />
      <path d="M44 178h672v44H44Z" fill="#f3ead9" />
      {/* The pillow. */}
      <path d="M46 182q-8-60 0-98 6-26 34-24 34 4 38 40l4 82Z" fill="#fbf5ea" />
      <path
        d="M60 170q-6-46 4-84"
        fill="none"
        stroke="#d9cbb4"
        strokeWidth="3"
      />
      <path d="M92 214v-70q0-32 38-32h26q40 0 42 40l4 62Z" fill={shirt} />
      <path d="M132 100h26v18q-13 10-26 0Z" fill={back} />
      <circle
        cx="145"
        cy="66"
        r="45"
        fill={back}
        stroke={front}
        strokeWidth="3.4"
      />
      <text
        x="145"
        y="74.5"
        fill={front}
        fontSize="24"
        fontWeight="600"
        textAnchor="middle"
      >
        {YOU}
      </text>
      <Cat />
      {/* The covers, turned down at your end. */}
      <path
        d="M176 222v-52q10-24 60-26 70-4 130 0 44 4 78 10 74 8 142-2 24-4 42-28 16-14 40-10 30 6 48 58v50Z"
        fill="#3f8f8a"
      />
      <path d="M176 222v-52q10-24 60-26l-14 78Z" fill="#7cc4ba" />
      <path d="M86 222v-28q2-12 18-14 40-4 82-18l6 58Z" fill="#7cc4ba" />
      <path
        d="M340 143q-12 40-2 79M470 157q-8 34 0 65M604 148q-12 40-4 74"
        fill="none"
        stroke="#2c6f6d"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path d={`M86 222h630v26${HEM}Z`} fill="#347f7b" />
      <path
        d="M168 140q36 28 88 5"
        fill="none"
        stroke="#997122"
        strokeWidth="28"
        strokeLinecap="round"
      />
      <path
        d="M167 138q36 28 88 5"
        fill="none"
        stroke={shirt}
        strokeWidth="25"
        strokeLinecap="round"
      />
      <Laptop />
      <circle
        cx="258"
        cy="142"
        r="12"
        fill={back}
        stroke={front}
        strokeWidth="2"
      />
      <path d="M716 150h28q16 0 16 14v156h-44Z" fill="#a56a3e" />
      <path d="M744 150q16 0 16 14v156h-12V164q0-10-4-14Z" fill="#8a5536" />
    </svg>
  );
}
