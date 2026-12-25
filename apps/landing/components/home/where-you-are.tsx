"use client";

import { useEffect, useState } from "react";
import { WINDOWS } from "./campus-building";
import styles from "./where-you-are.module.css";

/**
 * The building again, small, beside the name in the nav: the window of the
 * room in the middle of the screen is lit. Outside the rooms it goes away.
 */
export function WhereYouAre() {
  const [room, setRoom] = useState<string | null>(null);
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const middle = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const name = (entry.target as HTMLElement).dataset.room ?? null;
          setRoom((now) =>
            entry.isIntersecting ? name : now === name ? null : now,
          );
        }
      },
      { rootMargin: "-50% 0px -50% 0px" },
    );
    document
      .querySelectorAll("[data-room]")
      .forEach((el) => middle.observe(el));
    return () => middle.disconnect();
  }, []);
  return (
    <svg
      className={styles.mark}
      data-in-a-room={room !== null || undefined}
      viewBox="0 0 1000 640"
      aria-hidden="true"
    >
      <rect x="60" y="58" width="880" height="552" rx="26" fill="#3a3150" />
      <rect x="36" y="36" width="928" height="46" rx="16" fill="#8b7db0" />
      {WINDOWS.map((w) => (
        <rect
          key={w.room}
          className={styles.window}
          data-here={w.room === room || undefined}
          x={w.x}
          // The top row sits a little lower here, clear of the thick roof.
          y={w.y < 100 ? w.y + 16 : w.y}
          width={w.width}
          height={w.height}
          rx="14"
        />
      ))}
      <rect x="100" y="452" width="130" height="158" rx="10" fill="#d99c2c" />
    </svg>
  );
}
