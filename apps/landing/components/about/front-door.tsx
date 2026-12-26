import styles from "./porch.module.css";

const RED = "#b5443a";
const DARK_RED = "#8f3029";
/** Two people inside, through the glass. The second one is a little further down. */
const INSIDE = [
  { x: -37, y: -214 },
  { x: 37, y: -206 },
];

/** The front door, 404 tall, with its frame and a letter in the slot. The origin is on the floor in the middle of it. */
export function FrontDoor({ id }: { id: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}-glass`} x2="0" y2="1">
          <stop stopColor="#ffe6ae" />
          <stop offset="1" stopColor="#f2b25c" />
        </linearGradient>
        <clipPath id={`${id}-pane`}>
          <rect x="-72" y="-374" width="144" height="160" />
        </clipPath>
      </defs>
      <path d="M-124 0V-430H124V0Z" fill="#e8dcc6" />
      <path d="M-138-430H138v-15H-138Z" fill="#f6eedd" />
      <path d="M-98-404H98V0H-98Z" fill={RED} />
      <path d="M-98-404H98v6H-98Z" opacity=".25" />
      <rect x="-78" y="-380" width="156" height="172" rx="4" fill={DARK_RED} />
      <path d="M-72-374H72v160H-72Z" fill={`url(#${id}-glass)`} />
      <g clipPath={`url(#${id}-pane)`} fill="#c98a45">
        {INSIDE.map(({ x, y }) => (
          <g key={x} transform={`translate(${x} ${y})`}>
            <circle cy="-58" r="17" />
            <path d="M-6-44H6v14H-6ZM-27 14V-12q0-18 20-20H7q20 2 20 20V14Z" />
          </g>
        ))}
      </g>
      <path d="M0-374v160M-72-294H72" stroke={DARK_RED} strokeWidth="7" />
      <g fill="#a33b32" stroke={DARK_RED} strokeWidth="4">
        <rect x="-72" y="-122" width="66" height="92" rx="3" />
        <rect x="6" y="-122" width="66" height="92" rx="3" />
      </g>
      <circle cx="78" cy="-172" r="9" fill="#f0c04f" />
      <circle cx="75" cy="-175" r="3" fill="#fff3c4" />
      <rect x="-48" y="-179" width="96" height="22" rx="4" fill="#d6ab55" />
      <rect x="-40" y="-172" width="80" height="8" rx="3" fill="#3a1512" />
      <g className={styles.letter}>
        <path d="M-34-169h68l5 40h-78Z" fill="#fbf4e4" />
        <path
          d="M-34-169L0-146L34-169"
          fill="none"
          stroke="#d9cbb0"
          strokeWidth="2.4"
        />
      </g>
    </>
  );
}

/** A lantern on the wall. The origin is in the middle of its light. */
export function Lantern({ glow }: { glow: string }) {
  return (
    <>
      <circle cy="10" r="150" fill={glow} />
      <rect x="-12" y="-78" width="24" height="42" rx="5" fill="#3b3850" />
      <path d="M-20-31H20L15 36H-15Z" fill="#ffe7af" />
      <path
        d="M-5-66H5v30H-5ZM-25-29L-16-42H16L25-29ZM-17 36H17v7H-17Z"
        fill="#14121b"
      />
      <path
        d="M-20-28L-15 36H15L20-28M0-28V36"
        fill="none"
        stroke="#14121b"
        strokeWidth="4"
      />
    </>
  );
}

/** The mat in front of the door, with the door's origin. */
export function WelcomeMat() {
  return (
    <>
      <path d="M-176 31H176L212 125H-212Z" opacity=".35" />
      <path d="M-172 26H172L206 118H-206Z" fill="#c79a5c" />
      <path
        d="M-159 35H159L189 107H-189Z"
        fill="none"
        stroke="#5d3a1c"
        strokeWidth="3.4"
      />
      <text
        className={styles.welcome}
        transform="translate(0 88.6) scale(1 .74)"
      >
        Welcome
      </text>
    </>
  );
}
