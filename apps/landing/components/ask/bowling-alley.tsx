"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { HotSpot } from "../building/hot-spot";
import { prefersStill, useFirstPress } from "../building/motion";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import type { Spot } from "../building/stepped-screen";
import styles from "./bowling-alley.module.css";
import { Lane } from "./lane";
import { Neon } from "./neon";
import bowlingAsked from "./pictures/bowling-asked.webp";
import bowlingCreated from "./pictures/bowling-created.webp";
import bowlingDraft from "./pictures/bowling-draft.webp";

/** The bottom of the card: Create event is there in the draft, and a way back once it's created. */
const FOOT = [402, 65] as const;
const CREATE: Spot = [28.5, 0, 130.5, 45];
const AGAIN: Spot = [354, 27, 36, 36];

/** How long the draft takes to fold up (`.fold`). */
const FOLDED = 550;

/** A bowling alley: create the event Frapp filled in, and the ball goes down the lane. */
export function BowlingAlley() {
  const [created, setCreated] = useState(false);
  const [pressed, setPressed] = useState(false);
  const { ref, goingIn, stop } = useFirstPress<HTMLButtonElement>(
    { share: 0.95, wait: 2200 },
    () => setCreated(true),
  );

  // On a phone the button goes up and down with the fold, and the page follows it for whoever pressed it.
  useEffect(() => {
    if (!pressed) return;
    const still = prefersStill();
    const follow = () =>
      ref.current?.scrollIntoView({
        block: "nearest",
        behavior: still ? "auto" : "smooth",
      });
    const timer = window.setTimeout(follow, still ? 0 : FOLDED);
    return () => window.clearTimeout(timer);
  }, [ref, pressed, created]);

  return (
    <Room className={styles.alley} labelledBy="ask-event">
      <div
        className={`${rooms.inside} ${styles.inside}`}
        data-created={created || undefined}
      >
        <h2 id="ask-event">Let it fill in the event</h2>
        <div className={styles.wall}>
          <Neon />
          <div className={styles.card}>
            <Image
              src={bowlingAsked}
              alt="put bowling on for saturday the 12th, 8 to 10 at lakeside lanes"
              unoptimized
            />
            <div className={styles.fold} data-folded={created || undefined}>
              <Image
                src={bowlingDraft}
                alt="New event, Bowling, Saturday, December 12, 8:00 to 10:00 PM, Lakeside Lanes, 26 people invited, no points."
                unoptimized
              />
            </div>
            <div className={styles.fold} data-folded={!created || undefined}>
              <Image
                src={bowlingCreated}
                alt="Event created. Bowling"
                unoptimized
              />
            </div>
            <div className={styles.foot}>
              <HotSpot
                ref={ref}
                at={created ? AGAIN : CREATE}
                on={FOOT}
                label="Create event"
                again={created}
                next
                goingIn={goingIn}
                onFocus={stop}
                onClick={() => {
                  captureLandingCta("create-event", "scene");
                  stop();
                  setPressed(true);
                  setCreated(!created);
                }}
              />
            </div>
          </div>
          <p className="sr-only" role="status">
            {pressed && created ? "Event created. Bowling" : null}
          </p>
        </div>
        <Lane size="narrow" />
        <Lane size="wide" />
      </div>
    </Room>
  );
}
