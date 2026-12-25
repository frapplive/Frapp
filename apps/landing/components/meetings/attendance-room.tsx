"use client";

import { CHAPTER } from "../building/chapter";
import { tintFor } from "../building/people";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { SHIRTS } from "../building/shirts";
import { SteppedPhone, useSteps } from "../building/stepped-screen";
import words from "../building/words.module.css";
import { useSeen } from "../building/motion";
import styles from "./attendance-room.module.css";
import marked from "./pictures/attendance-marked.webp";
import notMarked from "./pictures/attendance-not-marked.webp";

const PICTURES = [notMarked, marked];

/** Somebody's jacket on its hook, with their initials on the back. */
function Jacket({ who }: { who: string }) {
  const colour = SHIRTS[who] ?? tintFor(who).shirt;
  const shade = `color-mix(in srgb, ${colour}, #000 28%)`;
  return (
    <>
      <svg viewBox="0 0 60 92">
        <path
          d="M30 4v9"
          stroke="#e9dfcf"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M21 14q9 7 18 0l8 5q7 5 8 14l3 38q0 5-4 5h-5l-3-30v41q0 3-3 3H17q-3 0-3-3V46l-3 30H6q-4 0-4-5l3-38q1-9 8-14Z"
          fill={colour}
        />
        <path
          d="M14 46l1.6-16M46 46l-1.6-16M30 18v72"
          stroke={shade}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M21 14q9 7 18 0l3 2.6q-12 10-24 0Z"
          fill={`color-mix(in srgb, ${colour}, #fff 20%)`}
        />
        <path d="M14 84h32v3q0 3-3 3H17q-3 0-3-3Z" fill={shade} opacity=".6" />
      </svg>
      <b>{who}</b>
    </>
  );
}

/** A coat hook for everybody in the chapter. One press marks them all here, and their jackets go up. */
export function AttendanceRoom() {
  const [button, seen] = useSeen<HTMLButtonElement>();
  const steps = useSteps(PICTURES.length, {
    seen,
    plays: [2_600],
    cta: "mark-attendance",
  });
  const here = steps.step > 0;
  return (
    <Room className={styles.cloakroom} labelledBy="attendance-title">
      <div className={`${rooms.inside} ${styles.columns}`}>
        <div className={styles.wall}>
          <h2 id="attendance-title">Take attendance in a few taps</h2>
          <p className={words.say}>Members can ask to be excused.</p>
          <ul
            className={styles.hooks}
            data-here={here || undefined}
            aria-hidden="true"
          >
            {CHAPTER.map(({ name, who, excused }, i) => (
              <li key={who} style={{ "--turn": i } as React.CSSProperties}>
                <span>{name}</span>
                {excused ? <em>Excused</em> : <Jacket who={who} />}
              </li>
            ))}
          </ul>
          <div className={styles.bench} aria-hidden="true" />
        </div>
        <SteppedPhone
          {...steps}
          className={styles.phone}
          label={`The attendance list in Frapp, with 24 people ${here ? "marked here" : "not marked"} and 2 excused`}
          pictures={PICTURES}
          press={here ? undefined : "Mark all 24 here"}
          spot={here ? [350, 290, 36, 36] : [279, 290, 117, 36]}
          button={button}
        />
      </div>
    </Room>
  );
}
