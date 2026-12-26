import { Room } from "../building/room";
import styles from "./letter-board.module.css";
import { COMPARE_PAGES, type Other } from "./pages";
import { ThingPicture } from "./things/sheet";

function Mark({ has }: { has: boolean }) {
  return (
    <>
      <span className={has ? styles.tick : styles.dash} aria-hidden="true">
        {has ? (
          <svg viewBox="0 0 24 24">
            <path d="M5 12.5l4.8 5L19 7" />
          </svg>
        ) : null}
      </span>
      <span className="sr-only">{has ? "Yes" : "No"}</span>
    </>
  );
}

/** The two apps side by side on a letter board: ticks only, the rows the other app wins among them. */
export function LetterBoard({ other }: { other: Other }) {
  const { name, rows } = COMPARE_PAGES[other];
  return (
    <Room className={styles.room} labelledBy="board-title">
      <div className={styles.inside}>
        <h2 id="board-title">Side by side</h2>
        <div className={styles.board}>
          <table>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr-only">Feature</span>
                </th>
                <th scope="col">{name}</th>
                <th scope="col">Frapp</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ label, thing, other: theirs, frapp }) => (
                <tr key={label}>
                  <th scope="row">
                    <span className={styles.feature}>
                      <ThingPicture name={thing} />
                      {label}
                    </span>
                  </th>
                  <td>
                    <Mark has={theirs} />
                  </td>
                  <td className={styles.frapp}>
                    <Mark has={frapp} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Room>
  );
}
