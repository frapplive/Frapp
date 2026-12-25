import type { Name } from "../building/chapter";
import { Conversation } from "../building/conversation";
import { YOU } from "../building/people";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import words from "../building/words.module.css";
import styles from "./mailboxes.module.css";
import messages from "./pictures/dm-messages.webp";
import top from "./pictures/dm-top.webp";
import { MailboxPipe } from "./pipes";

const PAPER = { white: "#fbf5ea", cream: "#efe2cf", tan: "#e4d3b6" };
type Letter = readonly [x: number, tilt: number, paper: keyof typeof PAPER];
/** A name, and what's in the box, from the back. */
type Mailbox = readonly [name: Name | typeof YOU, ...Letter[]];

const LEFT: readonly Mailbox[] = [
  ["Andre", [14, 1, "cream"], [8, -9, "cream"]],
  ["Ava", [14, 6, "tan"], [40, -5, "white"]],
  ["Ben", [29, 9, "cream"], [9, 7, "white"], [27, -5, "tan"]],
  ["Cole", [38, 3, "white"], [3, -8, "tan"], [24, -7, "cream"]],
  ["Devin", [7, -1, "white"], [26, 7, "tan"]],
  ["Elena", [45, 7, "tan"]],
  ["Felix", [24, -7, "tan"]],
  ["Grace", [31, -1, "tan"], [19, -8, "tan"]],
  [YOU, [6, -6, "tan"], [14, 8, "tan"], [19, -3, "cream"], [12, -2, "tan"]],
  ["Hugo", [38, 0, "white"], [19, 6, "white"]],
  ["Jonah", [3, 3, "white"], [19, 5, "white"]],
  ["Jordan", [12, -8, "cream"], [4, -4, "cream"]],
];
const RIGHT: readonly Mailbox[] = [
  ["Kira", [30, -8, "cream"], [18, -3, "cream"]],
  ["Luke", [33, 6, "white"], [44, -6, "tan"]],
  ["Nora", [10, 5, "white"]],
  ["Owen", [2, -4, "cream"], [10, 5, "tan"]],
  ["Peter"],
  ["Priya", [29, 9, "tan"]],
  ["Quinn", [9, 8, "tan"], [39, 3, "white"]],
  ["Rosa", [24, 0, "cream"], [14, 8, "tan"]],
  ["Sam", [22, 2, "white"]],
  ["Tess", [17, 7, "tan"]],
  ["Will", [22, 5, "tan"], [15, -4, "tan"], [2, -9, "tan"]],
  ["Yara", [20, -5, "cream"]],
];

function Mailboxes({
  className,
  boxes,
}: {
  className?: string;
  boxes: readonly Mailbox[];
}) {
  return (
    <ul className={`${styles.boxes} ${className}`} aria-hidden="true">
      {boxes.map(([name, ...letters]) => (
        <li
          key={name}
          data-yours={name === YOU || undefined}
          data-pipe={name === YOU ? "your-box" : undefined}
        >
          <svg viewBox="0 0 110 38" preserveAspectRatio="xMidYMid slice">
            <rect width="110" height="38" fill="#2a1a08" />
            {letters.map(([x, tilt, paper], i) => (
              <g
                key={i}
                transform={`translate(${x} ${14 + i * 5}) rotate(${tilt})`}
              >
                <rect width="58" height="34" fill={PAPER[paper]} />
                <path
                  d="M0 0l29 14L58 0"
                  fill="none"
                  stroke="#b9a684"
                  strokeWidth="1.5"
                />
              </g>
            ))}
          </svg>
          <b>{name}</b>
        </li>
      ))}
    </ul>
  );
}

/** Everybody's mailbox by the stairs, and what's in yours. */
export function MailboxRoom() {
  return (
    <Room className={styles.stairs} labelledBy="dms-title">
      <div className={rooms.inside}>
        <div className={styles.words}>
          <h2 id="dms-title">Officers can&apos;t open your DMs</h2>
          <p className={`${words.say} ${styles.say}`}>
            Our AI doesn&apos;t read them either.
          </p>
        </div>
        <MailboxPipe className={styles.columns}>
          <Mailboxes className={styles.left} boxes={LEFT} />
          <Conversation
            className={styles.phone}
            label="A direct message with Tess Vaughn. Tess asks if you're driving home Wednesday, and you're leaving at 2. Tess wants a ride and has three bags, one of just snacks. You say Tess is still in."
            to="Tess Vaughn"
            top={top}
            messages={messages}
            data-pipe="dm"
          />
          <Mailboxes className={styles.right} boxes={RIGHT} />
        </MailboxPipe>
      </div>
    </Room>
  );
}
