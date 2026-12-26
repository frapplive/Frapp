import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { PageLink } from "../site/recorded-link";
import styles from "./moving-boxes.module.css";
import { ONLY_FRAPP } from "./pages";
import { ThingPicture } from "./things/sheet";

/** How far the clipboard and the magnifying glass lean in their boxes. */
const LEANING: Partial<Record<string, number>> = {
  clipboard: -6,
  magnifier: 7,
};

/** What only Frapp has, packed: a box for each, with the thing itself sticking out. */
export function MovingBoxes({ name }: { name: string }) {
  return (
    <Room className={styles.room} labelledBy="boxes-title">
      <div className={rooms.inside}>
        <h2 id="boxes-title">{`What Frapp has that ${name} doesn't`}</h2>
        <ul className={styles.boxes}>
          {ONLY_FRAPP.map(({ thing, box: { title, say, href } }) => (
            <li key={title}>
              <PageLink className={styles.box} href={href} surface="page">
                <ThingPicture
                  className={styles.thing}
                  name={thing}
                  inABox
                  turn={LEANING[thing]}
                />
                <span className={styles.front}>
                  <b>{title}</b>
                  <span>{say}</span>
                </span>
              </PageLink>
            </li>
          ))}
        </ul>
      </div>
    </Room>
  );
}
