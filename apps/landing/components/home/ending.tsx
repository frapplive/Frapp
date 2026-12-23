import { PRICE_DETAIL, PRICE_HEADING } from "../../lib/site";
import { Lawn } from "../building/lawn";
import { LitOnceSeen } from "../building/room";
import words from "../building/words.module.css";
import { WashField } from "../site/wash-field";
import { CampusBuilding } from "./campus-building";
import styles from "./ending.module.css";

/** Outside again: the price, the building with its lights on, and a sign with your chapter's name. */
export function Ending({ startUrl }: { startUrl: string }) {
  return (
    <section
      className={`${words.words} ${styles.outside}`}
      aria-labelledby="price-title"
    >
      <WashField tone="dusk" />
      <div className={styles.price}>
        <h2 id="price-title">{PRICE_HEADING}</h2>
        <p>{PRICE_DETAIL}</p>
      </div>
      <LitOnceSeen className={styles.building}>
        <CampusBuilding />
      </LitOnceSeen>
      <Lawn startUrl={startUrl} />
    </section>
  );
}
