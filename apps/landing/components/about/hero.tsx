import words from "../building/words.module.css";
import buttons from "../site/button.module.css";
import { StartLink } from "../site/start-link";
import styles from "./hero.module.css";
import { RiverTown } from "./river-town";

/** Where Frapp started: a wall over the river in Troy, with some of the chapter on it. */
export function Hero({ startUrl }: { startUrl: string }) {
  return (
    <section className={styles.sunset} aria-labelledby="about-title">
      <div className={styles.words}>
        <h1 id="about-title">We run a chapter too</h1>
        <p className={words.say}>
          Frapp started in ours, at Rensselaer Polytechnic Institute in Troy,
          New York.
        </p>
        <div className={`${buttons.pair} ${styles.button}`}>
          <StartLink href={startUrl} surface="hero" />
        </div>
      </div>
      <RiverTown size="wide" />
      <RiverTown size="narrow" />
    </section>
  );
}
