"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { dayDividerLabel } from "@repo/chat-core/grouping";
import { rowsInView } from "./rows-in-view";

/** What the floating day reads off a drawn row. */
export interface FloatingDayRow {
  startsDay: boolean;
  row: { message: { created_at: string } };
}

/**
 * Which day the floating label names over a timeline (#6325, #7870), or
 * `null` while none should show: the day of the top row on screen.
 * Nothing floats while that row's own day line (`[data-day-line]` with its
 * index) is wholly on screen: the date is already there, and twice reads
 * as a glitch.
 */
export function floatingDayLabel(
  scroller: HTMLElement,
  rows: readonly FloatingDayRow[],
): string | null {
  const view = scroller.getBoundingClientRect();
  const index = rowsInView(scroller, view)[0]?.index;
  if (index === undefined) return null;
  const entry = rows[index];
  if (!entry) return null;
  if (entry.startsDay) {
    const line = scroller.querySelector(`[data-day-line="${index}"]`);
    if (line && line.getBoundingClientRect().top >= view.top) return null;
  }
  return dayDividerLabel(entry.row.message.created_at) || null;
}

/**
 * Tracks the floating day for the timeline's scroller: hand `scrollerRef`
 * the scroll element and call `measure` from its scroll handler; it is
 * measured once a frame, and again whenever the rows change, as a page of
 * older history landing does.
 */
export function useFloatingDay(rows: readonly FloatingDayRow[]): {
  label: string | null;
  measure: () => void;
  scrollerRef: (element: HTMLElement | null) => void;
} {
  const [label, setLabel] = useState<string | null>(null);
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const rowsRef = useRef(rows);
  const frame = useRef<number | null>(null);
  const scrollerRef = useCallback((next: HTMLElement | null) => {
    setScroller(next);
  }, []);
  const measure = useCallback(() => {
    if (!scroller || frame.current !== null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      setLabel(floatingDayLabel(scroller, rowsRef.current));
    });
  }, [scroller]);
  useEffect(() => {
    rowsRef.current = rows;
    measure();
  }, [rows, measure]);
  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
    },
    [],
  );
  return { label: scroller ? label : null, measure, scrollerRef };
}
