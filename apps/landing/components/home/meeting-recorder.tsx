"use client";

import { ChevronLeft, Ellipsis, Pause, Pencil, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { prefersStill } from "../scenes/motion";
import styles from "./meeting-recorder.module.css";
import { PhoneFrame } from "../building/phone-frame";

const LABEL =
  "A phone recording the meeting in Frapp. It says 24 of 26 are here and that it's recording, with the notes somebody typed so far and a recorder at the bottom that shows the time and the sound.";

const NOTES = [
  ["7:06 PM", "Riverhouse or the hotel"],
  ["7:14 PM", "19 to 3, Riverhouse"],
  ["7:17 PM", "Sam is on buses"],
  ["7:22 PM", "City wants the 5K route by February 1"],
] as const;

/** 24:06, how far in the recording is when you first see it. */
const STARTED_AT = 24 * 60 + 6;
const LEVELS = [
  0.2, 0.5, 0.9, 0.6, 0.3, 0.7, 1, 0.8, 0.4, 0.15, 0.5, 0.85, 0.6, 0.95, 0.45,
  0.25, 0.7, 0.55,
];
const TICKS_A_SECOND = 6;

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/** The next bar: speech swells and dips, with a little noise on top. */
const nextLevel = (tick: number, noise: number) =>
  Math.min(
    1,
    Math.max(0.06, (Math.sin(tick * 0.23) * 0.3 + 0.5) * (0.35 + noise)),
  );

/** The recorder's clock and sound, running only while they are on screen. */
function useRecording() {
  const ref = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  const [sound, setSound] = useState({ tick: 0, levels: LEVELS });
  useEffect(() => {
    if (!ref.current || prefersStill() || !("IntersectionObserver" in window))
      return;
    const io = new IntersectionObserver((entries) =>
      setLive(entries.at(-1)?.isIntersecting ?? false),
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => {
      const noise = Math.random();
      setSound(({ tick, levels }) => ({
        tick: tick + 1,
        levels: [...levels.slice(1), nextLevel(tick + 1, noise)],
      }));
    }, 1000 / TICKS_A_SECOND);
    return () => window.clearInterval(timer);
  }, [live]);
  return {
    ref,
    live,
    levels: sound.levels,
    time: clock(STARTED_AT + Math.floor(sound.tick / TICKS_A_SECOND)),
  };
}

/** The app's recorder (`apps/mobile/frapp/minutes/recorder-bar.tsx`), pulled out of the phone so it can be read. */
function RecorderBar() {
  const { ref, live, levels, time } = useRecording();
  return (
    <div
      ref={ref}
      className={styles.bar}
      data-live={live || undefined}
      aria-hidden="true"
      data-pipe="recorder"
    >
      <span className={styles.dot} />
      <b>{time}</b>
      <span className={styles.levels}>
        {levels.map((level, i) => (
          <i
            key={i}
            style={{ "--level": level.toFixed(2) } as React.CSSProperties}
          />
        ))}
      </span>
      <span className={styles.control}>
        <Pencil strokeWidth={1.75} />
      </span>
      <span className={styles.control}>
        <Pause strokeWidth={1.75} />
      </span>
    </div>
  );
}

/**
 * Frapp's own page for a meeting that is on
 * (`apps/mobile/frapp/events/event-page.tsx`), at the app's sizes, while an
 * officer records it.
 */
export function MeetingRecorder() {
  return (
    <div className={styles.recorder}>
      <PhoneFrame time="7:24" label={LABEL} className={styles.phone}>
        <div className={styles.page}>
          <div className={styles.header}>
            <span>
              <ChevronLeft strokeWidth={1.75} />
            </span>
            <span>
              <Ellipsis strokeWidth={1.75} />
            </span>
          </div>
          <p className={styles.kind}>Meeting</p>
          <p className={styles.title}>Weekly meeting</p>
          <p className={styles.when}>
            <em>Now</em> · Today, Sunday, November 15 ·
            7:00&nbsp;–&nbsp;8:00&nbsp;PM
          </p>
          <p className={`${styles.when} ${styles.here}`}>
            24 of 26 here · Until 8:00 PM · 2 excused<span>Recording</span>
          </p>
          <p className={styles.where}>Student union</p>
          <div className={styles.tabs}>
            <span>
              Agenda <small>3</small>
            </span>
            <span data-on>Notes</span>
            <span>People</span>
          </div>
          <div className={styles.notes}>
            {NOTES.map(([at, note]) => (
              <p key={at}>
                <b>{at}</b>
                {note}
              </p>
            ))}
          </div>
          <span className={styles.add}>
            <Plus strokeWidth={1.75} />
            Add a note
          </span>
        </div>
      </PhoneFrame>
      <RecorderBar />
    </div>
  );
}
