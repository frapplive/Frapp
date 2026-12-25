import words from "../building/words.module.css";
import buttons from "../site/button.module.css";
import { HeroButtons } from "../site/start-link";
import { WashField } from "../site/wash-field";
import styles from "./front-steps.module.css";
import { Porch } from "./porch";

/** Outside the house at dusk, with the chapter on the front steps. */
export function FrontSteps({ startUrl }: { startUrl: string }) {
  return (
    <section className={styles.outside} aria-labelledby="chat-title">
      <WashField tone="steps" />
      <div className={styles.words}>
        <h1 id="chat-title">
          A group chat your whole chapter can keep up with
        </h1>
        <p className={`${words.say} ${styles.say}`}>
          Channels for the plans, and DMs for everything else.
        </p>
        <div className={`${buttons.pair} ${styles.buttons}`}>
          <HeroButtons startUrl={startUrl} />
        </div>
      </div>
      <Porch />
    </section>
  );
}
