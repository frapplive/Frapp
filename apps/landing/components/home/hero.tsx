import Image from "next/image";
import { FREE_UNTIL, MONTHLY_PRICE, ROUTES } from "../../lib/site";
import { FOUNDING_CHAPTER_COUNT } from "@repo/validation";
import { OutlinedLink, StartLink } from "../site/start-link";
import { WashField } from "../site/wash-field";
import { CampusBuilding } from "./campus-building";
import styles from "./hero.module.css";
import { PhoneChat } from "./phone-chat";
import calendar from "./pictures/calendar-laptop.webp";
import { LitOnceSeen } from "../building/room";

/** Outside at dusk: what Frapp is, the phone chat, and the building the rest of the page walks through. */
export function Hero({ startUrl }: { startUrl: string }) {
  return (
    <section className={styles.sky} aria-labelledby="home-title">
      <WashField tone="dusk" />
      <div className={styles.words}>
        <div className={styles.text}>
          <h1 id="home-title">
            Frapp is a group chat that remembers what your chapter decided
          </h1>
          <p className={styles.say}>
            It can record your meetings too, and your calendar, tasks and files
            are in the same place, so you can ask it when formal is and get an
            answer.
          </p>
          <div className={styles.buttons}>
            <StartLink href={startUrl} surface="hero" />
            <OutlinedLink
              href={ROUTES.pricing}
              cta="see-pricing"
              surface="hero"
            >
              See pricing
            </OutlinedLink>
          </div>
          <p className={styles.terms}>
            It&apos;s free until{" "}
            <span className={styles.date}>{FREE_UNTIL}</span> for the first{" "}
            {FOUNDING_CHAPTER_COUNT} chapters, then {MONTHLY_PRICE}. Frapp is on
            iPhone, Mac, Windows and any browser, with Android on the way.
          </p>
        </div>
      </div>
      <div className={styles.stage}>
        <div className={styles.laptop}>
          <div className={styles.lid}>
            <Image
              src={calendar}
              alt="January in the Frapp calendar on a laptop, with meetings, study hours, intramural basketball and one task due on Friday the 22nd"
              unoptimized
              preload
            />
          </div>
          <div className={styles.base} />
        </div>
        <PhoneChat className={styles.phone} />
        <LitOnceSeen className={styles.building}>
          <CampusBuilding />
        </LitOnceSeen>
      </div>
      <div className={styles.lawn} aria-hidden="true" />
    </section>
  );
}
