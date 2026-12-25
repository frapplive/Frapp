"use client";

import Image, { type StaticImageData } from "next/image";
import { useRef, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { HotSpot } from "../building/hot-spot";
import { useFirstPress } from "../building/motion";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import type { Spot } from "../building/stepped-screen";
import {
  EmptyHanded,
  WithTheChairs,
  WithTheKeys,
  WithThePizza,
} from "./carrying";
import { Fridge, OnItsDoor } from "./fridge";
import styles from "./kitchen.module.css";
import claimChairs from "./pictures/claim-chairs.webp";
import claimFoodBank from "./pictures/claim-food-bank.webp";
import claimPizza from "./pictures/claim-pizza.webp";
import unclaimed1 from "./pictures/unclaimed-1.webp";
import unclaimed2 from "./pictures/unclaimed-2.webp";
import unclaimed3 from "./pictures/unclaimed-3.webp";
import yoursChairs from "./pictures/yours-chairs.webp";
import yoursFoodBank from "./pictures/yours-food-bank.webp";
import yoursPizza from "./pictures/yours-pizza.webp";
import { Stacked } from "./stacked";

/** A row in the list, and where Claim is in it. */
const ROW = [370, 52] as const;
const CLAIM: Spot = [295, 8, 62, 32];
const AGAIN: Spot = [308, 6, 36, 36];

type Task = {
  title: string;
  due: string;
  row: StaticImageData;
  /** The task once it's yours, and you with what it takes. */
  yours: StaticImageData;
  you: React.ComponentType;
};

const TASKS: readonly Task[] = [
  {
    title: "Pick up the pizza",
    due: "due today at 6 PM",
    row: claimPizza,
    yours: yoursPizza,
    you: WithThePizza,
  },
  {
    title: "Drive people to the food bank",
    due: "due tomorrow at 9 AM",
    row: claimFoodBank,
    yours: yoursFoodBank,
    you: WithTheKeys,
  },
  {
    title: "Stay and stack the chairs",
    due: "due Sunday",
    row: claimChairs,
    yours: yoursChairs,
    you: WithTheChairs,
  },
];
const PIZZA = 0;

/** The line over the list, for each number of tasks still in it. */
const LEFT = [unclaimed1, unclaimed2, unclaimed3].map((picture, i) => ({
  picture,
  alt: `Up for grabs, ${i + 1} unclaimed.`,
}));
const YOURS = TASKS.map(({ title, yours }) => ({
  picture: yours,
  alt: `It's yours. ${title}.`,
}));

/** The task you'd press next once `claimed` is off the list. */
function nextAfter(claimed: readonly number[]): number | undefined {
  const last = claimed.at(-1)!;
  const left = TASKS.map((_, i) => i).filter((i) => !claimed.includes(i));
  return left.find((i) => i > last) ?? left.at(-1);
}

/** The kitchen, with three tasks on the fridge that nobody has. The ones you claim come off it, and you've got what the last one takes. */
export function Kitchen() {
  /** The tasks you have, in the order you claimed them. */
  const [claimed, setClaimed] = useState<readonly number[]>([]);
  const [said, setSaid] = useState("");
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const { ref, goingIn, stop } = useFirstPress<HTMLDivElement>(
    { share: 0.8, wait: 2200 },
    () => setClaimed((mine) => (mine.length ? mine : [PIZZA])),
  );
  const yours = claimed.at(-1) ?? null;
  const allYours = claimed.length === TASKS.length;
  /** The button of the last one you claim stays, to start over. */
  const startsOver = (task: number) => allYours && task === yours;
  const isGone = (task: number) => claimed.includes(task) && !startsOver(task);

  function press(task: number) {
    // Its row can still be pressed while it goes.
    if (isGone(task)) return;
    captureLandingCta("claim-task", "scene");
    if (allYours) {
      setClaimed([]);
      setSaid(LEFT.at(-1)!.alt);
      return;
    }
    const mine = [...claimed, task];
    setClaimed(mine);
    setSaid(YOURS[task]!.alt);
    // The row goes with its button in it, and the keyboard moves on to the next one.
    const next = nextAfter(mine);
    if (next !== undefined && document.activeElement === buttons.current[task])
      buttons.current[next]?.focus({ preventScroll: true });
  }

  return (
    <Room className={styles.kitchen} labelledBy="grabs-title">
      <div
        className={`${rooms.inside} ${styles.columns}`}
        onFocus={stop}
        onClick={stop}
      >
        <h2 id="grabs-title">Put a task up for grabs</h2>
        <div className={styles.fridge}>
          <Fridge className={styles.box} />
          <OnItsDoor className={styles.onItsDoor} />
          <div
            ref={ref}
            className={styles.list}
            data-empty={allYours || undefined}
          >
            <Stacked
              className={styles.left}
              shots={LEFT}
              shown={Math.max(0, TASKS.length - claimed.length - 1)}
            />
            <ul className={styles.rows}>
              {TASKS.map(({ title, due, row }, i) => (
                <li key={title} data-claimed={isGone(i) || undefined}>
                  <Image src={row} alt={`${title}, ${due}.`} unoptimized />
                  <HotSpot
                    ref={(button) => {
                      buttons.current[i] = button;
                    }}
                    at={startsOver(i) ? AGAIN : CLAIM}
                    on={ROW}
                    label={`Claim: ${title}`}
                    again={startsOver(i)}
                    goingIn={goingIn && i === PIZZA}
                    onClick={() => press(i)}
                  />
                </li>
              ))}
            </ul>
            <i className={styles.magnet} />
            <i className={styles.magnet} />
            <i className={styles.magnet} />
            <i className={styles.magnet} />
          </div>
        </div>
        <div className={styles.yours}>
          <Stacked
            className={`${styles.card} ${yours === null ? styles.notYet : ""}`}
            shots={YOURS}
            shown={yours}
          />
          <span className="sr-only" role="status">
            {said}
          </span>
          <div className={styles.you} aria-hidden="true">
            {[EmptyHanded, ...TASKS.map((task) => task.you)].map((You, i) => (
              <svg
                key={i}
                viewBox="0 0 260 280"
                data-shown={i === (yours === null ? 0 : yours + 1) || undefined}
              >
                <g transform="translate(130 268) scale(1.06)">
                  <You />
                </g>
              </svg>
            ))}
          </div>
        </div>
      </div>
    </Room>
  );
}
