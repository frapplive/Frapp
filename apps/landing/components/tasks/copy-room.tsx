import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { ScreenPicture } from "../building/screen-picture";
import { Copier } from "./copier";
import styles from "./copy-room.module.css";
import waiverLaptop from "./pictures/waiver-laptop.webp";
import waiverPhone from "./pictures/waiver-phone.webp";

/** The copy room, with one task coming out of the copier for everybody in the chapter, and how many have done it. */
export function CopyRoom() {
  return (
    <Room className={styles.room} labelledBy="everyone-title">
      <div className={`${rooms.inside} ${styles.columns}`}>
        <div className={styles.copying}>
          <h2 id="everyone-title">Give everyone the same task</h2>
          <Copier size="wide" className={`${styles.copier} ${styles.wide}`} />
          <Copier size="snug" className={`${styles.copier} ${styles.snug}`} />
          <Copier size="phone" className={`${styles.copier} ${styles.phone}`} />
        </div>
        <div className={styles.task}>
          <ScreenPicture
            wide={waiverLaptop}
            narrow={waiverPhone}
            alt="Sign the retreat waiver, due November 22, in Frapp: 26 people, 22 done. Devin Okafor, Peter Lowry, Will Carrow and you still have it to do."
          />
        </div>
      </div>
    </Room>
  );
}
