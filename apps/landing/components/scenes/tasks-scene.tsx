"use client";

import { useState } from "react";
import { FlipButton } from "../site/frapp-card";
import { PEOPLE, Who } from "../site/who";
import { useSeen, useSequence } from "./motion";

/* The committee's faces, on the solid fills a stacked avatar needs. */
const COMMITTEE = [
  { initials: "EB", bg: "#3a2c22", fg: "#f2994a" },
  { initials: "TV", bg: "#382330", fg: "#f47fa4" },
  { initials: "JE", bg: "#2d2640", fg: "#b392f0" },
  { initials: "DO", bg: "#1f3326", fg: "#7fdc97" },
];

function Committee({ count }: { count: number }) {
  return (
    <span className="stack" aria-hidden="true">
      {COMMITTEE.slice(0, count).map((p) => (
        <span key={p.initials} className="who" style={{ background: p.bg, color: p.fg }}>
          {p.initials}
        </span>
      ))}
    </span>
  );
}

/**
 * Three tasks, three ways to hold one: a committee, a person, whoever claims
 * it. `tall` is the feature page's 620-high panel; Home's band is 540.
 */
export function TasksScene({ narrow = false, tall = false }: { narrow?: boolean; tall?: boolean }) {
  const g = tall
    ? { h: 620, card: 84, from: 184, to: 392, hold: 404 }
    : { h: 540, card: 50, from: 150, to: 300, hold: 312 };
  const [ref, run] = useSeen<HTMLDivElement>();
  const [lines, setLines] = useState(0);
  const [claimed, setClaimed] = useState(false);
  useSequence(run, [
    [500, () => setLines(1)],
    [900, () => setLines(2)],
  ]);
  const claim = (
    <FlipButton label="Claim" done="Yours" onFlip={() => setClaimed(true)} />
  );
  const banner = (
    <div className="mid" style={{ justifyContent: "space-between" }}>
      <div>
        <div className="h">Pick up the banner</div>
        <div className="s" style={{ marginTop: 2 }}>
          {claimed ? "You · Due Friday" : "Up for grabs"}
        </div>
      </div>
      {claim}
    </div>
  );

  if (narrow) {
    return (
      <div ref={ref} className={run ? "vz run" : "vz"} style={{ padding: 6, display: "grid", gap: 12 }}>
        <div className="ob">
          <div className="h">Book the hall for grad dinner</div>
          <div className="s">Due Friday</div>
          <div className="holder">
            <Committee count={3} />
            <span>Social committee</span>
          </div>
        </div>
        <div className="ob">
          <div className="h">Send invitations to graduates</div>
          <div className="s">Due March 1 · Link when done</div>
          <div className="holder">
            <Who person={PEOPLE.miles} style={{ width: 28, height: 28, fontSize: 11 }} />
            <span>Miles Guerrero</span>
          </div>
        </div>
        <div className="ob">{banner}</div>
      </div>
    );
  }
  return (
    <div ref={ref} className={run ? "vz run" : "vz"}>
      <svg width="1280" height={g.h} viewBox={`0 0 1280 ${g.h}`} aria-hidden="true">
        <path className={lines >= 1 ? "ln in" : "ln"} pathLength={1} d={`M 240 ${g.from} L 240 ${g.to}`} />
        <path className={lines >= 2 ? "ln in" : "ln"} pathLength={1} d={`M 640 ${g.from} L 640 ${g.to}`} />
        <path className="lf" strokeDasharray="3 7" d={`M 1040 ${g.from} L 1040 ${g.to}`} />
        <path className={claimed ? "ln in" : "ln"} pathLength={1} d={`M 1040 ${g.from} L 1040 ${g.to}`} />
      </svg>
      <div className="ob" style={{ position: "absolute", left: 70, top: g.card, width: 340 }}>
        <div className="h">Book the hall for grad dinner</div>
        <div className="s" style={{ marginTop: 2 }}>
          Due Friday
        </div>
      </div>
      <div className="ob" style={{ position: "absolute", left: 470, top: g.card, width: 340 }}>
        <div className="h">Send invitations to graduates</div>
        <div className="s" style={{ marginTop: 2 }}>
          Due March 1 · Link when done
        </div>
      </div>
      <div className="ob" style={{ position: "absolute", left: 870, top: g.card, width: 340 }}>
        {banner}
      </div>
      <div className="hold" style={{ left: 240, top: g.hold }}>
        <Committee count={4} />
        <b>Social committee</b>
        <span className="vl">A committee</span>
      </div>
      <div className="hold" style={{ left: 640, top: g.hold }}>
        <Who person={PEOPLE.miles} />
        <b>Miles Guerrero</b>
        <span className="vl">One person</span>
      </div>
      <div className="hold" style={{ left: 1040, top: g.hold }}>
        <Who person={PEOPLE.jordan} className={claimed ? "who lit" : "who"} />
        <b>You</b>
        <span className="vl">Whoever claims it</span>
      </div>
    </div>
  );
}
