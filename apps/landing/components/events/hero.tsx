import { PhonePicture } from "../building/phone-frame";
import words from "../building/words.module.css";
import buttons from "../site/button.module.css";
import { HeroButtons } from "../site/start-link";
import { WashField } from "../site/wash-field";
import styles from "./hero.module.css";
import { November } from "./november";
import calendar from "./pictures/calendar.webp";

function Tree({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 150 210" aria-hidden="true">
      <path d="M69 210V110h12v100Z" fill="#2a1f2c" />
      <circle cx="75" cy="66" r="50" fill="#8a4a2c" />
      <circle cx="42" cy="92" r="34" fill="#74391f" />
      <circle cx="110" cy="90" r="36" fill="#a35e35" />
      <circle cx="62" cy="48" r="20" fill="#b9713f" opacity=".6" />
    </svg>
  );
}

/** Outside at dusk in November: a building with a window for each day, and the same days on a phone. */
export function Hero({ startUrl }: { startUrl: string }) {
  return (
    <section className={styles.outside} aria-labelledby="events-title">
      <WashField tone="steps" />
      <div className={styles.words}>
        <div className={styles.text}>
          <h1 id="events-title">Every event in one calendar</h1>
          <p className={words.say}>Tasks and birthdays are on it too.</p>
          <div
            className={`${buttons.pair} ${buttons.stacked} ${styles.buttons}`}
          >
            <HeroButtons startUrl={startUrl} />
          </div>
        </div>
      </div>
      <div className={styles.stage}>
        <Tree className={`${styles.tree} ${styles.left}`} />
        <November className={styles.building} />
        <Tree className={`${styles.tree} ${styles.right}`} />
        <PhonePicture
          className={styles.phone}
          time="9:41"
          picture={calendar}
          preload
          label="The calendar in Frapp on Friday, November 20: a birthday and a task today, then the week's events"
        />
      </div>
    </section>
  );
}
