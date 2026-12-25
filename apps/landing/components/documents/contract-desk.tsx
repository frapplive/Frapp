import Image from "next/image";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import styles from "./contract-desk.module.css";
import answer from "./pictures/contract-answer.webp";
import { AnswerPipe } from "./pipes";

function Highlighter() {
  return (
    <svg className={styles.highlighter} viewBox="0 0 60 190" aria-hidden="true">
      <path d="M20 26h20L36 4 22 10Z" fill="#fdc554" />
      <path d="M16 26h28v16H16Z" fill="#2a2430" />
      <rect x="11" y="40" width="38" height="146" rx="9" fill="#fdc554" />
      <path d="M11 78h38v58H11Z" fill="#fff3cf" />
      <path
        d="M18 44v136"
        stroke="#fff"
        strokeWidth="4"
        strokeLinecap="round"
        opacity=".55"
      />
    </svg>
  );
}

function CoffeeFromAbove() {
  return (
    <svg className={styles.coffee} viewBox="0 0 200 170" aria-hidden="true">
      <ellipse cx="84" cy="96" rx="74" ry="70" opacity=".28" />
      <path
        d="M140 70h26q18 0 18 16t-18 16h-26Z"
        fill="none"
        stroke="#e9dcc8"
        strokeWidth="15"
      />
      <circle cx="78" cy="84" r="72" fill="#f3e9d8" />
      <circle cx="78" cy="84" r="58" fill="#4a2c1c" />
      <path
        d="M36 66a46 46 0 0 1 40-28"
        fill="none"
        stroke="#7a4e34"
        strokeWidth="7"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** A desk from above: the bus contract with a line marked in it, and what Frapp said when somebody asked about that. */
export function ContractDesk() {
  return (
    <Room className={styles.desk} labelledBy="ask-title">
      <div className={rooms.inside}>
        <AnswerPipe className={styles.columns}>
          <CoffeeFromAbove />
          <div className={styles.asked}>
            <h2 id="ask-title">Ask what a file says</h2>
            <div className={styles.answer} data-pipe="answer">
              <Image
                src={answer}
                alt="Frapp Intelligence, asked what if we cancel the formal bus: You get the full deposit back if you cancel by November 28. After that, they keep half. One source."
                unoptimized
              />
            </div>
          </div>
          <div className={styles.contract}>
            <div className={styles.page} data-pipe="page">
              <p className={styles.header}>
                Charter bus contract<span>Page 3</span>
              </p>
              <p className={styles.clause}>6. Canceling</p>
              <p>
                <mark>
                  A trip canceled on or before November 28, 2026 gets its full
                  deposit back. After that date, the company keeps half of the
                  deposit.
                </mark>
              </p>
              <p className={styles.clause}>7. Damage</p>
              <p>
                The bus is checked before and after the trip. The group pays for
                anything it breaks.
              </p>
              <i />
              <i />
            </div>
            <Highlighter />
          </div>
        </AnswerPipe>
      </div>
    </Room>
  );
}
