import { useId } from "react";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import words from "../building/words.module.css";
import styles from "./draft-room.module.css";
import { DraftScreens } from "./draft-screens";

function Lamp() {
  const beam = useId();
  return (
    <svg className={styles.lamp} viewBox="0 0 220 300" aria-hidden="true">
      <defs>
        <linearGradient id={beam} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffd98a" stopOpacity=".6" />
          <stop offset="1" stopColor="#ffd98a" stopOpacity=".05" />
        </linearGradient>
      </defs>
      <path d="M112 96 28 296h186L176 74Z" fill={`url(#${beam})`} />
      <path
        d="M52 292V178l52-86"
        fill="none"
        stroke="#c9b27a"
        strokeWidth="8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="52" cy="178" r="8" fill="#e4cf98" />
      <path d="M96 104l32-64q28-6 48 26Z" fill="#c0603f" />
      <path d="M96 104l80-38-3-5-80 36Z" fill="#fff0c4" />
      <path d="M14 292q4-14 38-14t38 14Z" fill="#c9b27a" />
    </svg>
  );
}

function Books() {
  return (
    <svg className={styles.books} viewBox="0 0 200 74" aria-hidden="true">
      <path d="M8 50h150v24H8Z" fill="#6a56c0" />
      <path d="M14 56h138v12H14Z" fill="#8f7fe0" opacity=".5" />
      <path d="M20 28h128v22H20Z" fill="#c0603f" />
      <path d="M28 8h108v20H28Z" fill="#2f8ba0" />
      <path d="M28 13h108v3H28ZM20 33h128v3H20Z" fill="#fff" opacity=".25" />
    </svg>
  );
}

/** Somebody's desk later that night, with the draft up on their screen. */
export function DraftRoom() {
  return (
    <Room className={styles.study} labelledBy="draft-title">
      <div className={`${rooms.inside} ${styles.columns}`}>
        <div className={styles.words}>
          <h2 id="draft-title">You check the draft, then post it</h2>
          <p className={words.say}>The audio is deleted after you post.</p>
          <div className={styles.onDesk}>
            <Lamp />
            <Books />
          </div>
        </div>
        <DraftScreens />
      </div>
      <div className={styles.desk} aria-hidden="true" />
    </Room>
  );
}
