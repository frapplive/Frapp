import { FOUNDING_CHAPTER_COUNT } from "@repo/validation";
import { MONTHLY_PRICE, YEARLY_PRICE } from "../../lib/site";
import { Bust } from "../building/bust";
import { tintFor, YOU } from "../building/people";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { ChatMessage } from "../site/chat-message";
import { Crest } from "../site/crest";
import styles from "./exec-board.module.css";

const QUESTIONS = [
  {
    who: "GM",
    asks: "Will we get charged automatically in September 2027?",
    answer: `No. Your treasurer has to add a card first, and it isn't charged before September 2027. After that it's ${MONTHLY_PRICE} or ${YEARLY_PRICE} a year until you cancel.`,
  },
  {
    who: "AC",
    asks: "What if we don't pay, or stop paying?",
    answer:
      "You keep using chat, and you can still read your events, tasks and documents but not change them. Recording meetings and Frapp Intelligence turn off until you pay.",
  },
  {
    who: "LA",
    asks: "Can people run up the bill by asking Frapp a lot?",
    answer:
      "No. Each chapter gets a set amount of Frapp Intelligence a month. If you run out, it comes back on the 1st, and you type your own minutes until then.",
  },
  {
    who: "TV",
    asks: `Are there still spots in the first ${FOUNDING_CHAPTER_COUNT}?`,
    answer: `Yes. Your chapter gets one when you set it up. Once they're gone, a new chapter is free for 30 days, then it's ${MONTHLY_PRICE}.`,
  },
];

/** What's on the table in front of them. */
function Papers({ className }: { className: string | undefined }) {
  return (
    <svg className={`${styles.papers} ${className}`} viewBox="0 0 92 20">
      <path d="M4 14h80v6H4Z" fill="#cfc4b2" />
      <path d="M0 8h82v6H0Z" fill="#efe6d6" />
      <path d="M8 2h80v6H8Z" fill="#fbf5ea" />
      <path d="M60-2h26v4H60Z" fill="#c0603f" />
    </svg>
  );
}

/** The table the exec board sits at, one person under each question. */
function Table() {
  return (
    <div className={styles.table} aria-hidden="true">
      {QUESTIONS.map(({ who }) => (
        <svg key={who} className={styles.person} viewBox="0 0 120 128">
          <g transform="translate(60 .3) scale(.94)">
            <Bust who={who} to={136} />
          </g>
        </svg>
      ))}
      <div className={styles.top}>
        <Papers className={styles.first} />
        <div className={styles.laptop}>
          <Crest width={22} height={26} />
        </div>
        <svg className={styles.mug} viewBox="0 0 34 30">
          <path
            d="M24 8h3a6 6 0 0 1 0 13h-3"
            fill="none"
            stroke="#e9dfcf"
            strokeWidth="3.5"
          />
          <path d="M3 2h22v23q0 5-5 5H8q-5 0-5-5Z" fill="#f3ebdd" />
          <path d="M3 2h22v5H3Z" fill="#d8ccb8" />
        </svg>
        <Papers className={styles.last} />
      </div>
      <div className={styles.front} />
    </div>
  );
}

/** Around the exec board's table: what your treasurer will ask you, and what everybody else will. */
export function ExecBoard() {
  const you = tintFor(YOU);
  return (
    <Room className={styles.office} labelledBy="ask-title">
      <div className={rooms.inside}>
        <div className={`${rooms.heading} ${styles.heading}`}>
          <h2 id="ask-title">What your exec board might ask</h2>
          <div className={styles.chat}>
            <ChatMessage
              face="GM"
              tint={tintFor("GM")}
              from="Grace Moreno"
              time={<time>4:12 PM</time>}
              ping
            >
              <em>@you</em> what do i put in the budget for frapp
            </ChatMessage>
            <div className={styles.reply}>
              <ChatMessage
                face="You"
                tint={you}
                from="You"
                time={<time>4:13 PM</time>}
              >
                nothing until september, then {YEARLY_PRICE} for the year or{" "}
                {MONTHLY_PRICE.replaceAll(" ", "\u00a0")}
              </ChatMessage>
            </div>
          </div>
        </div>
        <dl className={styles.questions}>
          {QUESTIONS.map(({ who, asks, answer }) => {
            const { back, front } = tintFor(who);
            return (
              <div key={who}>
                <dt>
                  <span
                    className={styles.face}
                    style={{ background: back, color: front }}
                    aria-hidden="true"
                  >
                    {who}
                  </span>
                  {asks}
                </dt>
                <dd>{answer}</dd>
              </div>
            );
          })}
        </dl>
        <Table />
      </div>
    </Room>
  );
}
