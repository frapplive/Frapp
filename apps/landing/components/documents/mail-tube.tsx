"use client";

import { NARROW, useMeasured } from "../building/measured";
import { placeIn } from "../building/piped";
import type { Point } from "../building/pipes";
import { Capsule } from "./capsule";
import styles from "./mail-tube.module.css";

type Tube = {
  path: string;
  /** The brass rings around it, and whether it runs across there. */
  rings: readonly { at: Point; across: boolean }[];
};

const NO_TUBE: Tube = { path: "", rings: [] };
/** How far its ends go in behind the cards, and how far along from them its rings are. */
const BEHIND = 6;
const RING = 26;
const CORNER = 46;

/** Up out of the meeting, across and down into the folder. On a phone the folder is right under the meeting. */
function measure(scene: HTMLElement): Tube | null {
  const meeting = placeIn(scene, "meeting");
  const folder = placeIn(scene, "folder");
  if (!meeting || !folder) return null;
  const end = folder.top + BEHIND;
  if (window.matchMedia(NARROW).matches) {
    const x = meeting.left + meeting.width * 0.76;
    const start = meeting.bottom - BEHIND;
    return {
      path: `M${x} ${start}V${end}`,
      rings: [start + RING, (start + end) / 2, end - RING].map((y) => ({
        at: [x, y],
        across: false,
      })),
    };
  }
  const start = meeting.top + BEHIND;
  const x = meeting.left + meeting.width * 0.66;
  const toX = folder.left + folder.width * 0.34;
  const y = meeting.top - Math.min(92, window.innerWidth * 0.055);
  return {
    path: `M${x} ${start}V${y + CORNER}Q${x} ${y} ${x + CORNER} ${y}H${toX - CORNER}Q${toX} ${y} ${toX} ${y + CORNER}V${end}`,
    rings: [
      { at: [x, start - RING], across: false },
      { at: [(x + toX) / 2, y], across: true },
      { at: [toX, end - RING], across: false },
    ],
  };
}

/** The glass, from its shadow up to the light on it. */
const GLASS = [
  {
    stroke: "#4a1a30",
    opacity: 0.5,
    strokeWidth: 50,
    transform: "translate(5 9)",
  },
  { stroke: "#d9b3c6", strokeWidth: 48 },
  { stroke: "#592440", strokeWidth: 42 },
  {
    stroke: "#fff",
    opacity: 0.2,
    strokeWidth: 5,
    transform: "translate(-10 -10)",
  },
];

/** The pneumatic tube between the meeting and the folder in `scene`, and the capsule that goes through it when something is `sent`. */
export function MailTube({
  scene,
  sent,
}: {
  scene: React.RefObject<HTMLElement | null>;
  sent: boolean;
}) {
  const { path, rings } = useMeasured(scene, measure, NO_TUBE);
  return (
    <>
      <svg className={styles.tube} aria-hidden="true">
        {GLASS.map((layer) => (
          <path key={layer.stroke} d={path} fill="none" {...layer} />
        ))}
        {rings.map(({ at: [x, y], across }) => (
          <g
            key={`${x}-${y}`}
            transform={`translate(${x} ${y}) rotate(${across ? -90 : 0})`}
          >
            <rect x="-29" y="-7" width="58" height="14" rx="3" fill="#e0b257" />
            <rect x="-29" y="-7" width="58" height="4" rx="2" fill="#ffe3a0" />
          </g>
        ))}
      </svg>
      <svg
        className={styles.capsule}
        viewBox="-29 -13 58 26"
        style={{ offsetPath: `path("${path}")` }}
        data-sent={sent || undefined}
        aria-hidden="true"
      >
        <Capsule />
      </svg>
    </>
  );
}
