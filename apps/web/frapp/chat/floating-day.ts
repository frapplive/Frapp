"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { dayDividerLabel } from "@repo/chat-core/grouping";

/** What the floating day reads off a drawn row. */
export interface FloatingDayRow {
  startsDay: boolean;
  row: { message: { created_at: string } };
}

/**
 * Which day the floating label names over a timeline (#6325, #7870), or
 * `null` while none should show: the day of the top row on screen, the
 * first `[data-row-index]` with any of it below the scroller's top edge.
 * Nothing floats while that row's own day line (`[data-day-line]` with its
 * index) is wholly on screen: the date is already there, and twice reads
 * as a glitch. Today's rule (`components/chat/floating-day.tsx`), read off
 * the new timeline's rows.
 */
export function floatingDayLabel(
  scroller: HTMLElement,
  rows: readonly FloatingDayRow[],
): string | null {
  const view = scroller.getBoundingClientRect();
  let top: HTMLElement | null = null;
  for (const item of scroller.querySelectorAll<HTMLElement>(
    "[data-row-index]",
  )) {
    const box = item.getBoundingClientRect();
    if (box.height > 0 && box.bottom > view.top) {
      top = item;
      break;
    }
  }
  if (!top) return null;
  const index = Number(top.dataset.rowIndex);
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
