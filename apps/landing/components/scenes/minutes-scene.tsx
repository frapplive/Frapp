"use client";

import { useMemo, useState } from "react";
import { Crest } from "../site/crest";
import { FlipButton } from "../site/frapp-card";
import { useSeen, useSequence } from "./motion";

/*
 * Fifty-two minutes of notes from a made-up chapter meeting. Each highlighted
 * phrase lights at step `s`, its wire at `s + 1` and its suggested task at
 * `s + 2`, so the eye follows a phrase to the task it became.
 */
type Line = string | { mark: string; s: number };
const NOTES: { head: string; lines: Line[] }[] = [
  {
    head: "Attendance.",
    lines: [" 44 here, 3 excused, quorum met. Minutes from the 15th approved with one fix to how the caterer is spelled."],
  },
  {
    head: "Treasurer.",
    lines: [
      " Elias went through the fall budget. Social is about $300 under after the tailgate, mostly because nobody bought the second tent. He wants to roll it into grad dinner. Some back and forth on whether that needs a vote. It does not.",
    ],
  },
  {
    head: "Grad dinner.",
    lines: [
      " Maya said the hall from last year raised its price and wants a deposit two months out. Jordan thinks ",
      { mark: "the alumni house is free that weekend but nobody has asked", s: 0 },
      ". Date stays April 18 unless that falls through. Tess pointed out invitations went late last year and half the class of 2016 never got one. Agreed ",
      { mark: "they go out by March 1 this time", s: 3 },
      ". ",
      { mark: "Miles has the alumni list", s: 3 },
      " from the spring.",
    ],
  },
  {
    head: "House.",
    lines: [
      " ",
      { mark: "Back steps are loose again", s: 6 },
      ", third time this has come up. Jordan says it is a two hour job if someone buys the lumber. ",
      { mark: "House committee will handle it before the alumni come", s: 6 },
      ". Also the basement light, which is a bulb.",
    ],
  },
  {
    head: "Rush.",
    lines: [
      " Three guys from the bbq want to come back. ",
      { mark: "Maya will follow up this week", s: 9 },
      " and bring them Thursday. Elias asked that we stop calling it the bbq list.",
    ],
  },
  {
    head: "Other.",
    lines: [" Composite photos are in. Parking passes are due to the school by the 12th. Next meeting is the 6th, and it is required."],
  },
  {
    head: "Good of the order.",
    lines: [" Tess passed her boards. Elias reminded everyone the driveway is not a parking lot. Adjourned at 7:52."],
  },
];

const TASKS = [
  { title: "Ask if the alumni house is free", who: "Jordan Ellis · Due Friday", s: 2 },
  { title: "Send grad dinner invitations", who: "Miles Guerrero · Due March 1", s: 5 },
  { title: "Fix the back steps", who: "House committee · Due April 10", s: 8 },
  { title: "Follow up with three rush guests", who: "Maya Kim · Due Thursday", s: 11 },
];

/** Wires from the notes' right edge to each task, drawn at 1280 x 552. */
const WIRES: { s: number; y1: number; y2: number }[] = [
  { s: 1, y1: 254, y2: 272 },
  { s: 4, y1: 302, y2: 343 },
  { s: 7, y1: 340, y2: 414 },
  { s: 7, y1: 388, y2: 414 },
  { s: 10, y1: 426, y2: 485 },
];

function Notes({ step }: { step: number }) {
  return (
    <>
      {NOTES.map((p) => (
        <p key={p.head}>
          <b>{p.head}</b>
          {p.lines.map((l, i) =>
            typeof l === "string" ? (
              l
            ) : (
              <span key={i} className={step >= l.s ? "mk in" : "mk"}>
                {l.mark}
              </span>
            ),
          )}
        </p>
      ))}
    </>
  );
}

function Tasks({ step, gap, headTop }: { step: number; gap: number; headTop: number }) {
  return (
    <>
      <div className="mid" style={{ gap: 9, marginTop: headTop }}>
        <Crest />
        <span className="vl gold">Four tasks came out of it</span>
      </div>
      {TASKS.map((t, i) => (
        <div
          key={t.title}
          className={step >= t.s ? "en in" : "en"}
          style={{ marginTop: i === 0 ? Math.max(gap, 10) : gap }}
        >
          <div className="ob tk">
            <div>
              <div className="h">{t.title}</div>
              <div className="s" style={{ marginTop: 2 }}>
                {t.who}
              </div>
            </div>
            <FlipButton label="Add" done="Added" />
          </div>
        </div>
      ))}
    </>
  );
}

export function useMinutesSteps() {
  const [ref, run] = useSeen<HTMLDivElement>();
  const [step, setStep] = useState(-1);
  const steps = useMemo(
    () => Array.from({ length: 12 }, (_, s) => [500 + s * 380, () => setStep(s)] as [number, () => void]),
    [],
  );
  useSequence(run, steps);
  return { ref, run, step };
}

/** The Home page's Minutes section, wide: notes, wires, and the four tasks. */
export function MinutesSceneWide({ children }: { children: React.ReactNode }) {
  const { ref, run, step } = useMinutesSteps();
  return (
    <div className="hm" style={{ height: 552 }}>
      <div ref={ref} className={run ? "vz run" : "vz"}>
        <div className="vl" style={{ position: "absolute", left: 0, top: 4 }}>
          Chapter meeting · Sunday, November 29 · 52 minutes of notes
        </div>
        <div className="nts" style={{ left: 0, top: 46, width: 600, height: 504 }}>
          <Notes step={step} />
        </div>
        <svg width="1280" height="552" viewBox="0 0 1280 552" aria-hidden="true">
          {WIRES.map((w, i) => (
            <g key={i}>
              <circle className={step >= w.s ? "wd en in" : "wd en"} cx="620" cy={w.y1} r="3" />
              <path
                className={step >= w.s ? "ln au in" : "ln au"}
                pathLength={1}
                d={`M 620 ${w.y1} C 670 ${w.y1}, 670 ${w.y2}, 720 ${w.y2}`}
              />
            </g>
          ))}
        </svg>
        <div style={{ position: "absolute", left: 720, top: 0, width: 560 }}>
          {children}
          <Tasks step={step} gap={8} headTop={24} />
        </div>
      </div>
    </div>
  );
}

/** Wires on the Minutes page's 1280 x 620 panel, from the notes to each task. */
const PANEL_WIRES: { s: number; y1: number; y2: number }[] = [
  { s: 1, y1: 277, y2: 132 },
  { s: 4, y1: 325, y2: 225 },
  { s: 4, y1: 349, y2: 225 },
  { s: 7, y1: 387, y2: 318 },
  { s: 7, y1: 435, y2: 318 },
  { s: 10, y1: 473, y2: 411 },
];

/** The Minutes page's scene: the same notes and tasks inside a 1280 x 620 panel. */
export function MinutesScenePanel() {
  const { ref, run, step } = useMinutesSteps();
  return (
    <div ref={ref} className={run ? "vz run" : "vz"}>
      <div className="vl" style={{ position: "absolute", left: 64, top: 52 }}>
        Chapter meeting · Sunday, November 29 · 52 minutes of notes
      </div>
      <div className="nts" style={{ left: 64, top: 92, width: 610, height: 528 }}>
        <Notes step={step} />
      </div>
      <svg width="1280" height="620" viewBox="0 0 1280 620" aria-hidden="true">
        {PANEL_WIRES.map((w, i) => (
          <g key={i}>
            <circle className={step >= w.s ? "wd en in" : "wd en"} cx="690" cy={w.y1} r="3" />
            <path
              className={step >= w.s ? "ln au in" : "ln au"}
              pathLength={1}
              d={`M 690 ${w.y1} C 751 ${w.y1}, 751 ${w.y2}, 813 ${w.y2}`}
            />
          </g>
        ))}
      </svg>
      <div style={{ position: "absolute", left: 812, top: 52, width: 404 }}>
        <Tasks step={step} gap={14} headTop={0} />
      </div>
    </div>
  );
}

/** The phone composition: the notes, then the four tasks under them. */
export function MinutesSceneNarrow() {
  const { ref, run, step } = useMinutesSteps();
  return (
    <div ref={ref} className={run ? "vz run" : "vz"} style={{ padding: 6 }}>
      <div className="vl">Chapter meeting · 52 minutes of notes</div>
      <div className="nts">
        <Notes step={step} />
      </div>
      <Tasks step={step} gap={10} headTop={22} />
    </div>
  );
}
