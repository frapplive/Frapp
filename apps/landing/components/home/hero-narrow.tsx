"use client";

import { useEffect, useState } from "react";
import { prefersStill } from "../scenes/motion";
import { WaitlistForm } from "../site/waitlist-form";
import { WashField } from "../site/wash-field";
import { AskLine, EliasLine, EventChip, FrappAnswer, HERO_ANSWER } from "./hero-chat";
import { TAGLINE } from "../../lib/site";

const WORDS = HERO_ANSWER.split(" ");

/** The phone hero: headline, form, and the same conversation, played once. */
export function HeroNarrow() {
  const [shown, setShown] = useState(0);
  const [words, setWords] = useState(0);

  useEffect(() => {
    // Home mounts both heroes and CSS shows one: on a wide screen this one is
    // not drawn, so it settles at once like a still one.
    if (prefersStill() || window.matchMedia("(min-width: 1024px)").matches) {
      const t = window.setTimeout(() => {
        setShown(4);
        setWords(WORDS.length);
      }, 0);
      return () => window.clearTimeout(t);
    }
    const timers = [
      window.setTimeout(() => setShown(1), 700),
      window.setTimeout(() => setShown(2), 1400),
      window.setTimeout(() => setShown(3), 2300),
      window.setTimeout(() => {
        setShown(4);
        let w = 0;
        const iv = window.setInterval(() => {
          w += 1;
          setWords(w);
          if (w >= WORDS.length) window.clearInterval(iv);
        }, 70);
        timers.push(iv);
      }, 3400),
    ];
    return () =>
      timers.forEach((t) => {
        window.clearTimeout(t);
        window.clearInterval(t);
      });
  }, []);

  const cls = (n: number, extra = "") => `mg hmg${extra}${shown >= n ? " in" : ""}`;
  return (
    <section className="hero-n only-narrow" aria-labelledby="hero-title-n">
      <WashField fade="out" />
      <h1 className="d hl" id="hero-title-n">
        <span>{TAGLINE}</span>
      </h1>
      <p className="hero-lead">
        Frapp is a chat app for your chapter, with channels and direct messages. What gets said there
        turns into events, tasks and answers.
      </p>
      <div style={{ marginTop: 22 }}>
        <WaitlistForm surface="hero" full />
      </div>
      <div className="cwn stacked" style={{ marginTop: 34 }} aria-hidden="true">
        <div className="chs">
          <span className="cn on">
            <i>#</i>everyone
          </span>
          <span className="cn">
            <i>#</i>tailgate
          </span>
          <span className="cn">
            <i>#</i>house
          </span>
          <span className="cn">
            <i>#</i>rush
          </span>
        </div>
        <div className="ms">
          <div className={cls(1)}>
            <EliasLine chip={<div className={shown >= 2 ? "en in" : "en"}><EventChip required={false} /></div>} />
          </div>
          <div className={cls(3)}>
            <AskLine />
          </div>
          <div className={cls(4, " fa")}>
            <FrappAnswer text={WORDS.slice(0, words).join(" ")} typing={shown >= 4 && words < WORDS.length} />
          </div>
        </div>
        <div className="cm">Message # everyone</div>
      </div>
    </section>
  );
}
