import { Person } from "../building/bust";
import { YOU } from "../building/people";
import { RecorderBar } from "../building/recorder-bar";
import { Room } from "../building/room";
import { ScreenPicture } from "../building/screen-picture";
import { SHIRTS } from "../building/clothes";
import { Mug, Papers } from "../building/tabletop";
import words from "../building/words.module.css";
import buttons from "../site/button.module.css";
import { HeroButtons } from "../site/start-link";
import { WashField } from "../site/wash-field";
import styles from "./hall.module.css";
import summaryNarrow from "./pictures/summary-narrow.webp";
import summaryWide from "./pictures/summary-wide.webp";
import { HallPipe } from "./pipes";

/**
 * Everybody on the far side of the table. A phone has room for five of them:
 * the rest are `away`, and what the two at the ends say leans in off the edge.
 */
const AT_THE_TABLE: readonly {
  who: string;
  says?: string;
  phone?: "left" | "quiet" | "right" | "away";
}[] = [
  {
    who: "NL",
    says: "The city needs the 5K route by February 1.",
    phone: "quiet",
  },
  { who: "AC", phone: "away" },
  { who: "TV", says: "The Riverhouse can do April 10.", phone: "left" },
  { who: "SW", phone: "away" },
  { who: "JP", says: "Does the hotel have better food?", phone: "away" },
  { who: "CH" },
  { who: YOU },
  { who: "MK", says: "Sam, can you get the buses?", phone: "right" },
  { who: "DO", phone: "away" },
];

/** The chapter hall: people talking around a recorder, and what they said written up on the screen behind them. */
export function Hall({ startUrl }: { startUrl: string }) {
  return (
    <Room className={styles.hall} labelledBy="meetings-title">
      <WashField tone="hall" />
      <HallPipe>
        <div className={styles.front}>
          <div className={styles.words}>
            <h1 id="meetings-title">
              Record the meeting and Frapp writes the minutes
            </h1>
            <p className={words.say}>
              A draft is ready soon after the meeting ends.
            </p>
            <div className={`${buttons.pair} ${styles.buttons}`}>
              <HeroButtons startUrl={startUrl} />
            </div>
            <p className={styles.recordOn}>Record on an iPhone or a laptop.</p>
          </div>
          <div className={styles.screen} data-pipe="minutes">
            <ScreenPicture
              wide={summaryWide}
              narrow={summaryNarrow}
              narrowAt="(max-width: 599px)"
              alt="The meeting written up in Frapp: formal is Saturday, April 10 at the Riverhouse, the deposit is due January 22, and the city wants the 5K route by February 1"
              loading="eager"
            />
          </div>
        </div>
        <ul className={styles.people}>
          {AT_THE_TABLE.map(({ who, says, phone }, i) => (
            <li
              key={who}
              style={{ "--turn": i } as React.CSSProperties}
              data-phone={phone}
              data-pipe={who === YOU ? "you" : undefined}
              aria-hidden={says ? undefined : true}
            >
              {says ? <p>{says}</p> : null}
              <Person className={styles.person} who={who} shirt={SHIRTS[who]} />
            </li>
          ))}
        </ul>
        <div className={styles.table}>
          <div className={styles.top} aria-hidden="true">
            <Papers className={styles.papers} />
            <Mug className={styles.mug} />
            <Papers className={styles.papers} />
            <Mug className={styles.mug} />
          </div>
          <RecorderBar
            className={styles.recorder}
            label="Frapp's recorder, 24 minutes into the meeting"
          />
        </div>
      </HallPipe>
    </Room>
  );
}
