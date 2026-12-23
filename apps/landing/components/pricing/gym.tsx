"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { MONTHLY_DOLLARS, PRICE } from "../../lib/site";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { MOST_PEOPLE } from "./bleachers";
import styles from "./gym.module.css";
import { Stands } from "./stands";

const FEWEST_PEOPLE = 10;
const TO_START = 48;
/** How long the number stays put before it counts as picked. */
const SETTLED_MS = 1_000;

function eachPays(people: number): string {
  const cents = Math.round((MONTHLY_DOLLARS * 100) / people);
  return cents < 100 ? `${cents}¢` : `$${(cents / 100).toFixed(2)}`;
}

/** The gym: how many people are in your chapter, and what that makes it each. */
export function Gym() {
  const [people, setPeople] = useState(TO_START);
  const input = useRef<HTMLInputElement>(null);
  const picked = useRef(TO_START);
  const recorded = useRef(TO_START);
  const beforeTouch = useRef(TO_START);
  const slider = useId();

  const record = useCallback(() => {
    if (picked.current === recorded.current) return;
    recorded.current = picked.current;
    captureLandingCta("set-people", "page");
  }, []);
  useEffect(() => {
    picked.current = people;
    const settled = window.setTimeout(record, SETTLED_MS);
    return () => window.clearTimeout(settled);
  }, [people, record]);
  useEffect(() => {
    // The slider works before this script does, so it may already have moved.
    setPeople(Number(input.current!.value));
    // Leaving before the number settles counts too. PostHog sends what it holds
    // when the page is hidden, so this has to come first.
    window.addEventListener("pagehide", record, { capture: true });
    return () => {
      window.removeEventListener("pagehide", record, { capture: true });
      record();
    };
  }, [record]);
  const each = eachPays(people);
  return (
    <Room className={styles.gym} labelledBy="gym-title">
      <div className={rooms.inside}>
        <div className={styles.top}>
          <div>
            <h2 id="gym-title">
              It&apos;s {PRICE} for the whole chapter, however many people that
              is
            </h2>
            <div className={styles.people}>
              <label htmlFor={slider}>People in your chapter</label>
              <input
                ref={input}
                id={slider}
                type="range"
                min={FEWEST_PEOPLE}
                max={MOST_PEOPLE}
                value={people}
                aria-valuetext={`${people} people, ${each} a person a month`}
                style={
                  {
                    "--along":
                      (people - FEWEST_PEOPLE) / (MOST_PEOPLE - FEWEST_PEOPLE),
                  } as React.CSSProperties
                }
                onChange={(event) => setPeople(Number(event.target.value))}
                // A finger that lands on the track and turns out to be scrolling the page puts the number back.
                onPointerDownCapture={() => {
                  beforeTouch.current = people;
                }}
                onPointerCancel={() => setPeople(beforeTouch.current)}
              />
            </div>
          </div>
          <div className={styles.score}>
            <p>
              <b>{people}</b> <span>people</span>
            </p>
            <p>
              <b>{PRICE}</b> <span>a month</span>
            </p>
            <p>
              <b>{each}</b> <span>a person a month</span>
            </p>
          </div>
        </div>
        <Stands people={people} />
      </div>
    </Room>
  );
}
