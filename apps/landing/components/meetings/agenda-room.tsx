import { Person } from "../building/bust";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { Someone } from "../building/standing";
import { ScreenPicture } from "../building/screen-picture";
import { SHIRTS } from "../building/clothes";
import words from "../building/words.module.css";
import { ADDED_IT, AGENDA_NARROW } from "./agenda";
import styles from "./agenda-room.module.css";
import agendaNarrow from "./pictures/agenda-narrow.webp";
import agendaWide from "./pictures/agenda-wide.webp";
import tabledNarrow from "./pictures/tabled-narrow.webp";
import tabledWide from "./pictures/tabled-wide.webp";
import { AgendaPipes } from "./pipes";

/** The next meeting's agenda up on the wall, piped to whoever added each thing and to what the last one didn't get to. */
export function AgendaRoom() {
  return (
    <Room className={styles.agenda} labelledBy="agenda-title">
      <div className={rooms.inside}>
        <div className={rooms.heading}>
          <h2 id="agenda-title">Anyone can add to the agenda</h2>
          <p className={`${words.say} ${styles.beside}`}>
            Bring back whatever got tabled.
          </p>
        </div>
        <AgendaPipes className={styles.wall}>
          <svg
            className={styles.standing}
            viewBox="0 0 352 262"
            aria-hidden="true"
          >
            {ADDED_IT.map((who, i) => (
              <g
                key={who}
                transform={`translate(${66 + i * 110} 256) scale(1.04)`}
                data-pipe={who}
              >
                <Someone who={who} />
              </g>
            ))}
          </svg>
          {/* On a phone they look over the top of the agenda. */}
          <div className={styles.peeking} aria-hidden="true">
            {ADDED_IT.map((who) => (
              <Person key={who} who={who} shirt={SHIRTS[who]} />
            ))}
          </div>
          <div className={styles.boards}>
            <div className={styles.board}>
              <ScreenPicture
                wide={agendaWide}
                narrow={agendaNarrow}
                narrowAt={AGENDA_NARROW}
                alt="The agenda for Sunday, November 15 in Frapp. Tess added formal, Nora added the 5K route and Cole added what's left in the fall budget."
                data-pipe="agenda"
              />
            </div>
            <div className={styles.board}>
              <ScreenPicture
                wide={tabledWide}
                narrow={tabledNarrow}
                narrowAt={AGENDA_NARROW}
                alt="A new couch for the lounge, tabled from Sunday, October 25, suggested with an Add button"
                data-pipe="couch"
              />
            </div>
            <div className={styles.last} data-pipe="sheet" aria-hidden="true">
              <b>October 25</b>
              <ul>
                <li>
                  <s>Intramural shirts</s>
                </li>
                <li>
                  <s>Study hours</s>
                </li>
                <li data-pipe="tabled">
                  New couch<span>Tabled</span>
                </li>
              </ul>
            </div>
          </div>
        </AgendaPipes>
      </div>
    </Room>
  );
}
