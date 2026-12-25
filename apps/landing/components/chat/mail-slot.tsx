import Image from "next/image";
import { tintFor, YOU } from "../building/people";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import styles from "./mail-slot.module.css";
import summary from "./pictures/summary.webp";
import { SummaryPipes } from "./pipes";

type Note = {
  who: string;
  says: React.ReactNode;
  /** Where it landed. */
  place: string | undefined;
  /** Its line in the summary, for the three that matter. */
  line?: number;
};

/** What came through the slot, first to last. */
const NOTES: readonly Note[] = [
  { who: "CH", says: "i can boil water", place: styles.boil },
  {
    who: "NL",
    says: "friendsgiving is sunday at 5. who can cook",
    place: styles.friendsgiving,
    line: 1,
  },
  { who: "NL", says: "cole you're on cups", place: styles.cups },
  { who: "QT", says: "owen scored on his own team first", place: styles.owen },
  {
    who: "AC",
    says: (
      <>
        <em>{YOU}</em> can you bring the folding chairs
      </>
    ),
    place: styles.chairs,
    line: 0,
  },
  { who: "CH", says: "i won't let you down", place: styles.promise },
  {
    who: "OB",
    says: "we won 3 to 2. next one is monday at 8",
    place: styles.won,
    line: 2,
  },
];

function Door() {
  return (
    <svg className={styles.door} viewBox="0 0 280 520">
      <path d="M0 0h280v520H0Z" fill="#f0e3cd" />
      <path d="M16 16h248v504H16Z" fill="#c9b699" />
      <path d="M22 22h236v498H22Z" fill="#a8452f" />
      <path
        d="M46 46h84v128H46ZM150 46h84v128h-84ZM46 330h84v150H46ZM150 330h84v150h-84Z"
        fill="#86321f"
      />
      <path
        d="M46 46h84v5H46ZM150 46h84v5h-84ZM46 330h84v5H46ZM150 330h84v5h-84Z"
        fill="#6b2516"
      />
      <path d="M52 52h72v116H52ZM156 52h72v116h-72Z" fill="#ffcf80" />
      <path
        d="M52 108h72v5H52ZM156 108h72v5h-72ZM86 52h5v116h-5ZM190 52h5v116h-5Z"
        fill="#86321f"
      />
      <rect x="66" y="222" width="148" height="50" rx="8" fill="#d9ac4f" />
      <rect x="66" y="222" width="148" height="6" rx="3" fill="#f4d58a" />
      <rect x="82" y="238" width="116" height="18" rx="4" fill="#2a160c" />
    </svg>
  );
}

/** Yours, with a tag on it: you just got back. */
function Suitcase() {
  return (
    <svg className={styles.suitcase} viewBox="0 0 150 132">
      <path
        d="M50 26V12q0-8 8-8h34q8 0 8 8v14"
        fill="none"
        stroke="#1b1524"
        strokeWidth="7"
      />
      <rect x="4" y="24" width="142" height="104" rx="13" fill="#6a56c0" />
      <rect x="4" y="24" width="142" height="12" rx="6" fill="#8f7fe0" />
      <path d="M34 24h12v104H34ZM104 24h12v104h-12Z" fill="#4c3c98" />
      <path
        d="M50 20q-10 18-4 36"
        fill="none"
        stroke="#f4cb63"
        strokeWidth="3"
      />
      <g transform="rotate(8 66 76)">
        <rect x="36" y="52" width="66" height="36" rx="8" fill="#fdc554" />
        <text
          x="69"
          y="76"
          fill="#3b2900"
          fontSize="19"
          fontWeight="700"
          textAnchor="middle"
        >
          {YOU}
        </text>
      </g>
    </svg>
  );
}

/** The hall inside the front door: a day of messages on the floor, and the three that matter written up. */
export function MailSlot() {
  return (
    <Room className={styles.hall} labelledBy="summary-title">
      <div className={rooms.inside}>
        <SummaryPipes className={styles.columns}>
          <div className={styles.mail} aria-hidden="true">
            <Door />
            <ul className={styles.notes}>
              {NOTES.map(({ who, says, place, line }, i) => {
                const { back, front } = tintFor(who);
                return (
                  <li
                    key={i}
                    className={place}
                    style={{ "--order": i } as React.CSSProperties}
                    data-pipe={line === undefined ? undefined : `note-${line}`}
                  >
                    <span
                      className={styles.face}
                      style={{ background: back, color: front }}
                    >
                      {who}
                    </span>
                    <span>{says}</span>
                  </li>
                );
              })}
            </ul>
            <Suitcase />
          </div>
          <div className={styles.away}>
            <h2 id="summary-title">Come back to a short summary</h2>
            <div className={styles.summary} data-pipe="summary">
              <Image
                src={summary}
                alt="The While you were away card in Frapp. Ava asked you to bring the folding chairs. Friendsgiving is Sunday at 5. Intramurals won 3 to 2, next game Monday."
                unoptimized
              />
            </div>
          </div>
        </SummaryPipes>
      </div>
    </Room>
  );
}
