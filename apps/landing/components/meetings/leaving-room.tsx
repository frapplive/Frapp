import { memberOf } from "../building/chapter";
import { PhonePicture } from "../building/phone-frame";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { Someone } from "../building/standing";
import { FrontDoor } from "./front-door";
import styles from "./leaving-room.module.css";
import posted from "./pictures/posted-sam.webp";
import { TakenPipe } from "./pipes";

/** Who said they'd do what. Sam is the one whose phone it is. */
const TASKS = [
  { who: "SW", task: "Book two buses for formal", due: "February 12" },
  { who: "NL", task: "Map the 5K route", due: "February 1" },
  { who: "CH", task: "Pay the Riverhouse deposit", due: "January 22" },
];

/** The front door at the end of the night, and three people on their way out with a note each. */
export function LeavingRoom() {
  return (
    <Room className={styles.entry} labelledBy="leaving-title">
      <div className={rooms.inside}>
        <h2 id="leaving-title">People leave with their own tasks</h2>
        <TakenPipe className={styles.floor}>
          <PhonePicture
            className={styles.phone}
            time="9:41"
            picture={posted}
            label="The posted minutes on Sam's phone, with Sam's task at the top: book two buses for formal, due February 12."
            data-pipe="phone"
          />
          <ul className={styles.people}>
            {TASKS.map(({ who, task, due }, i) => (
              <li key={who}>
                <div
                  className={styles.note}
                  data-pipe={i === 0 ? "note" : undefined}
                >
                  <b>{task}</b>
                  <span>Due {due.replace(" ", "\u00a0")}</span>
                </div>
                <svg
                  viewBox="0 0 120 262"
                  role="img"
                  aria-label={memberOf(who)?.name}
                >
                  <g transform="translate(60 256) scale(1.04)">
                    <Someone who={who} />
                  </g>
                </svg>
              </li>
            ))}
          </ul>
          <FrontDoor className={styles.door} />
        </TakenPipe>
      </div>
    </Room>
  );
}
