"use client";

import { Pause, Pencil } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { prefersStill } from "../scenes/motion";
import styles from "./recorder-bar.module.css";

/** 24:06, how far in the recording is when you first see it. */
const STARTED_AT = 24 * 60 + 6;
const LEVELS = [
  0.2, 0.5, 0.9, 0.6, 0.3, 0.7, 1, 0.8, 0.4, 0.15, 0.5, 0.85, 0.6, 0.95, 0.45,
  0.25, 0.7, 0.55,
];
/** Twice over, which is more bars than the widest one has room for. */
const TO_START = { tick: 0, levels: [...LEVELS, ...LEVELS] };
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
  const [sound, setSound] = useState(TO_START);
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

/**
 * The app's recorder (`apps/mobile/frapp/minutes/recorder-bar.tsx`), out on its
 * own where it can be read. `className` places it and says how big it is
 * (`recorder-bar.module.css`).
 */
export function RecorderBar({
  className,
  label,
}: {
  className?: string;
  /** What it is, where nothing beside it says so. */
  label?: string;
}) {
  const { ref, live, levels, time } = useRecording();
  return (
    <div
      ref={ref}
      className={`${styles.bar} ${className ?? ""}`}
      data-live={live || undefined}
      data-pipe="recorder"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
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
