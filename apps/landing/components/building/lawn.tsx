import { ShareButton } from "../site/share-button";
import { SiteFooter } from "../site/site-footer";
import { WashField } from "../site/wash-field";
import { ChapterSign } from "./chapter-sign";
import styles from "./lawn.module.css";

/**
 * The lawn in front of the building, which a page ends on: a sign with your
 * chapter's name, sharing, and the footer. The building stands right above it.
 */
export function Lawn({
  startUrl,
  sharePath,
}: {
  startUrl: string;
  /** The page to share, when it isn't the site. */
  sharePath?: string;
}) {
  return (
    <>
      <div className={styles.lawn}>
        <ChapterSign startUrl={startUrl} />
        <div className={styles.share}>
          <ShareButton surface="cta-band" path={sharePath} />
        </div>
      </div>
      <div className={styles.end}>
        <WashField fade="in" />
        <div className={styles.footer}>
          <SiteFooter />
        </div>
      </div>
    </>
  );
}
