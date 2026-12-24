"use client";

import { Crest } from "../site/crest";
import { usePicker, useSeen } from "./motion";

const QUESTIONS = [
  {
    q: "how do we plan grad dinner",
    a: "Start eight weeks out. The last two years the hall was booked in February and invitations went to graduates on March 1.",
  },
  {
    q: "how many votes to change the bylaws",
    a: "Two thirds of the active chapter. It is read at one meeting and voted on at the next.",
  },
];

/**
 * Where each answer came from, on a line of years. `q` is the question it
 * answers. `top` is in Home's compact band; the feature page's taller panel
 * moves every label and wire down by `TALL_DROP`.
 */
const SOURCES = [
  { q: 1, year: "2023", x: 202, top: 328, stem: 84, label: "Bylaws, amended March 2023" },
  { q: 0, year: "2025", x: 696, top: 268, stem: 144, label: "Minutes, February 2025" },
  { q: 0, year: "2026", x: 956, top: 328, stem: 84, label: "Minutes, February 2026" },
];

const WIRES = [
  { q: 0, compact: "M 800 200 C 800 270, 956 256, 956 324", tall: "M 800 262 C 800 340, 956 330, 956 404" },
  { q: 0, compact: "M 740 200 C 740 236, 696 228, 696 264", tall: "M 740 262 C 740 310, 696 300, 696 344" },
  { q: 1, compact: "M 720 172 C 720 290, 202 230, 202 324", tall: "M 720 234 C 720 360, 202 300, 202 404" },
];

const TALL_DROP = 80;

function Answer({ index, current }: { index: number; current: number }) {
  return (
    <div className={index === current ? "aw en in" : "aw en"} aria-hidden={index !== current}>
      <div className="mid" style={{ gap: 9 }}>
        <Crest />
        <span className="who-name">Frapp Intelligence</span>
      </div>
      <div className="tx">{QUESTIONS[index]!.a}</div>
    </div>
  );
}

/**
 * Ask, answered from the chapter's own record, with each source on its year.
 * `tall` is the feature page's 620-high panel; Home's band is compact
 * (`.askc` there lifts the year line to match).
 */
export function AskScene({ narrow = false, tall = false }: { narrow?: boolean; tall?: boolean }) {
  const [ref, run] = useSeen<HTMLDivElement>();
  const { index, pick } = usePicker(run, QUESTIONS.length, 6200, "ask-example");

  const questions = QUESTIONS.map((item, n) => (
    <button
      key={item.q}
      type="button"
      className="qb"
      aria-pressed={n === index}
      style={narrow && n === 0 ? { marginTop: 0 } : undefined}
      onClick={() => pick(n)}
    >
      {item.q}
    </button>
  ));

  if (narrow) {
    return (
      <div ref={ref} className={run ? "vz run" : "vz"} style={{ padding: 6 }}>
        {questions}
        <div className="answers" aria-live="polite">
          {QUESTIONS.map((_, n) => (
            <Answer key={n} index={n} current={index} />
          ))}
        </div>
        {[...SOURCES]
          .sort((a, b) => a.year.localeCompare(b.year))
          .map((s) => (
            <div key={s.label} className="yrw">
              <span className="vl">{s.year}</span>
              <span className={s.q === index ? "src sx in" : "src sx"}>{s.label}</span>
            </div>
          ))}
      </div>
    );
  }
  return (
    <div ref={ref} className={run ? "vz run" : "vz"}>
      <div style={{ position: "absolute", left: 64, top: 56, width: 520 }}>{questions}</div>
      <div
        style={{ position: "absolute", left: 680, top: 60, width: 536, height: 300 }}
        aria-live="polite"
      >
        {QUESTIONS.map((_, n) => (
          <Answer key={n} index={n} current={index} />
        ))}
      </div>
      <svg width="1280" height="620" viewBox="0 0 1280 620" aria-hidden="true">
        {WIRES.map((w) => (
          <path
            key={w.compact}
            className={w.q === index ? "ln au in" : "ln au"}
            pathLength={1}
            d={tall ? w.tall : w.compact}
          />
        ))}
      </svg>
      <div className="ax" />
      {["2023", "2024", "2025", "2026"].map((y, i) => (
        <span key={y} className="yr" style={{ left: 150 + i * 260 }}>
          {y}
        </span>
      ))}
      <span className="yr" style={{ left: 1164, color: "#ffffff" }}>
        Today
      </span>
      {SOURCES.map((s) => (
        <span key={s.x} className={s.q === index ? "sd2 in" : "sd2"} style={{ left: s.x }} />
      ))}
      <span className="sd2 now" style={{ left: 1164 }} />
      {SOURCES.map((s) => (
        <span
          key={s.label}
          className={s.q === index ? "src sx in" : "src sx"}
          style={{ left: s.x, top: s.top + (tall ? TALL_DROP : 0), ["--st" as string]: `${s.stem}px` }}
        >
          {s.label}
        </span>
      ))}
    </div>
  );
}
