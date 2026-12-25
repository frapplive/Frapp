import { SiteFooter } from "../site/site-footer";
import { WashField } from "../site/wash-field";
import styles from "./lawn.module.css";

/**
 * The lawn in front of the building, which a page ends on: a sign, the buttons
 * under it (`children`), and the footer. The building stands right above it.
 */
export function Lawn({
  sign,
  children,
}: {
  sign: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <div className={styles.lawn}>
        {sign}
        <div className={styles.buttons}>{children}</div>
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
