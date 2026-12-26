"use client";

import { useSeen } from "./motion";
import styles from "./room.module.css";

/** The rooms you walk through on Home, top to bottom. */
export type RoomName =
  "channels" | "meeting" | "tasks" | "answers" | "access" | "suggestions";

/**
 * One full-width room: its own paint, its own floor, and a lamp that comes on
 * the first time you reach it (`data-lit`). `name` is for the rooms on Home,
 * which the little building in the nav follows.
 */
export function Room({
  name,
  className,
  labelledBy,
  children,
}: {
  name?: RoomName;
  className?: string;
  labelledBy: string;
  children: React.ReactNode;
}) {
  const [ref, lit] = useSeen<HTMLElement>();
  return (
    <section
      ref={ref}
      className={`${styles.room} ${className ?? ""}`}
      data-room={name}
      data-lit={lit || undefined}
      aria-labelledby={labelledBy}
    >
      {children}
    </section>
  );
}

/** Marks what is inside as lit once it has been on screen. With nothing inside, it marks a place on the page. */
export function LitOnceSeen({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  const [ref, lit] = useSeen<HTMLDivElement>();
  return (
    <div ref={ref} className={className} data-lit={lit || undefined}>
      {children}
    </div>
  );
}
