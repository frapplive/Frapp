"use client";

import Image, { type StaticImageData } from "next/image";
import { useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { YOU } from "../building/people";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { useFirstPress } from "../building/motion";
import { Breakfast, Pasta, Tacos } from "./dishes";
import styles from "./kitchen.module.css";
import poll from "./pictures/poll.webp";
import pollBreakfast from "./pictures/poll-breakfast.webp";
import pollPasta from "./pictures/poll-pasta.webp";
import pollTacos from "./pictures/poll-tacos.webp";
import { Someone } from "./someone";

type Dish = {
  name: string;
  drawing: React.ReactNode;
  /** Who voted for it, from the front of the line. */
  voters: readonly string[];
  /** The poll once you have too. */
  picture: StaticImageData;
};

const DISHES: readonly Dish[] = [
  {
    name: "tacos",
    drawing: <Tacos />,
    voters: ["TV", "JP", "BP", "KT"],
    picture: pollTacos,
  },
  {
    name: "breakfast for dinner",
    drawing: <Breakfast />,
    voters: ["NL", "CH", "PR", "EM", "WC", "HG"],
    picture: pollBreakfast,
  },
  {
    name: "pasta",
    drawing: <Pasta />,
    voters: ["LA", "RS"],
    picture: pollPasta,
  },
];
const BREAKFAST = 1;
/** How long the poll waits for your vote before breakfast gets it. */
const WAIT = 2400;

/** The line is 132 wide and 436 tall over the counter, and everybody goes on down behind it. */
const LINE = { width: 132, height: 436, behind: 64 };
const PERSON = { head: 32, tall: 128 };
/** Each person back is this much smaller, and their head this far over the one in front. */
const FURTHER = 0.945;
const APART = 49;

/** The people waiting for a dish. You join at the back when you vote for it. */
function Line({ voters }: Pick<Dish, "voters">) {
  const people = [...voters, YOU].map((who, i) => {
    const size = FURTHER ** i;
    const risen = (APART * (1 - 0.95 ** i)) / (1 - 0.95);
    return {
      who,
      x: 66 + (i === 0 ? 0 : i % 2 ? 3 : -3),
      top: LINE.height - PERSON.tall * size - risen,
      head: PERSON.head * size,
    };
  });
  return (
    <svg
      className={styles.line}
      viewBox={`0 0 ${LINE.width} ${LINE.height}`}
      aria-hidden="true"
    >
      {people.reverse().map((person) => (
        <g
          key={person.who}
          className={person.who === YOU ? styles.you : undefined}
        >
          <Someone {...person} bottom={LINE.height + LINE.behind} />
        </g>
      ))}
    </svg>
  );
}

function Lamp() {
  return (
    <svg className={styles.lamp} viewBox="0 0 120 190">
      <path d="M60 0v112" stroke="#1b1524" strokeWidth="4" />
      <path d="M14 150q6-42 46-42t46 42Z" fill="#1f626d" />
      <path
        d="M14 150q6-42 46-42"
        fill="none"
        stroke="#4aa3b0"
        strokeWidth="3"
      />
      <ellipse cx="60" cy="151" rx="30" ry="9" fill="#fff0c4" />
    </svg>
  );
}

const votedFor = ({ name, voters }: Dish) =>
  `The poll with your vote for ${name}, now ${voters.length + 1} votes`;

/** The kitchen on a night everybody is hungry: the poll, and a line behind each dish as long as its bar. */
export function Kitchen() {
  const [vote, setVote] = useState<number | null>(null);
  const { ref, stop } = useFirstPress(
    { share: 0.95, wait: WAIT, goesIn: false },
    () => setVote(BREAKFAST),
  );
  return (
    <Room className={styles.kitchen} labelledBy="poll-title">
      <div className={`${rooms.inside} ${styles.tiles}`}>
        <div className={styles.columns}>
          <div className={styles.asking}>
            <h2 id="poll-title">Vote in the chat</h2>
            <div className={styles.poll}>
              <Image
                src={poll}
                alt="A poll in Frapp: what are we making tonight. Tacos has 4 votes, breakfast for dinner has 6 and pasta has 2."
                unoptimized
                data-shown={vote === null || undefined}
              />
              {DISHES.map((dish, i) => (
                <Image
                  key={dish.name}
                  src={dish.picture}
                  alt={votedFor(dish)}
                  unoptimized
                  data-shown={vote === i || undefined}
                />
              ))}
              <i ref={ref} className={styles.enough} />
              {DISHES.map(({ name }, i) => (
                <button
                  key={name}
                  type="button"
                  aria-label={`Vote for ${name}`}
                  aria-pressed={vote === i}
                  data-next={(vote === null && i === BREAKFAST) || undefined}
                  style={{ "--option": i } as React.CSSProperties}
                  onFocus={stop}
                  onClick={() => {
                    captureLandingCta("vote-poll", "scene");
                    stop();
                    setVote(i);
                  }}
                />
              ))}
            </div>
          </div>
          <ul className={styles.dishes} aria-hidden="true">
            {DISHES.map(({ name, drawing, voters }, i) => (
              <li key={name} data-voted={vote === i || undefined}>
                <Lamp />
                <Line voters={voters} />
                <svg className={styles.dish} viewBox="0 0 160 74">
                  {drawing}
                </svg>
                <b>{name}</b>
              </li>
            ))}
          </ul>
        </div>
        <div className={styles.counter} aria-hidden="true" />
      </div>
    </Room>
  );
}
