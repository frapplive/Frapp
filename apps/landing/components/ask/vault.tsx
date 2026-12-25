"use client";

import Image, { type StaticImageData } from "next/image";
import { useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { Holding } from "../building/arms";
import { useFirstPress } from "../building/motion";
import { YOU } from "../building/people";
import { Piped } from "../building/piped";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { Someone } from "../building/standing";
import words from "../building/words.module.css";
import budgetFound from "./pictures/budget-found.webp";
import budgetNotFound from "./pictures/budget-not-found.webp";
import { toTheBudget } from "./pipes";
import { Safe } from "./safe";
import styles from "./vault.module.css";

type Asker = {
  who: string;
  role: string;
  trousers: string;
  place: string | undefined;
  answer: { picture: StaticImageData; alt: string; place: string | undefined };
};

/** Who asks what is left for formal, and what each of them is told. */
const NEW_MEMBER: Asker = {
  who: "HG",
  role: "New members",
  trousers: "#2c3a55",
  place: styles.them,
  answer: {
    picture: budgetNotFound,
    alt: "how much is left for formal. I couldn't find that in your chapter's documents, minutes or records, or in Frapp's help pages.",
    place: styles.theirAnswer,
  },
};
const EXEC: Asker = {
  who: YOU,
  role: "Exec board",
  trousers: "#3d2b4d",
  place: styles.you,
  answer: {
    picture: budgetFound,
    alt: "how much is left for formal. $1,460 of the $6,200. The DJ and the photographer aren't paid yet. 1 source.",
    place: styles.yourAnswer,
  },
};
function WithTheirPhone({ who, trousers }: Asker) {
  return (
    <svg viewBox="0 0 170 256" aria-hidden="true">
      <g transform="translate(85 244)">
        <Someone who={who} trousers={trousers} />
        <Holding who={who} elbow={[52, -88]} hand={[13, -92]}>
          <rect x="-14" y="-128" width="28" height="46" rx="5" fill="#0d0b12" />
          <rect
            x="-11"
            y="-125"
            width="22"
            height="40"
            rx="3"
            className={styles.screen}
          />
        </Holding>
      </g>
    </svg>
  );
}

/** The same question from two people, and a safe with the answer in it that only opens for one of them. */
export function Vault() {
  const [asking, setAsking] = useState(NEW_MEMBER);
  const [said, setSaid] = useState("");
  const { ref, stop } = useFirstPress<SVGSVGElement>(
    { share: 0.7, wait: 1900, goesIn: false },
    () => setAsking(EXEC),
  );
  return (
    <Room className={styles.vault} labelledBy="ask-access">
      <div className={styles.words}>
        <h2 id="ask-access">It only reads what you can open</h2>
        <p className={words.say}>It never reads your DMs.</p>
      </div>
      <div className={rooms.inside} data-open={asking === EXEC || undefined}>
        <Piped measure={toTheBudget} className={styles.scene}>
          <Safe ref={ref} />
          {[EXEC, NEW_MEMBER].map((asker) => (
            <button
              key={asker.who}
              type="button"
              className={`${styles.asker} ${asker.place}`}
              aria-pressed={asker === asking}
              onFocus={stop}
              onClick={() => {
                captureLandingCta("change-asker", "scene");
                stop();
                setAsking(asker);
                setSaid(asker.answer.alt);
              }}
            >
              <WithTheirPhone {...asker} />
              <span>{asker.role}</span>
            </button>
          ))}
          {[EXEC, NEW_MEMBER].map(({ who, answer }) => (
            <div
              key={who}
              className={`${styles.answer} ${answer.place}`}
              data-asked={who === asking.who || undefined}
              data-pipe={who === YOU ? "answer" : undefined}
            >
              <Image src={answer.picture} alt={answer.alt} unoptimized />
            </div>
          ))}
        </Piped>
        <p className="sr-only" role="status">
          {said}
        </p>
      </div>
    </Room>
  );
}
