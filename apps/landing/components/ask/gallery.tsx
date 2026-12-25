"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { ArmDown } from "../building/arms";
import { HotSpot, type Spot } from "../building/hot-spot";
import { isNarrow } from "../building/measured";
import { bringIntoView, useFirstPress, useSequence } from "../building/motion";
import { Room } from "../building/room";
import rooms from "../building/room.module.css";
import { Someone } from "../building/standing";
import styles from "./gallery.module.css";
import excusedAnswer from "./pictures/excused-answer.webp";
import meetingMinutes from "./pictures/meeting-minutes.webp";
import quinnMessage from "./pictures/quinn-message.webp";
import { Rope } from "./rope";

/** The answer's size, and where its sources are in it. */
const ANSWER = [402, 300] as const;
const SOURCES: { name: string; at: Spot }[] = [
  { name: "Bylaws", at: [7, 186.5, 388, 31] },
  { name: "Quinn Tavares in #announcements", at: [7, 218, 388, 31] },
  {
    name: "Chapter meeting minutes: Weekly meeting, November 1, 2026",
    at: [7, 249.5, 388, 47.5],
  },
];

/** Which picture has its lamp on: none until somebody looks, then one, or all of them. */
type Lit = "none" | "all" | number;
/** From one lamp to the next, while they come on by themselves. */
const LAMP = 1150;

function Bylaws() {
  return (
    <div className={styles.bylaws}>
      <p className={styles.title}>Bylaws</p>
      <p className={styles.rule}>
        <b>7. Missing a meeting.</b>{" "}
        <mark>Work, class or a family emergency</mark> excuses an absence.
      </p>
      <span className={styles.line} />
      <span className={styles.line} />
    </div>
  );
}

/** Three framed pictures on the wall, each under its own lamp, with its number below. */
function Pictures({
  lit,
  ref,
}: {
  lit: Lit;
  ref: React.RefObject<HTMLDivElement | null>;
}) {
  const hung = [
    <Bylaws key="bylaws" />,
    <Image
      key="message"
      src={quinnMessage}
      alt="Quinn Tavares, October 2 at 5:10 PM: if you can't make a sunday meeting, tell me by 5 that day and i'll mark you excused"
      unoptimized
    />,
    <Image
      key="minutes"
      src={meetingMinutes}
      alt="Weekly meeting, Sunday, November 1. In short: after three absences without an excuse, you meet with exec."
      unoptimized
    />,
  ];
  return (
    <div ref={ref} className={styles.wall} data-lit={lit}>
      {hung.map((picture, i) => (
        <div
          key={picture.key}
          className={styles.picture}
          data-lit={lit === i || undefined}
          data-dark={(lit !== "all" && lit !== i) || undefined}
        >
          <span className={styles.lamp} />
          <div className={styles.frame}>
            <div className={styles.mount}>{picture}</div>
          </div>
          <span className={styles.number} aria-hidden="true">
            {i + 1}
          </span>
        </div>
      ))}
    </div>
  );
}

const VISITORS = [
  { who: "PR", x: 58 },
  { who: "HG", x: 180 },
];

function Visitors() {
  return (
    <svg className={styles.visitors} viewBox="0 0 240 236" aria-hidden="true">
      {VISITORS.map(({ who, x }) => (
        <g key={who} transform={`translate(${x} 224) scale(.9)`}>
          <Someone who={who} />
          <ArmDown who={who} side="left" />
          <ArmDown who={who} side="right" />
        </g>
      ))}
    </svg>
  );
}

/** A gallery with one answer's sources on the wall: press one in the answer and its picture is the one that's lit. */
export function Gallery() {
  /** The source a visitor picked. Until then, the lamps come on by themselves. */
  const [picked, setPicked] = useState<number | null>(null);
  const [lamps, setLamps] = useState<Lit>("none");
  const [playing, setPlaying] = useState(false);
  const lit = picked ?? lamps;
  const wall = useRef<HTMLDivElement>(null);
  const { ref, stop } = useFirstPress(
    { share: 0.6, wait: 700, goesIn: false },
    () => setPlaying(true),
  );

  // On a phone the pictures hang under the answer, all of them lit.
  const light = (next: Lit) => () => setLamps(isNarrow() ? "all" : next);
  useSequence(playing, [
    [0, light(0)],
    [LAMP, light(1)],
    [2 * LAMP, light(2)],
    [3 * LAMP, light("all")],
  ]);

  function takeOver() {
    stop();
    setPlaying(false);
    setLamps("all");
  }

  function see(source: number) {
    captureLandingCta("see-source", "scene");
    takeOver();
    // Beside the pictures, pressing it again lights all of them. Over them, it goes down to its picture again.
    if (source === picked && !isNarrow()) return setPicked(null);
    setPicked(source);
    bringIntoView(
      wall.current?.children[source],
      isNarrow() ? "center" : "nearest",
    );
  }

  return (
    <Room className={styles.gallery} labelledBy="ask-sources">
      <div className={`${rooms.inside} ${styles.floor}`}>
        <div className={styles.words}>
          <h2 id="ask-sources">See where the answer came from</h2>
          <div ref={ref} className={styles.card}>
            <div className={styles.answer}>
              <Image
                src={excusedAnswer}
                alt="what counts as an excused absence. Work, class or a family emergency. Tell Quinn by 5:00 PM on Sunday. After three without an excuse, you meet with exec. 3 sources: Bylaws; Quinn Tavares in #announcements, October 2, 2026; Chapter meeting minutes: Weekly meeting, November 1, 2026."
                unoptimized
              />
              {SOURCES.map(({ name, at }, i) => (
                <HotSpot
                  key={name}
                  at={at}
                  on={ANSWER}
                  label={`Show source ${i + 1}, ${name}`}
                  aria-pressed={picked === i}
                  data-lit={lit === i || undefined}
                  onFocus={takeOver}
                  onClick={() => see(i)}
                />
              ))}
            </div>
          </div>
        </div>
        <Pictures ref={wall} lit={lit} />
        <Visitors />
        <Rope className={styles.rope} posts={4} apart={160} />
        <Rope className={styles.shortRope} posts={3} apart={230} />
      </div>
    </Room>
  );
}
