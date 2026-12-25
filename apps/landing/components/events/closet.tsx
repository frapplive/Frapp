import { Room } from "../building/room";
import { ScreenPicture } from "../building/screen-picture";
import words from "../building/words.module.css";
import styles from "./closet.module.css";
import { ClosetPipe } from "./event-pipes";
import lastYearNarrow from "./pictures/last-year-narrow.webp";
import lastYearWide from "./pictures/last-year-wide.webp";
import { Shelves } from "./shelves";

/** The storage closet: a box for everything you ran last year, and the calendar asking about two of them. */
export function Closet() {
  return (
    <Room className={styles.closet} labelledBy="last-year-title">
      <ClosetPipe className={styles.columns}>
        <div className={styles.words}>
          <h2 id="last-year-title">Bring back last year&apos;s events</h2>
          <p className={words.say}>
            Officers see what you did this time last year.
          </p>
          <div className={styles.calendar}>
            <ScreenPicture
              wide={lastYearWide}
              narrow={lastYearNarrow}
              alt="This time last year: Toy drive and Alumni flag football."
              data-pipe="last-year"
            />
          </div>
        </div>
        <div
          className={styles.shelves}
          role="img"
          aria-label="A storage closet full of labelled boxes, and you holding the one marked Toy drive, November 2025"
        >
          <Shelves size="wide" className={styles.wide} />
          <Shelves size="narrow" className={styles.narrow} />
        </div>
      </ClosetPipe>
    </Room>
  );
}
