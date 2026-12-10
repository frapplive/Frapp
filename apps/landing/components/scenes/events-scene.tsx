"use client";

import { useMemo, useState } from "react";
import { useSeen, useSequence } from "./motion";

/** The check-in code the scene draws: a fixed pattern with the three eyes. */
const QR_CELLS: boolean[] = (() => {
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const eye = (r: number, c: number) => {
    for (const [a, b] of [
      [r, c],
      [r, c - 14],
      [r - 14, c],
    ] as const) {
      if (a >= 0 && a < 7 && b >= 0 && b < 7) {
        return a === 0 || a === 6 || b === 0 || b === 6 || (a >= 2 && a <= 4 && b >= 2 && b <= 4) ? 1 : 0;
      }
    }
    return -1;
  };
  const cells: boolean[] = [];
  for (let r = 0; r < 21; r++) {
    for (let c = 0; c < 21; c++) {
      const e = eye(r, c);
      cells.push(e === -1 ? rnd() > 0.52 : e === 1);
    }
  }
  return cells;
})();

/** The 48 members: 3 excused, one not coming, and you. */
const SEATS = 48;
const EXCUSED = new Set([11, 26, 40]);
const AWAY = 21;
const ME = 29;
const FREE = Array.from({ length: SEATS }, (_, i) => i).filter(
  (i) => !EXCUSED.has(i) && i !== AWAY && i !== ME,
);
/** The order the free seats fill in, spread across the room. */
const FILL = FREE.map((_, k) => FREE[(k * 19) % FREE.length]!);

export function Qr() {
  return (
    <div className="qr" role="img" aria-label="Check-in code">
      {QR_CELLS.map((on, i) => (
        <i key={i} className={on ? undefined : "o"} />
      ))}
    </div>
  );
}

function clockAt(k: number): string {
  return k >= FILL.length - 1 ? "7:00 PM" : `6:${50 + Math.floor(k / 4.4)} PM`;
}

/**
 * A required chapter meeting filling in as members scan the code at the
 * door. `narrow` is the phone composition.
 */
export function EventsScene({ narrow = false }: { narrow?: boolean }) {
  const [ref, run] = useSeen<HTMLDivElement>();
  const [filled, setFilled] = useState(0);
  const [me, setMe] = useState(false);
  const steps = useMemo(
    () => FILL.map((_, k) => [500 + k * 80, () => setFilled(k + 1)] as [number, () => void]),
    [],
  );
  useSequence(run, steps);

  const on = new Set(FILL.slice(0, filled));
  const here = filled + (me ? 1 : 0);
  const clock = filled === 0 ? "6:50 PM" : clockAt(filled - 1);

  const dots = (
    <div
      className="dg"
      role="img"
      aria-label="Forty-eight members, filling in as they check in"
      style={narrow ? { marginTop: 24 } : undefined}
    >
      {Array.from({ length: SEATS }, (_, i) => {
        if (i === ME) {
          return (
            <i key={i} className={me ? "me on" : "me"}>
              You
            </i>
          );
        }
        if (EXCUSED.has(i)) return <i key={i} className="ex" />;
        return <i key={i} className={on.has(i) ? "on" : undefined} />;
      })}
    </div>
  );
  const counts = (
    <div style={{ display: "flex", gap: narrow ? 30 : 64, marginTop: narrow ? 22 : 30 }}>
      <div>
        <div className="num">{here}</div>
        <div className="vl">here</div>
      </div>
      <div>
        <div className="num">3</div>
        <div className="vl">excused</div>
      </div>
      <div>
        <div className="num">{45 - here}</div>
        <div className="vl">not here yet</div>
      </div>
    </div>
  );
  const checkIn = (
    <button
      type="button"
      className="act"
      style={{ marginTop: narrow ? 22 : 14 }}
      aria-disabled={me ? true : undefined}
      onClick={() => setMe(true)}
    >
      {me ? "You are checked in" : "Check in"}
    </button>
  );
  const head = (
    <>
      <div className="mid" style={{ gap: narrow ? 10 : 12 }}>
        <span className="tg">Required</span>
        <span className="vl" aria-hidden="true">
          {clock}
        </span>
      </div>
      <div className="vh" style={{ marginTop: narrow ? 14 : 20 }}>
        Chapter meeting
      </div>
    </>
  );

  if (narrow) {
    return (
      <div ref={ref} className={run ? "vz run" : "vz"} style={{ padding: 6 }}>
        {head}
        <div className="when">Sunday, November 29 · 7:00 PM</div>
        {dots}
        {counts}
        {checkIn}
      </div>
    );
  }
  return (
    <div ref={ref} className={run ? "vz run" : "vz"}>
      <div style={{ position: "absolute", left: 64, top: 64, width: 440 }}>
        {head}
        <div className="when">
          Sunday, November 29 · 7:00 PM
          <br />
          Chapter room
        </div>
        <div className="mid" style={{ marginTop: 64, gap: 22, alignItems: "flex-end" }}>
          <Qr />
          <div>
            <div className="vl">The code at the door</div>
            {checkIn}
          </div>
        </div>
      </div>
      <div style={{ position: "absolute", left: 632, top: 56 }}>
        {dots}
        {counts}
      </div>
    </div>
  );
}
