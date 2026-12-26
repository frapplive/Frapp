import Image from "next/image";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { CHAPTERS, type Chapter } from "./chapters";
import { Face } from "../building/face";
import styles from "./list-room.module.css";
import listRows from "./pictures/list-rows.webp";
import listWall from "./pictures/list-wall.webp";

/** How many faces fit across a place on the shelf, and how many chapters a phone shows (the styles hide the rest). */
const ACROSS = 6;
const ON_A_PHONE = 8;

/** A chapter's place on the shelf: everybody who joined it, from the bottom up. */
function Joined({ joined }: Pick<Chapter, "joined">) {
  return (
    <svg viewBox="0 0 160 110" aria-hidden="true">
      {joined.map((who, i) => {
        const row = Math.floor(i / ACROSS);
        const inRow = Math.min(ACROSS, joined.length - row * ACROSS);
        const x = 80 - (inRow - 1) * 12.2 + (i % ACROSS) * 24.4;
        return (
          <Face
            key={who}
            who={who}
            x={+x.toFixed(1)}
            y={94 - row * 32}
            r={13.4}
          />
        );
      })}
    </svg>
  );
}

/** The council's list up on the wall, over a shelf with a place for each chapter. */
export function ListRoom() {
  return (
    <Room className={styles.list} labelledBy="list-title">
      <div className={rooms.inside}>
        <h2 id="list-title">You see everyone who signed up</h2>
        <div className={styles.screen}>
          <Image
            className={styles.wide}
            src={listWall}
            alt="The council's list in Frapp: each student's name and class year, the form they came in on, the chapters they picked and the day they signed up"
            unoptimized
          />
          <Image
            className={styles.narrow}
            src={listRows}
            alt="The council's list in the Frapp app: five students, the form each one came in on, and the chapters they picked or joined"
            unoptimized
          />
        </div>
        <ul className={styles.shelf}>
          {CHAPTERS.map(({ name, joined }) => (
            <li key={name}>
              <Joined joined={joined} />
              <p>
                <b>{name}</b>
                <span>{joined.length} joined</span>
              </p>
            </li>
          ))}
        </ul>
        <p className={styles.more}>{CHAPTERS.length - ON_A_PHONE} more</p>
      </div>
    </Room>
  );
}
