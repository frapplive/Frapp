import { PhonePicture } from "../building/phone-frame";
import { Room } from "../building/room";
import words from "../building/words.module.css";
import buttons from "../site/button.module.css";
import { HeroButtons } from "../site/start-link";
import { WashField } from "../site/wash-field";
import { BinderWall } from "./binders";
import styles from "./file-room.module.css";
import { Filing } from "./filing";
import documents from "./pictures/documents.webp";
import { BudgetPipe } from "./pipes";

/** The middle of the budget's row on that screen, in the phone's own points. */
const BUDGET_ROW = 364;

/** The chapter's file room, with the budget out of its drawer, and the same files on a phone. */
export function FileRoom({ startUrl }: { startUrl: string }) {
  return (
    <Room className={styles.fileRoom} labelledBy="documents-title">
      <WashField tone="steps" />
      <BudgetPipe className={styles.scene} row={BUDGET_ROW}>
        <div className={styles.words}>
          <h1 id="documents-title">Keep every chapter file in one place</h1>
          <p className={words.say}>Find any of them from your phone.</p>
          <div className={`${buttons.pair} ${styles.buttons}`}>
            <HeroButtons startUrl={startUrl} />
          </div>
        </div>
        <div className={styles.stage}>
          <BinderWall className={styles.wall} />
          <Filing size="wide" className={`${styles.filing} ${styles.wide}`} />
          <Filing
            size="middle"
            className={`${styles.filing} ${styles.middle}`}
          />
          <Filing
            size="narrow"
            className={`${styles.filing} ${styles.narrow}`}
          />
          <PhonePicture
            className={styles.phone}
            time="9:41"
            picture={documents}
            preload
            label="Documents on a phone: Bylaws and Budget, fall 2026 pinned at the top, the formal bus contract starred, then what changed lately."
            data-pipe="documents"
          />
        </div>
      </BudgetPipe>
    </Room>
  );
}
