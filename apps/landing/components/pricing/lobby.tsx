import { PRICE_HEADING, ROUTES } from "../../lib/site";
import { Bench } from "../building/bench";
import { YOU } from "../building/people";
import words from "../building/words.module.css";
import buttons from "../site/button.module.css";
import { ShareButton } from "../site/share-button";
import { StartLink } from "../site/start-link";
import { WashField } from "../site/wash-field";
import styles from "./lobby.module.css";

const INCLUDED = [
  "Chat",
  "Events",
  "Tasks",
  "Documents",
  "Recording meetings",
  "Frapp Intelligence",
];
const WORKS_ON = ["iPhone", "Mac", "Windows", "Any browser"];

/** The lobby: the price, and what it includes in letters on a felt board. */
export function Lobby({ startUrl }: { startUrl: string }) {
  return (
    <section className={styles.lobby} aria-labelledby="pricing-title">
      <WashField />
      <div className={styles.inside}>
        <div>
          <h1 id="pricing-title">{PRICE_HEADING}</h1>
          <p className={words.say}>
            Frapp is your chapter&apos;s group chat, and its AI, Frapp
            Intelligence, writes up your meetings and answers questions from
            your minutes, files and calendar.
          </p>
          <div
            className={`${buttons.pair} ${buttons.stacked} ${styles.buttons}`}
          >
            <StartLink href={startUrl} surface="hero" />
            <ShareButton surface="hero" to="treasurer" path={ROUTES.pricing} />
          </div>
          <p className={styles.terms}>You don&apos;t need a card to start.</p>
        </div>
        <div className={styles.board}>
          <div className={styles.felt}>
            <div>
              <h2>What&apos;s included</h2>
              <ul>
                {INCLUDED.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            <div>
              <h2>Works on</h2>
              <ul>
                {WORKS_ON.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
            <p>Android is on the way</p>
          </div>
        </div>
      </div>
      <div className={styles.floor} aria-hidden="true">
        <Bench
          className={styles.bench}
          people={[{ who: "GM" }, { who: YOU }]}
        />
      </div>
    </section>
  );
}
