import { Room } from "../building/room";
import { Audience } from "./audience";
import { MovieScreen } from "./movie-screen";
import styles from "./theater.module.css";

/** A theater, with a message in chat on the screen that turns into an event. */
export function Theater() {
  return (
    <Room className={styles.theater} labelledBy="movie-title">
      <span className={styles.curtain} aria-hidden="true" />
      <span className={styles.curtain} aria-hidden="true" />
      <h2 id="movie-title">Make an event from a message</h2>
      <MovieScreen />
      <Audience />
    </Room>
  );
}
