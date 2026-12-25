import styles from "./copy-room.module.css";

/** The copier, 360 wide, with its bottom left corner at the origin. */
function Machine() {
  return (
    <>
      <ellipse cx="180" cy="2" rx="214" ry="12" opacity=".3" />
      <path d="M22-20h16V0H22ZM322-20h16V0h-16Z" fill="#1c2733" />
      <path d="M8-300h344v280q0 8-8 8H16q-8 0-8-8Z" fill="#dfe5ea" />
      <path d="M8-300h344v26H8Z" fill="#c3ccd5" />
      {[-150, -82].map((y) => (
        <g key={y} transform={`translate(28 ${y})`}>
          <rect width="304" height="58" rx="5" fill="#cbd4dc" />
          <rect x="20" y="11" width="58" height="26" rx="4" fill="#f7f9fa" />
          <path
            d="M120 16h64"
            stroke="#8a98a6"
            strokeWidth="8"
            strokeLinecap="round"
          />
        </g>
      ))}
      <rect x="24" y="-256" width="312" height="82" rx="6" fill="#26323f" />
      <path d="M36-186h288l22 14H22Z" fill="#a9b5c0" />
      <path className={styles.light} d="M-6-318h372l-10 18H4Z" fill="#c9f7e6" />
      <path d="M-10-364q0-14 14-14h352q14 0 14 14v44H-10Z" fill="#f2f5f7" />
      <path d="M-10-336h380v16H-10Z" fill="#d3dbe2" />
      <g transform="translate(262 -330)">
        <path d="M0-14H92l12 38H-8Z" fill="#33414f" />
        <rect x="8" y="-7" width="40" height="19" rx="3" fill="#7fe0c0" />
        <circle cx="66" cy="3" r="8" fill="#4fbf7a" />
        <circle cx="85" cy="3" r="5" fill="#7d8b99" />
      </g>
    </>
  );
}

/** Somebody's copy, with the origin in the middle of it. */
function Copy({ name }: { name: string }) {
  return (
    <>
      <path d="M-68-43H68V53H-68Z" opacity=".2" />
      <path d="M-68-48H68V48H-68Z" fill="#fbf7ee" />
      <path d="M-68-48H68v9H-68Z" fill="#f4cb63" />
      <text x="-55" y="-13" fill="#221c18" fontSize="20" fontWeight="700">
        {name}
      </text>
      <g fill="#4d443c" fontSize="15" fontWeight="500">
        <text x="-55" y="11">
          Sign the
        </text>
        <text x="-55" y="31">
          retreat waiver
        </text>
      </g>
    </>
  );
}

type Room = {
  viewBox: string;
  /** Where the copier stands. */
  machine: { x: number; y: number; scale: number };
  /** Everybody's copy as it comes out: the first is still in the tray. */
  copies: readonly {
    name: string;
    x: number;
    y: number;
    turn: number;
    scale?: number;
  }[];
};

const ROOMS = {
  wide: {
    viewBox: "0 150 840 450",
    machine: { x: 20, y: 588, scale: 1 },
    copies: [
      { name: "Andre", x: 262, y: 372, turn: -3, scale: 0.74 },
      { name: "Ava", x: 470, y: 498, turn: 5 },
      { name: "Ben", x: 646, y: 478, turn: -5 },
      { name: "Devin", x: 478, y: 364, turn: -4 },
      { name: "Elena", x: 640, y: 342, turn: 6 },
      { name: "Felix", x: 560, y: 226, turn: -3 },
    ],
  },
  snug: {
    viewBox: "0 150 520 410",
    machine: { x: 8, y: 548, scale: 0.94 },
    copies: [
      { name: "Andre", x: 238, y: 345, turn: -3, scale: 0.7 },
      { name: "Ava", x: 442, y: 480, turn: 4 },
      { name: "Ben", x: 438, y: 362, turn: -5 },
      { name: "Devin", x: 446, y: 244, turn: 4 },
    ],
  },
  phone: {
    viewBox: "0 118 390 282",
    machine: { x: 4, y: 392, scale: 0.68 },
    copies: [
      { name: "Andre", x: 170, y: 245, turn: -3, scale: 0.52 },
      { name: "Ava", x: 326, y: 322, turn: 4, scale: 0.86 },
      { name: "Ben", x: 326, y: 206, turn: -4, scale: 0.86 },
    ],
  },
} as const satisfies Record<string, Room>;

/** The copier sending out the same slip with a different name on each. */
export function Copier({
  size,
  className,
}: {
  size: keyof typeof ROOMS;
  className?: string;
}) {
  const { viewBox, machine, copies }: Room = ROOMS[size];
  return (
    <svg className={className} viewBox={viewBox} aria-hidden="true">
      <g
        transform={`translate(${machine.x} ${machine.y}) scale(${machine.scale})`}
      >
        <Machine />
      </g>
      {copies.map(({ name, x, y, turn, scale = 1 }, i) => (
        <g
          key={name}
          className={styles.copy}
          style={{ "--turn": i } as React.CSSProperties}
        >
          <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${scale})`}>
            <Copy name={name} />
          </g>
        </g>
      ))}
    </svg>
  );
}
