"use client";

import { useMemo, useState } from "react";
import { captureLandingCta } from "../../lib/posthog/client";
import { PEOPLE, Who } from "../site/who";
import { useSeen, useSequence } from "./motion";

/** The app's three marks, in its order (`packages/hooks/src/take-attendance-page.ts`). */
const MARKS = [
  { mark: "here", label: "Here", tone: "ok" },
  { mark: "late", label: "Late", tone: undefined },
  { mark: "excused", label: "Excused", tone: undefined },
] as const;
type Mark = (typeof MARKS)[number]["mark"];

/** The 48 members: 3 already excused, and the 4 on the list a visitor can mark. */
const SEATS = 48;
const EXCUSED = new Set([11, 26, 40]);
const LISTED = [
  { person: PEOPLE.jordan, seat: 21 },
  { person: PEOPLE.tess, seat: 29 },
  { person: PEOPLE.maya, seat: 36 },
  { person: PEOPLE.elias, seat: 6 },
] as const;
const LISTED_SEATS = new Set<number>(LISTED.map((l) => l.seat));
const FREE = Array.from({ length: SEATS }, (_, i) => i).filter(
  (i) => !EXCUSED.has(i) && !LISTED_SEATS.has(i),
);
/** The order the rest are marked in, spread across the room. */
const FILL = FREE.map((_, k) => FREE[(k * 19) % FREE.length]!);

/**
 * Whoever runs a required meeting marking each person here, late or excused.
 * Members don't check themselves in, so nothing here may show them doing it
 * (`spec/behavior/events.md` § Check-In). `narrow` is the phone composition.
 */
export function EventsScene({ narrow = false }: { narrow?: boolean }) {
  const [ref, run] = useSeen<HTMLDivElement>();
  const [filled, setFilled] = useState(0);
  const [marks, setMarks] = useState<Partial<Record<number, Mark>>>({});
  const steps = useMemo(
    () => [
      [500, () => setMarks((m) => ({ [LISTED[0].seat]: "here", ...m }))] as [
        number,
        () => void,
      ],
      ...FILL.map(
        (_, k) =>
          [800 + k * 80, () => setFilled(k + 1)] as [number, () => void],
      ),
    ],
    [],
  );
  useSequence(run, steps);

  const seats = new Map<number, Mark>([
    ...[...EXCUSED].map((seat) => [seat, "excused"] as const),
    ...FILL.slice(0, filled).map((seat) => [seat, "here"] as const),
    ...LISTED.flatMap(({ seat }) => {
      const mark = marks[seat];
      return mark ? [[seat, mark] as const] : [];
    }),
  ]);
  const count = (mark: Mark) =>
    [...seats.values()].filter((m) => m === mark).length;

  const dots = (
    <div
      className="dg"
      role="img"
      aria-label="Forty-eight members, filling in as each one is marked"
      style={narrow ? { marginTop: 24 } : undefined}
    >
      {Array.from({ length: SEATS }, (_, i) => {
        const mark = seats.get(i);
        return (
          <i
            key={i}
            className={mark === "excused" ? "ex" : mark ? "on" : undefined}
          />
        );
      })}
    </div>
  );
  const counts = (
    <div className="counts">
      {(
        [
          ["here", count("here")],
          ["late", count("late")],
          ["excused", count("excused")],
          ["not marked", SEATS - seats.size],
        ] as const
      ).map(([what, n]) => (
        <div key={what}>
          <div className="num">{n}</div>
          <div className="vl">{what}</div>
        </div>
      ))}
    </div>
  );
  const list = (
    <div className="roll" style={{ marginTop: narrow ? 22 : 48 }}>
      {LISTED.map(({ person, seat }) => (
        <div key={seat}>
          <Who person={person} />
          <span className="who-name">{person.name}</span>
          <div
            className="marks"
            role="group"
            aria-label={`${person.name}'s attendance`}
          >
            {MARKS.map(({ mark, label, tone }) => (
              <button
                key={mark}
                type="button"
                data-tone={tone}
                aria-pressed={marks[seat] === mark}
                // As in the app, pressing the mark somebody has takes it back.
                onClick={() => {
                  captureLandingCta("mark-attendance", "scene");
                  setMarks((m) => ({
                    ...m,
                    [seat]: m[seat] === mark ? undefined : mark,
                  }));
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
  const head = (
    <>
      <span className="tg">Required</span>
      <div className="vh" style={{ marginTop: narrow ? 14 : 20 }}>
        Weekly meeting
      </div>
    </>
  );

  if (narrow) {
    return (
      <div ref={ref} className={run ? "vz run" : "vz"} style={{ padding: 6 }}>
        {head}
        <div className="when">Sunday, November 29 · 7:00 PM</div>
        {list}
        {dots}
        {counts}
      </div>
    );
  }
  return (
    <div ref={ref} className={run ? "vz run" : "vz"}>
      <div style={{ position: "absolute", left: 64, top: 64, width: 460 }}>
        {head}
        <div className="when">
          Sunday, November 29 · 7:00 PM
          <br />
          Chapter room
        </div>
        {list}
      </div>
      <div style={{ position: "absolute", left: 632, top: 56 }}>
        {dots}
        {counts}
      </div>
    </div>
  );
}
