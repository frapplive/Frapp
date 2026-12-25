"use client";

import { useCallback, useRef, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { prefersStill } from "../building/motion";
import { Piped } from "../building/piped";
import { Board } from "./board";
import { Exchange } from "./exchange";
import { isNarrow, toThePhone } from "./pipes";
import { QUESTIONS, type Question } from "./questions";
import styles from "./switchboard.module.css";
import { answerEndsAt, bubbleAt, saidOf, Thread, type Asked } from "./thread";

const SIZES = ["wide", "middle", "narrow"] as const;
const ALREADY_ASKED: readonly Asked[] = QUESTIONS.map((question, turn) => ({
  question,
  turn,
}));

/** On a phone the page moves just far enough to show the answer, with the questions still there. */
function showAnswer(phone: HTMLElement, question: Question) {
  if (!isNarrow()) return;
  const { top, height } = phone.getBoundingClientRect();
  const past = top + height * answerEndsAt(question) + 18 - window.innerHeight;
  if (past > 0)
    window.scrollBy({
      top: past,
      behavior: prefersStill() ? "auto" : "smooth",
    });
}

/** Four questions on the switchboard: press one and it's plugged in to where its answer is, and asked on your phone. */
export function PlugItIn() {
  const [asked, setAsked] = useState(ALREADY_ASKED);
  const phone = useRef<HTMLDivElement>(null);
  const { question, turn } = asked.at(-1)!;
  const measure = useCallback(
    (scene: HTMLElement) => toThePhone(scene, question.id, bubbleAt(question)),
    [question],
  );

  function ask(next: Question) {
    captureLandingCta("ask-question", "scene");
    if (next !== question)
      setAsked([
        ...asked.filter((earlier) => earlier.question !== next),
        { question: next, turn: turn + 1 },
      ]);
    if (phone.current) showAnswer(phone.current, next);
  }

  return (
    <div className={styles.scene}>
      <Exchange className={styles.behind} />
      <Piped measure={measure} className={styles.front}>
        <div className={styles.board}>
          {SIZES.map((size) => (
            <Board key={size} size={size} asked={question} onAsk={ask} />
          ))}
        </div>
        <div ref={phone} className={styles.phone} data-pipe="phone">
          <Thread asked={asked} />
        </div>
      </Piped>
      <p className="sr-only" role="status">
        {turn >= QUESTIONS.length ? saidOf(question) : null}
      </p>
    </div>
  );
}
