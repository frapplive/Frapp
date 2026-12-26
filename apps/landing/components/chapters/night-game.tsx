import { Room } from "../building/room";
import { LightTower } from "./light-tower";
import styles from "./night-game.module.css";
import { Scoreboard } from "./scoreboard";
import { Stands } from "./stands";

/** A night game: the suggestions board is the scoreboard, and every chapter is in the stands. */
export function NightGame({ suggestionsUrl }: { suggestionsUrl: string }) {
  return (
    <Room className={styles.game} labelledBy="night-game-title">
      <LightTower side="left" />
      <LightTower side="right" />
      <h2 id="night-game-title" className={styles.title}>
        Every chapter has a say in what we build
      </h2>
      <Scoreboard suggestionsUrl={suggestionsUrl}>
        <Stands />
      </Scoreboard>
      <i className={styles.grain} />
    </Room>
  );
}
