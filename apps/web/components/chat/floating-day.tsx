"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { calendarDayKey, dayDividerLabel } from "@repo/chat-core/grouping";

/**
 * The day of the messages at the top of the screen, floating centred over the
 * thread once that day's divider has scrolled away (#6325): Slack and Discord
 * keep the day pinned at the top of the timeline, iMessage and WhatsApp float a
 * date pill there. The label is the divider's own (`dayDividerLabel`), so the
 * two never disagree.
 *
 * The floating control's neutral recipe, as the New messages pill's: elevated
 * `--popover`, the outlined edge, the divider's 12.5 / 600 caption in
 * `--muted-foreground`. It is a label, not a control, so clicks pass through
 * it, and it is hidden from a screen reader, which reads the day divider.
 */
export function FloatingDay({ label }: { label: string }) {
  return (
    <div
      data-slot="floating-day"
      aria-hidden="true"
      className="pointer-events-none flex h-6 items-center whitespace-nowrap rounded-full border border-border bg-popover px-3 text-caption font-semibold text-muted-foreground"
    >
      {label}
    </div>
  );
}

/**
 * What floats over the top of the thread, stacked: the day, then the New
 * messages pill under it. One column, so the two never sit on each other. It
 * reserves no height, and only its controls take clicks.
 */
export function ThreadTopFloat({ children }: { children: ReactNode }) {
  return (
    <div className="pointer-events-none absolute left-1/2 top-3 z-10 flex -translate-x-1/2 flex-col items-center gap-2 [&>*]:pointer-events-auto [&>[data-slot=floating-day]]:pointer-events-none">
      {children}
    </div>
  );
}

/** The fields the floating day reads off a drawn row. */
export interface FloatingDayRow {
  startsDay: boolean;
  message: { created_at: string };
}

/** The dividers a row can draw above itself; either one names its day. */
const DIVIDER_SELECTOR =
  '[data-slot="day-divider"], [data-slot="new-messages-divider"]';

/** Whether `element`'s own divider is drawn and wholly below the top edge. */
function dividerOnScreen(element: Element, viewTop: number): boolean {
  const divider = element.querySelector<HTMLElement>(DIVIDER_SELECTOR);
  return !!divider && divider.getBoundingClientRect().top >= viewTop;
}

/**
 * Which day the floating label names, or `null` while none should show.
 *
 * The top row is the first with any of it below the scroller's top edge
 * (Virtuoso draws its rows in index order, each carrying `data-index`, its
 * index in `rows`). Nothing floats while that row's own divider is wholly on
 * screen: the date is already there, and twice reads as a glitch.
 *
 * A thread's parent heads the list (`data-slot="timeline-head"`) and is not a
 * row, so while any of it shows, the label names the parent's day
 * (`headCreatedAt`), unless the first reply starts that same day with its
 * divider on screen.
 */
export function floatingDayLabel(
  scroller: HTMLElement,
  rows: readonly FloatingDayRow[],
  headCreatedAt: string | null = null,
): string | null {
  const view = scroller.getBoundingClientRect();
  if (headCreatedAt) {
    const head = scroller.querySelector<HTMLElement>(
      '[data-slot="timeline-head"]',
    );
    const box = head?.getBoundingClientRect();
    if (box && box.height > 0 && box.bottom > view.top) {
      const first = scroller.querySelector('[data-index="0"]');
      const sameDay =
        rows[0]?.startsDay &&
        calendarDayKey(rows[0].message.created_at) ===
          calendarDayKey(headCreatedAt);
      if (sameDay && first && dividerOnScreen(first, view.top)) return null;
      return dayDividerLabel(headCreatedAt) || null;
    }
  }
  let top: HTMLElement | null = null;
  for (const item of scroller.querySelectorAll<HTMLElement>("[data-index]")) {
    const box = item.getBoundingClientRect();
    if (box.height > 0 && box.bottom > view.top) {
      top = item;
      break;
    }
  }
  if (!top) return null;
  const entry = rows[Number(top.dataset.index)];
  if (!entry) return null;
  if (entry.startsDay && dividerOnScreen(top, view.top)) return null;
  return dayDividerLabel(entry.message.created_at) || null;
}

/**
 * Tracks the floating day for a scroller: hand `scrollerRef` the list's
 * scroll element, and read `label`. `headCreatedAt` is when the message
 * heading the list was sent, for a thread's parent. Measured on scroll (once a frame) and
 * whenever the rows change, as a page of older history landing does.
 */
export function useFloatingDay(
  rows: readonly FloatingDayRow[],
  headCreatedAt: string | null = null,
): {
  label: string | null;
  scrollerRef: (element: HTMLElement | null) => void;
} {
  const [label, setLabel] = useState<string | null>(null);
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const inputs = useRef({ rows, headCreatedAt });
  const frame = useRef<number | null>(null);

  // Stable, as Virtuoso's `scrollerRef` needs: a new callback is called again.
  const scrollerRef = useCallback((next: HTMLElement | null) => {
    setScroller(next);
  }, []);

  useEffect(() => {
    inputs.current = { rows, headCreatedAt };
    if (!scroller) return;
    const measure = () => {
      if (frame.current !== null) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        const { rows: current, headCreatedAt: head } = inputs.current;
        setLabel(floatingDayLabel(scroller, current, head));
      });
    };
    measure();
    scroller.addEventListener("scroll", measure, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", measure);
      if (frame.current !== null) {
        cancelAnimationFrame(frame.current);
        frame.current = null;
      }
    };
  }, [rows, headCreatedAt, scroller]);

  return { label: scroller ? label : null, scrollerRef };
}
