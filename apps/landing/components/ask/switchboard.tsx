import { Room } from "../building/room";
import words from "../building/words.module.css";
import buttons from "../site/button.module.css";
import { HeroButtons } from "../site/start-link";
import { WashField } from "../site/wash-field";
import { PlugItIn } from "./plug-it-in";
import styles from "./switchboard.module.css";

/** A telephone exchange, with a socket for each place in the app an answer can be. */
export function Switchboard({ startUrl }: { startUrl: string }) {
  return (
    <Room className={styles.exchange} labelledBy="ask-title">
      <WashField tone="steps" />
      <div className={styles.words}>
        <h1 id="ask-title">Ask your chapter anything</h1>
        <p className={words.say}>
          Frapp Intelligence answers from your files, minutes and calendar.
        </p>
        <div className={`${buttons.pair} ${styles.buttons}`}>
          <HeroButtons startUrl={startUrl} />
        </div>
      </div>
      <PlugItIn />
    </Room>
  );
}
