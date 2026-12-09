"use client";

import { useEffect, useRef, useState } from "react";
import { prefersStill } from "../scenes/motion";
import { WaitlistForm } from "../site/waitlist-form";
import { WashField } from "../site/wash-field";
import { PEOPLE, Who } from "../site/who";
import {
  AskLine,
  EliasLine,
  EventChip,
  FrappAnswer,
  HERO_ANSWER,
  HERO_QUESTION,
  HERO_REPLY,
} from "./hero-chat";
import { TAGLINE } from "../../lib/site";

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const QUESTION = `@Frapp ${HERO_QUESTION}`;
const ANSWER_WORDS = HERO_ANSWER.split(" ");

type Intro = {
  elias: boolean;
  chip: boolean;
  ask: boolean;
  answer: boolean;
  /** Words of the answer shown so far. */
  words: number;
  typing: string | null;
  typingGold: boolean;
  /** What the viewer is typing in the composer, if anything. */
  draft: string;
  done: boolean;
};

const START: Intro = {
  elias: false,
  chip: false,
  ask: false,
  answer: false,
  words: 0,
  typing: null,
  typingGold: false,
  draft: "",
  done: false,
};
const DONE: Intro = {
  ...START,
  elias: true,
  chip: true,
  ask: true,
  answer: true,
  words: ANSWER_WORDS.length,
  done: true,
};

/** Where the page's scroll stands within the pinned hero, as the window reads it. */
type Phase = { badge: boolean; switched: boolean; sent: boolean; reply: number };

/**
 * The wide hero. The headline, the form and a chat window sit over the wash.
 * On a screen short enough to scroll, the hero pins: the conversation plays
 * once, then scrolling lifts the window, a mention lands in # tailgate, the
 * window switches to it and Jordan answers. A tall screen, or reduced motion,
 * shows the finished conversation still.
 */
/** Where the wide composition shows (`app/site.css`). */
const WIDE = "(min-width: 1024px)";

export function HeroWide() {
  const hero = useRef<HTMLElement>(null);
  const pst = useRef<HTMLDivElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const win = useRef<HTMLDivElement>(null);
  const dim = useRef<HTMLDivElement>(null);
  const [intro, setIntro] = useState<Intro>(START);
  const [phase, setPhase] = useState<Phase>({ badge: false, switched: false, sent: false, reply: 0 });

  useEffect(() => {
    const heroEl = hero.current;
    const pstEl = pst.current;
    const winEl = win.current;
    const page = heroEl?.closest(".page");
    if (!heroEl || !pstEl || !winEl || !page) return;
    // Home mounts both heroes and CSS shows one. On a phone this one is not
    // drawn, so it settles at once and runs no timeline or scroll work.
    if (!window.matchMedia(WIDE).matches) {
      const t = window.setTimeout(() => setIntro(DONE), 0);
      return () => window.clearTimeout(t);
    }
    const zoom = () => Number(getComputedStyle(page).zoom) || 1;
    const still = prefersStill();
    const pinned = !still && window.innerHeight / zoom() < 1400;
    const timers: number[] = [];
    let done = still || !pinned;
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(() => !done && fn(), ms));
    const finish = () => {
      done = true;
      timers.forEach((t) => {
        window.clearTimeout(t);
        window.clearInterval(t);
      });
      setIntro(DONE);
    };

    if (done) setIntro(DONE);
    else {
      at(500, () => {
        setIntro((s) => ({ ...s, typing: "Elias Brandt" }));
        at(1000, () => {
          setIntro((s) => ({ ...s, typing: null, elias: true }));
          at(700, () => setIntro((s) => ({ ...s, chip: true })));
        });
      });
      at(3000, () => {
        let typed = 0;
        const iv = window.setInterval(() => {
          typed += 2;
          setIntro((s) => ({ ...s, draft: QUESTION.slice(0, typed) }));
          if (typed < QUESTION.length) return;
          window.clearInterval(iv);
          at(350, () => {
            setIntro((s) => ({ ...s, draft: "", ask: true }));
            at(500, () => {
              setIntro((s) => ({ ...s, typing: "Frapp", typingGold: true }));
              at(1200, () => {
                setIntro((s) => ({ ...s, typing: null, typingGold: false, answer: true, words: 1 }));
                let w = 1;
                const words = window.setInterval(() => {
                  w += 1;
                  setIntro((s) => ({ ...s, words: w }));
                  if (w >= ANSWER_WORDS.length) {
                    window.clearInterval(words);
                    done = true;
                    setIntro((s) => ({ ...s, done: true }));
                  }
                }, 70);
                timers.push(words);
              });
            });
          });
        }, 45);
        timers.push(iv);
      });
    }

    let lift = 212;
    const size = () => {
      const h = pinned ? Math.max(700, Math.min(880, window.innerHeight / zoom())) : 720;
      pstEl.style.height = `${h}px`;
      heroEl.style.height = `${pinned ? h + 1400 : h}px`;
      if (rows.current) rows.current.style.top = `${Math.round((h - 720) / 2)}px`;
      // How far the window rises as it grows: up to 212px, but its top stops
      // 104px below the top of the screen, clear of the docked pill (whose
      // bottom sits at 92px), on a short laptop as on a tall one.
      const was = winEl.style.transform;
      winEl.style.transform = "none";
      const base = winEl.getBoundingClientRect().top - pstEl.getBoundingClientRect().top;
      winEl.style.transform = was;
      lift = Math.max(0, Math.min(212, (base - 104) / zoom()));
    };
    const onScroll = () => {
      const r = heroEl.getBoundingClientRect();
      const s = pstEl.getBoundingClientRect();
      const span = r.height - s.height;
      const p = pinned && span > 10 ? clamp(-r.top / span) : 0;
      if (p > 0.02 && !done) finish();
      const k = clamp(p / 0.22);
      const e = k * k * (3 - 2 * k);
      winEl.style.transform = `translate3d(0,${-lift * e}px,0) scale(${1 + 0.28 * e})`;
      winEl.style.height = `${322 + 48 * e}px`;
      if (head.current) {
        const o = 1 - clamp(p / 0.12);
        head.current.style.opacity = String(o);
        head.current.style.transform = `translate3d(0,${-40 * (1 - o)}px,0)`;
        head.current.style.visibility = o <= 0 ? "hidden" : "visible";
      }
      if (dim.current) dim.current.style.opacity = String(0.18 * e);
      const switched = p >= 0.42;
      const sent = p >= 0.76;
      const reply = switched && !sent ? Math.round(HERO_REPLY.length * clamp((p - 0.5) / 0.2)) : 0;
      setPhase((prev) =>
        prev.badge === p >= 0.3 && prev.switched === switched && prev.sent === sent && prev.reply === reply
          ? prev
          : { badge: p >= 0.3, switched, sent, reply },
      );
    };
    size();
    onScroll();
    window.addEventListener("resize", size);
    window.addEventListener("resize", onScroll);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      done = true;
      timers.forEach((t) => {
        window.clearTimeout(t);
        window.clearInterval(t);
      });
      window.removeEventListener("resize", size);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const { switched, sent, badge, reply } = phase;
  const tailgate = switched ? "cn on" : badge ? "cn mn" : "cn nw";
  const composer =
    reply > 0
      ? HERO_REPLY.slice(0, reply)
      : intro.draft && !switched
        ? intro.draft
        : switched
          ? "Message # tailgate"
          : "Message # everyone";
  const writing = reply > 0 || (!!intro.draft && !switched);

  return (
    <section className="hero only-wide" ref={hero} aria-labelledby="hero-title">
      <div className="pst" ref={pst}>
        <WashField fade="out" />
        <div className="dim" ref={dim} aria-hidden="true" />
        <div className="wrap" ref={rows} style={{ height: 720 }}>
          <div className="hh" ref={head}>
            <h1 className="d hl" id="hero-title">
              <span>{TAGLINE}</span>
            </h1>
            <p className="hero-lead">
              Frapp is a chat app for your chapter, with channels and direct messages. What gets said
              there turns into events, tasks and answers.
            </p>
            <div style={{ marginTop: 18 }}>
              <WaitlistForm surface="hero" />
            </div>
          </div>
          <div className="cwn hx" ref={win} aria-hidden="true">
            <div className="rl">
              <div className="rh">Channels</div>
              <div className={switched ? "cn" : "cn on"}>
                <i>#</i>everyone
              </div>
              <div className={tailgate}>
                <i>#</i>tailgate
              </div>
              <div className="cn">
                <i>#</i>house
              </div>
              <div className="cn nw">
                <i>#</i>rush
              </div>
              <div className="rh">Direct messages</div>
              {[PEOPLE.tess, PEOPLE.maya, PEOPLE.miles].map((p) => (
                <div key={p.name} className="cn">
                  <Who person={{ ...p, bg: p.bg.replace("0.18", "0.2") }} />
                  {p.name}
                </div>
              ))}
            </div>
            <div className="tp">
              <div className={switched ? "pn2" : "pn2 in"}>
                <div className="tb2">
                  # everyone<span>48 members</span>
                </div>
                <div className="ms">
                  <div className={intro.elias ? "mg hmg in" : "mg hmg"}>
                    <EliasLine chip={<div className={intro.chip ? "en in" : "en"}><EventChip /></div>} />
                  </div>
                  <div className={intro.ask ? "mg hmg in" : "mg hmg"}>
                    <AskLine />
                  </div>
                  <div className={intro.answer ? "mg hmg fa in" : "mg hmg fa"}>
                    <FrappAnswer
                      text={ANSWER_WORDS.slice(0, intro.words).join(" ")}
                      typing={intro.answer && !intro.done}
                    />
                  </div>
                </div>
              </div>
              <div className={switched ? "pn2 in" : "pn2"}>
                <div className="tb2">
                  # tailgate<span>31 members</span>
                </div>
                <div className="ms">
                  <TailgateLine who={PEOPLE.elias} at="Friday, 6:40 PM" text="tailgate at 11, lot C" />
                  <TailgateLine who={PEOPLE.tess} at="Friday, 7:15 PM" text="i can drive 4" />
                  <div className="mg mt">
                    <Who person={PEOPLE.maya} />
                    <div>
                      <div className="n">
                        Maya Kim<span>Friday, 8:06 PM</span>
                      </div>
                      <div className="x">
                        <span className="at">@Jordan</span> can you bring the grill
                      </div>
                    </div>
                  </div>
                  <div className={sent ? "mg hmg in" : "mg hmg"}>
                    <Who person={PEOPLE.jordan} />
                    <div>
                      <div className="n">
                        Jordan Ellis<span>Friday, 8:07 PM</span>
                      </div>
                      <div className="x">{HERO_REPLY}</div>
                    </div>
                  </div>
                </div>
              </div>
              <div className={intro.typing ? (intro.typingGold ? "ty in au" : "ty in") : "ty"}>
                {intro.typing ? `${intro.typing} is typing…` : ""}
              </div>
              <div className={writing ? "cm wr" : "cm"}>
                <span>{composer}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function TailgateLine({ who, at, text }: { who: (typeof PEOPLE)[keyof typeof PEOPLE]; at: string; text: string }) {
  return (
    <div className="mg">
      <Who person={who} />
      <div>
        <div className="n">
          {who.name}
          <span>{at}</span>
        </div>
        <div className="x">{text}</div>
      </div>
    </div>
  );
}
