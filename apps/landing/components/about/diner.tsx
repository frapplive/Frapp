import { Room } from "../building/room";
import buttons from "../site/button.module.css";
import { OutlinedPageLink } from "../site/start-link";
import { ROUTES } from "../../lib/site";
import { Booth, HoldingThePaper, Table } from "./booth";
import styles from "./diner.module.css";
import { Newspaper } from "./newspaper";

/** Breakfast at a diner, and what's new in the paper. */
export function Diner() {
  return (
    <Room className={styles.diner} labelledBy="whats-new">
      <div className={styles.tiles} aria-hidden="true" />
      <div className={styles.columns}>
        <div className={styles.words}>
          <h2 id="whats-new">We write down what&apos;s new</h2>
          <div className={`${buttons.pair} ${styles.button}`}>
            <OutlinedPageLink href={ROUTES.changelog} surface="page">
              Read the rest
            </OutlinedPageLink>
          </div>
        </div>
        <div className={styles.booth}>
          <Booth />
          <Newspaper />
          <HoldingThePaper size="wide" />
          <HoldingThePaper size="narrow" />
          <Table />
        </div>
      </div>
    </Room>
  );
}
