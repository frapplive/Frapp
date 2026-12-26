import { landingAuthUrls } from "../../lib/auth-urls";
import { PRICE_DETAIL, PRICE_HEADING } from "../../lib/site";
import styles from "./closing-band.module.css";
import { NamedRoom } from "./named-room";
import { ShareButton } from "./share-button";
import { SiteFooter } from "./site-footer";
import { WashField } from "./wash-field";

/**
 * The price, a room with your chapter's name on it, the share button, and the
 * footer. A page that says the price itself has its own ending instead, so
 * it is said once.
 */
export function ClosingBand() {
  return (
    <section className={styles.closing} aria-labelledby="closing-title">
      <WashField fade="in" />
      <div className={styles.inside}>
        <div className={styles.price}>
          <h2 id="closing-title">{PRICE_HEADING}</h2>
          <p>{PRICE_DETAIL}</p>
        </div>
        <NamedRoom startUrl={landingAuthUrls().startUrl} />
        <div className={styles.share}>
          <ShareButton surface="cta-band" />
        </div>
        <div className={styles.footer}>
          <SiteFooter />
        </div>
      </div>
    </section>
  );
}

/** The footer alone, for pages that end without the closing band. */
export function FooterOnly() {
  return (
    <div className={styles.footerOnly}>
      <SiteFooter />
    </div>
  );
}
