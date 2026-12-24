import { ROUTES } from "../../lib/site";
import { Lawn } from "../building/lawn";
import words from "../building/words.module.css";
import { WashField } from "../site/wash-field";
import styles from "./night.module.css";

/** The windows across the lawn, floor by floor: a warm one, a teal one, or nobody in (a space). */
const WINDOWS = ["wwwwww  twwwwww ", "   wwtt  wwtwwww", "  ww w  wwwwww w"];
const LIGHT: Record<string, string> = { w: "#ffd58a", t: "#7fd0d2" };

/** The same building, from across the lawn at night. */
function FarBuilding() {
  return (
    <svg className={styles.building} viewBox="0 0 640 150" aria-hidden="true">
      <rect x="470" width="60" height="12" fill="#2b2340" />
      <rect x="10" y="12" width="620" height="138" fill="#372d50" />
      <rect x="4" y="10" width="632" height="8" rx="2" fill="#6d6090" />
      {WINDOWS.flatMap((floor, row) =>
        [...floor].map((light, i) => (
          <g
            key={`${row}-${i}`}
            transform={`translate(${(26 + i * 37.2).toFixed(1)} ${26 + row * 38})`}
          >
            <rect width="20" height="24" fill={LIGHT[light] ?? "#1b1730"} />
            <rect x="-1.5" y="24" width="23" height="3" fill="#6d6090" />
          </g>
        )),
      )}
    </svg>
  );
}

/** Outside at night: the sign on the lawn, lit, with your chapter's name. */
export function Night({ startUrl }: { startUrl: string }) {
  return (
    <section
      className={`${words.words} ${styles.outside}`}
      aria-labelledby="start-title"
    >
      <WashField tone="night" />
      <div className={styles.start}>
        <h2 id="start-title">Set up your chapter</h2>
        <p>
          You can do it tonight by yourself, and invite your exec board when you
          like how it&nbsp;looks.
        </p>
      </div>
      <FarBuilding />
      <Lawn startUrl={startUrl} sharePath={ROUTES.pricing} />
    </section>
  );
}
