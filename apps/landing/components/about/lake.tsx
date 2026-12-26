import { Room } from "../building/room";
import words from "../building/words.module.css";
import { Jump } from "./jump";
import styles from "./lake.module.css";
import { Lakeside } from "./lakeside";

/** Somebody has to go in first. */
export function Lake() {
  return (
    <Room className={styles.lake} labelledBy="goes-first">
      <div className={styles.words}>
        <h2 id="goes-first">Our chapter goes first</h2>
        <p className={words.say}>We use every update before you do.</p>
      </div>
      <Jump>
        <Lakeside size="wide" />
        <Lakeside size="narrow" />
      </Jump>
    </Room>
  );
}
