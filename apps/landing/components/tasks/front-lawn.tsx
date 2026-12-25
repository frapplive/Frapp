import { PhonePicture } from "../building/phone-frame";
import { Room } from "../building/room";
import words from "../building/words.module.css";
import buttons from "../site/button.module.css";
import { HeroButtons } from "../site/start-link";
import { WashField } from "../site/wash-field";
import { Crew } from "./crew";
import styles from "./front-lawn.module.css";
import { FrontYard } from "./front-yard";
import chapterTasks from "./pictures/chapter-tasks.webp";
import { RakedPipe } from "./pipes";

/** The front lawn at dusk with somebody on every job, and the same jobs on your phone. */
export function FrontLawn({ startUrl }: { startUrl: string }) {
  return (
    <Room className={styles.lawn} labelledBy="tasks-title">
      <WashField tone="steps" />
      <div className={styles.words}>
        <h1 id="tasks-title">Give out tasks and see who&apos;s done</h1>
        <p className={words.say}>Nudge anyone who&apos;s late.</p>
        <div className={`${buttons.pair} ${styles.buttons}`}>
          <HeroButtons startUrl={startUrl} />
        </div>
      </div>
      <RakedPipe className={styles.scene}>
        <FrontYard className={styles.yard} />
        <Crew size="five" className={`${styles.crew} ${styles.five}`} />
        <Crew size="three" className={`${styles.crew} ${styles.three}`} />
        <Crew size="two" className={`${styles.crew} ${styles.two}`} />
        <div className={styles.phone}>
          <PhonePicture
            time="9:41"
            picture={chapterTasks}
            preload
            label="The whole chapter's tasks in Frapp: two waiting on you, two overdue with a Nudge all button, then what is due today."
          />
          <span className={styles.firstTask} data-pipe="first-task" />
        </div>
      </RakedPipe>
    </Room>
  );
}
