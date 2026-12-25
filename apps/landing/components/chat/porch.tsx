"use client";

import { useState } from "react";
import { Conversation } from "../building/conversation";
import { NARROW } from "../building/measured";
import { YOU } from "../building/people";
import { useSeen, useSequence } from "../building/motion";
import { Sitting } from "../building/sitting";
import messages from "./pictures/general-messages.webp";
import top from "./pictures/general-top.webp";
import styles from "./porch.module.css";

const REPLY = "yeah how many";
const LABEL = `# general in Frapp. Nora: friendsgiving is sunday at 5, who can cook. Cole: i can boil water. Nora: cole you're on cups. Cole: i won't let you down. Ava: @you can you bring the folding chairs. You're typing: ${REPLY}.`;

/** The messages that come in while you look: when, and how far down the picture each one ends. */
const READ = 261;
const NEW = [
  { after: 900, ends: 382 },
  { after: 2100, ends: 438 },
  { after: 3100, ends: 494 },
  { after: 4100, ends: 582 },
  { after: 5300, ends: 634 },
] as const;
const LAST = NEW.at(-1)!;
/** On a phone only the last one is still to come, this long after you get to it. */
const LAST_ON_A_PHONE = 700;
const BEFORE_YOU_TYPE = 1400;

type OnTheSteps = {
  who: string;
  trousers: string;
  says?: React.ReactNode;
  /** Which of the new messages this is, from 1. */
  message?: number;
};
/** From the bottom step up. */
const PEOPLE: readonly OnTheSteps[] = [
  { who: "DO", trousers: "#3d3556", says: "whoever fixed the wifi i love you" },
  { who: "PR", trousers: "#2c3a55", says: "it was unplugged" },
  {
    who: "NL",
    trousers: "#3d2b4d",
    says: "friendsgiving is sunday at 5. who can cook",
    message: 1,
  },
  { who: "CH", trousers: "#3d3556", says: "i can boil water", message: 2 },
  {
    who: "AC",
    trousers: "#2c3a55",
    says: (
      <>
        <em>{YOU}</em> can you bring the folding chairs
      </>
    ),
    message: 5,
  },
  { who: YOU, trousers: "#3d2b4d" },
];

/**
 * How many of the new messages are in, and whether you're typing back. It asks
 * if this is a phone as the chat starts, since the window can change before it does.
 */
function useChat() {
  const [ref, seen] = useSeen<HTMLElement>();
  const [arrived, setArrived] = useState(0);
  const [typing, setTyping] = useState(false);
  useSequence(seen, [
    [
      LAST_ON_A_PHONE,
      () => {
        if (window.matchMedia(NARROW).matches) setArrived(NEW.length);
      },
    ],
    ...NEW.map(({ after }, i): [number, () => void] => [
      after,
      () => setArrived((already) => Math.max(already, i + 1)),
    ]),
  ]);
  useSequence(arrived === NEW.length, [
    [BEFORE_YOU_TYPE, () => setTyping(true)],
  ]);
  return { ref, arrived, typing };
}

/** The front steps with six people on them, saying what comes in on the phone in the doorway. */
export function Porch() {
  const { ref, arrived, typing } = useChat();
  return (
    <div className={styles.porch}>
      <ul className={styles.steps} aria-hidden="true">
        {PEOPLE.map(({ who, trousers, says, message = 0 }, i) => (
          <li
            key={who}
            style={{ "--step": i } as React.CSSProperties}
            data-said={arrived >= message || undefined}
          >
            {says ? <p>{says}</p> : null}
            <Sitting className={styles.person} who={who} trousers={trousers} />
            <div className={styles.stone} />
          </li>
        ))}
      </ul>
      <div className={styles.house}>
        <div className={styles.front} aria-hidden="true">
          <div className={styles.eave} />
          <div className={styles.doorway} />
          <svg className={styles.lamp} viewBox="0 0 40 74">
            <path d="M20 4v10" stroke="#1b1524" strokeWidth="4" />
            <path d="M8 18 20 8l12 10Z" fill="#1b1524" />
            <path d="M10 18h20l-3 36H13Z" fill="#ffe3a6" />
            <path d="M12 54h16v6H12Z" fill="#1b1524" />
          </svg>
          <div className={styles.landing} />
        </div>
        <i ref={ref} className={styles.enough} />
        <Conversation
          className={styles.phone}
          label={LABEL}
          to="# general"
          top={top}
          messages={messages}
          below={LAST.ends - (NEW[arrived - 1]?.ends ?? READ)}
          words={REPLY}
          typing={typing}
          preload
        />
      </div>
    </div>
  );
}
