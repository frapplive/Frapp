import { PRICE_DETAIL, PRICE_HEADING } from "../../lib/site";
import { ShareButton } from "../site/share-button";
import { SiteFooter } from "../site/site-footer";
import { WashField } from "../site/wash-field";
import { CampusBuilding } from "./campus-building";
import { ChapterSign } from "./chapter-sign";
import styles from "./ending.module.css";
import home from "./home.module.css";
import { LitOnceSeen } from "./rooms";

/** Outside again: the price, the building with its lights on, and a sign with your chapter's name. */
export function Ending({ startUrl }: { startUrl: string }) {
  return (
    <section
      id="pricing"
      className={`${home.home} ${styles.outside}`}
      aria-labelledby="pricing-title"
    >
      <WashField tone="dusk" />
      <div className={styles.price}>
        <h2 id="pricing-title">{PRICE_HEADING}</h2>
        <p>{PRICE_DETAIL}</p>
      </div>
      <LitOnceSeen className={styles.building}>
        <CampusBuilding />
      </LitOnceSeen>
      <div className={styles.lawn}>
        <ChapterSign startUrl={startUrl} />
        <div className={styles.share}>
          <ShareButton surface="cta-band" />
        </div>
      </div>
      <div className={styles.end}>
        <WashField fade="in" />
        <div className={styles.footer}>
          <SiteFooter />
        </div>
      </div>
    </section>
  );
}
