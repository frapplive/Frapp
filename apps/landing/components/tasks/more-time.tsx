"use client";

import Image from "next/image";
import { useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { HotSpot } from "../building/hot-spot";
import { useFirstPress } from "../building/motion";
import { YOU } from "../building/people";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import type { Spot } from "../building/stepped-screen";
import styles from "./more-time.module.css";
import { PhoneInHand, Someone } from "./people";
import asked from "./pictures/more-time-asked.webp";
import given from "./pictures/more-time-given.webp";
import waiting from "./pictures/more-time-waiting.webp";
import { CalendarPipes } from "./pipes";
import { Stacked } from "./stacked";
import { TearOff } from "./tear-off";

const SAM = "SW";

/** Where Send is on what Sam asks. */
const REQUEST = [402, 297] as const;
const SEND: Spot = [163, 236, 76, 46];

/** Your card, as tall as it gets, and where Approve is on it. */
const TASK = [402, 255] as const;
const APPROVE: Spot = [294, 172.4, 79, 32.4];
const AGAIN: Spot = [344, 193, 36, 36];

const YOURS = [
  {
    picture: waiting,
    alt: "Get prices for the bus, due November 20. Sam Whitlock asks for until Sunday, waiting on one company to call back, with an Approve button.",
  },
  {
    picture: given,
    alt: "Get prices for the bus, due November 22, extended to Sunday.",
  },
];

/** Somebody reading their phone, held up on the right or the left (`side`). */
function Reading({ who, side }: { who: string; side: 1 | -1 }) {
  return (
    <svg className={styles.person} viewBox="0 0 160 260" aria-hidden="true">
      <g transform="translate(80 250)">
        <Someone who={who} />
        <PhoneInHand who={who} side={side} />
      </g>
    </svg>
  );
}

/** Sam asks for two more days. When you say yes, the calendar on the wall loses the old date. */
export function MoreTime() {
  const [approved, setApproved] = useState(false);
  const [pressed, setPressed] = useState(false);
  const { ref, goingIn, stop } = useFirstPress<HTMLDivElement>(
    { share: 0.95, wait: 2000 },
    () => setApproved(true),
  );

  function press(yes: boolean) {
    captureLandingCta("give-time", "scene");
    setPressed(true);
    setApproved(yes);
  }

  return (
    <Room className={styles.room} labelledBy="more-time-title">
      <div className={rooms.inside} onFocus={stop} onClick={stop}>
        <h2 id="more-time-title" className={styles.title}>
          Let people ask for more time
        </h2>
        <CalendarPipes className={styles.scene}>
          <div className={styles.side}>
            <div className={styles.request} data-pipe="asked">
              <Image
                src={asked}
                alt="Ask for more time, until Sunday, November 22: waiting on one company to call back."
                unoptimized
              />
              <HotSpot
                className={styles.light}
                at={SEND}
                on={REQUEST}
                label="Send the request"
                onClick={() => press(false)}
              />
            </div>
            <Reading who={SAM} side={1} />
          </div>
          <TearOff torn={approved} />
          <div className={styles.side}>
            <div ref={ref} className={styles.yours} data-pipe="yours">
              <Stacked
                className={styles.task}
                shots={YOURS}
                shown={approved ? 1 : 0}
              />
              <HotSpot
                at={approved ? AGAIN : APPROVE}
                on={TASK}
                label="Approve until Sunday"
                next
                again={approved}
                goingIn={goingIn}
                onClick={() => press(!approved)}
              />
            </div>
            <span className="sr-only" role="status">
              {pressed ? YOURS[approved ? 1 : 0]!.alt : null}
            </span>
            <Reading who={YOU} side={-1} />
          </div>
        </CalendarPipes>
      </div>
    </Room>
  );
}
