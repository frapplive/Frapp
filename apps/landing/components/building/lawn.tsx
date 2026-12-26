import { SiteFooter } from "../site/site-footer";
import { WashField } from "../site/wash-field";
import styles from "./lawn.module.css";

/** What a page ends on, with the footer in it. `ground` is its colour, where nothing around it says so. */
export function Ending({ ground }: { ground?: string }) {
  return (
    <div
      className={styles.end}
      style={
        ground ? ({ "--ground": ground } as React.CSSProperties) : undefined
      }
    >
      <WashField fade="in" />
      <div className={styles.footer}>
        <SiteFooter />
      </div>
    </div>
  );
}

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
      <Ending />
    </>
  );
}
