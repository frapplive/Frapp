import Image from "next/image";
import { ROUTES } from "../../lib/site";
import { Bench } from "../building/bench";
import { Laptop } from "../building/laptop";
import { PhonePicture } from "../building/phone-frame";
import words from "../building/words.module.css";
import buttons from "../site/button.module.css";
import { ShareButton } from "../site/share-button";
import { StartLink } from "../site/start-link";
import { WashField } from "../site/wash-field";
import styles from "./fair.module.css";
import listApp from "./pictures/list-app.webp";
import listWeb from "./pictures/list-web.webp";
import { Tents } from "./tents";

/** The campus fair at dusk: one tent for each chapter, and the council's list in front of them. */
export function Fair({ startUrl }: { startUrl: string }) {
  return (
    <section className={styles.fair} aria-labelledby="councils-title">
      <WashField tone="fair" />
      <div className={styles.words}>
        <div className={styles.text}>
          <h1 id="councils-title">Run recruitment from one list</h1>
          <p className={`${words.say} ${styles.say}`}>
            Students sign up once, and each chapter gets the ones who picked it.
          </p>
          <div
            className={`${buttons.pair} ${buttons.stacked} ${styles.buttons}`}
          >
            <StartLink starts="council" href={startUrl} surface="hero" />
            <ShareButton surface="hero" to="council" path={ROUTES.councils} />
          </div>
        </div>
      </div>
      <div className={styles.stage}>
        <Tents size="wide" className={`${styles.tents} ${styles.wide}`} />
        <Tents size="narrow" className={`${styles.tents} ${styles.narrow}`} />
        <Laptop className={styles.laptop}>
          <Image
            src={listWeb}
            alt="A council's sign-up list in Frapp, with Owen Nguyen's page open beside it"
            unoptimized
          />
        </Laptop>
        <Bench
          className={styles.students}
          people={[
            { who: "ON", shirt: "#c0603f" },
            { who: "MT", shirt: "#b84d80" },
          ]}
        />
        <PhonePicture
          className={styles.phone}
          time="3:52"
          picture={listApp}
          label="A council's sign-up list in the Frapp app"
        />
      </div>
    </section>
  );
}
