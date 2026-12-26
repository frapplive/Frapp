import { FRONT_PAGE } from "./front-page";
import styles from "./newspaper.module.css";
import { tintFor } from "../building/people";

const GOING = [
  { who: "CH", x: 29 },
  { who: "OB", x: 45 },
  { who: "@you", x: 61 },
];

/** The picture on the front page: a ticket for an event. */
function Ticket() {
  return (
    <svg className={styles.ticket} viewBox="0 0 300 118" aria-hidden="true">
      <path
        d="M8 0H214a10 10 0 0 0 20 0H292a8 8 0 0 1 8 8V110a8 8 0 0 1-8 8H234a10 10 0 0 0-20 0H8a8 8 0 0 1-8-8V8A8 8 0 0 1 8 0Z"
        fill="#6a56c0"
      />
      <path
        d="M224 16V104"
        stroke="#cfc4ff"
        strokeWidth="2.5"
        strokeDasharray="5 6"
      />
      <g fill="#fff">
        <rect x="18" y="20" width="92" height="12" rx="6" opacity=".9" />
        <rect x="18" y="42" width="150" height="8" rx="4" opacity=".5" />
        <rect x="18" y="58" width="120" height="8" rx="4" opacity=".5" />
      </g>
      {GOING.map(({ who, x }) => {
        const { back, front } = tintFor(who);
        return (
          <circle
            key={who}
            cx={x}
            cy="92"
            r="10"
            fill={back}
            stroke={front}
            strokeWidth="1.5"
          />
        );
      })}
      <circle cx="262" cy="59" r="22" fill="#fdc554" />
      <path
        d="M262 45v14l9 6"
        fill="none"
        stroke="#3b2900"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The paper, open at what's new in Frapp this month. */
export function Newspaper() {
  const { month, lead, rest } = FRONT_PAGE;
  return (
    <div className={styles.paper}>
      <p className={styles.masthead}>
        <b>What&apos;s new</b>
        <span>{month}</span>
      </p>
      <div className={styles.pages}>
        <div className={styles.lead}>
          <Ticket />
          <p>{lead}</p>
        </div>
        <div className={styles.rest}>
          {rest.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </div>
    </div>
  );
}
