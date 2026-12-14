"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";

import { gesture } from "@repo/theme/tokens";
import { SORTABLE_WORDS } from "@repo/validation";

/**
 * Drag to reorder a short vertical list (an event's agenda, #5561 follow-up;
 * Paul 2026-11-19: "who thought arrows to move agenda items around was
 * smart?"). The row is picked up by its grip, follows the pointer, and the
 * rows it passes slide out of its way, the way Notion's and Linear's lists
 * and Apple Reminders reorder. Dropping it calls `onMove(from, to)` once.
 *
 * The grip is also the keyboard's way in: focused, the up and down arrows
 * move its row one place, so the list never needs arrow buttons on every row
 * to be reachable without a mouse. Focus follows the moved row (React
 * re-inserts a moved row's node on some moves, which blurs it, as
 * `reorder-list.tsx` found), and each move is announced as "Alpha, 2 of 5"
 * through `announcement`, which the caller puts in a polite live region.
 *
 * No library: a list this short (30 at most) measures its rows once when a
 * drag starts, and every move after that is arithmetic on those rects.
 *
 * The new tree's `Sortable` (`sortable.tsx`) draws it; today's agenda and
 * rush stages read it from here too, one copy until the sweep (#7283 moved
 * it out of `components/shared/`). The new tree slides the rows with its own
 * motion token and names the grip with its words, so `titled` (the
 * browser's tooltip on the grip) and `transition` are today's app's.
 */
export function useSortableList({
  count,
  onMove,
  disabled = false,
  titled = false,
  transition,
}: {
  count: number;
  onMove: (from: number, to: number) => void;
  disabled?: boolean;
  /** Put `SORTABLE_WORDS.hint` on the grip as the browser's tooltip. */
  titled?: boolean;
  /** How a passed row slides, as a CSS `transition`; none when left out. */
  transition?: string;
}) {
  const rows = useRef<(HTMLElement | null)[]>([]);
  const session = useRef<{
    from: number;
    startY: number;
    mids: number[];
    shift: number;
    pointerId: number;
    label: string;
  } | null>(null);
  const [drag, setDrag] = useState<{
    from: number;
    to: number;
    dy: number;
    shift: number;
  } | null>(null);

  const rowRef = useCallback(
    (index: number) => (element: HTMLElement | null) => {
      rows.current[index] = element;
    },
    [],
  );

  // The drop target as last drawn, read on release.
  const target = useRef<number | null>(null);
  // The row whose grip takes focus back once the list has redrawn.
  const refocus = useRef<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  useEffect(() => {
    const index = refocus.current;
    if (index === null) return;
    refocus.current = null;
    rows.current[index]
      ?.querySelector<HTMLElement>("[data-sortable-grip]")
      ?.focus();
  });

  // A press on a row that moves no further than this is a click (#7833
  // follow-up; Paul, 2026-12-14).
  const pressed = useRef<{
    index: number;
    label: string;
    x: number;
    y: number;
    pointerId: number;
  } | null>(null);
  // The click a drag ends with, which mustn't open the row.
  const swallowClick = useRef(false);
  // A press let go off the rows never reaches them: forget it there, so a
  // later drag that sweeps into a row can't pick up the old one.
  useEffect(() => {
    const forget = () => {
      pressed.current = null;
    };
    window.addEventListener("pointerup", forget);
    window.addEventListener("pointercancel", forget);
    return () => {
      window.removeEventListener("pointerup", forget);
      window.removeEventListener("pointercancel", forget);
    };
  }, []);

  const moveTo = (from: number, to: number, label: string) => {
    onMove(from, to);
    setAnnouncement(SORTABLE_WORDS.movedTo(label, to + 1, count));
  };

  const end = (commit: boolean) => {
    const current = session.current;
    const to = target.current;
    session.current = null;
    target.current = null;
    setDrag(null);
    // The click a drag ends with comes straight after its release; one
    // that lands outside the row mustn't leave the next click swallowed.
    if (swallowClick.current) {
      setTimeout(() => {
        swallowClick.current = false;
      }, 0);
    }
    if (commit && current && to !== null && to !== current.from) {
      moveTo(current.from, to, current.label);
    }
  };

  /** Picks row `index` up; false when it isn't drawn. */
  function begin(
    index: number,
    label: string,
    startY: number,
    pointerId: number,
  ): boolean {
    const rects = rows.current
      .slice(0, count)
      .map((row) => row?.getBoundingClientRect() ?? null);
    const own = rects[index];
    if (!own) return false;
    const next = rects[index + 1] ?? null;
    const prev = rects[index - 1] ?? null;
    const gap = next ? next.top - own.bottom : prev ? own.top - prev.bottom : 0;
    session.current = {
      from: index,
      startY,
      mids: rects.map((rect) => (rect ? rect.top + rect.height / 2 : 0)),
      shift: own.height + Math.max(0, gap),
      pointerId,
      label,
    };
    target.current = index;
    setDrag({
      from: index,
      to: index,
      dy: 0,
      shift: own.height + Math.max(0, gap),
    });
    return true;
  }

  /** The held row follows the pointer, and the rows it passes make way. */
  function follow(event: PointerEvent<HTMLElement>) {
    const current = session.current;
    if (!current || event.pointerId !== current.pointerId) return;
    const dy = event.clientY - current.startY;
    const centre = (current.mids[current.from] ?? 0) + dy;
    let to = current.from;
    current.mids.forEach((mid, i) => {
      if (i > current.from && centre > mid) to = Math.max(to, i);
      if (i < current.from && centre < mid) to = Math.min(to, i);
    });
    target.current = to;
    setDrag({ from: current.from, to, dy, shift: current.shift });
  }

  /**
   * Drag row `index` by the row itself, as Discord's and Slack's sidebars
   * move a channel: a press that travels past a few pixels picks it up, and
   * one that doesn't stays a click. For a mouse only: a finger or a pen
   * would scroll the list from under the row, so on a touch screen the grip
   * (`handleProps`) is what they drag by, and the keyboard's way in too.
   */
  function rowDragProps(index: number, label: string) {
    return {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (disabled || event.button !== 0 || event.pointerType !== "mouse")
          return;
        swallowClick.current = false;
        pressed.current = {
          index,
          label,
          x: event.clientX,
          y: event.clientY,
          pointerId: event.pointerId,
        };
      },
      onPointerMove: (event: PointerEvent<HTMLElement>) => {
        if (event.pointerType !== "mouse") return;
        // With the button up, a pass over the row is only a hover: a press
        // let go elsewhere is over, and a drag whose row went away mid-way
        // (moved or deleted by someone else) drops where it started.
        if ((event.buttons & 1) === 0) {
          pressed.current = null;
          if (session.current) end(false);
          return;
        }
        const press = pressed.current;
        if (press && event.pointerId === press.pointerId) {
          const far =
            Math.hypot(event.clientX - press.x, event.clientY - press.y) >
            gesture.drag;
          if (!far) return;
          pressed.current = null;
          if (!begin(press.index, press.label, press.y, press.pointerId))
            return;
          swallowClick.current = true;
          event.currentTarget.setPointerCapture?.(event.pointerId);
        }
        follow(event);
      },
      onPointerUp: () => {
        pressed.current = null;
        if (session.current) end(true);
      },
      onPointerCancel: () => {
        pressed.current = null;
        if (session.current) end(false);
      },
      onLostPointerCapture: () => {
        if (session.current) end(true);
      },
      onClickCapture: (event: MouseEvent<HTMLElement>) => {
        if (!swallowClick.current) return;
        swallowClick.current = false;
        event.preventDefault();
        event.stopPropagation();
      },
    };
  }

  function handleProps(index: number, label: string) {
    return {
      "aria-label": SORTABLE_WORDS.reorder(label),
      "aria-keyshortcuts": "ArrowUp ArrowDown",
      ...(titled ? { title: SORTABLE_WORDS.hint } : {}),
      "data-sortable-grip": "",
      disabled,
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (disabled || event.button !== 0) return;
        if (!begin(index, label, event.clientY, event.pointerId)) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture?.(event.pointerId);
      },
      onPointerMove: follow,
      onPointerUp: () => end(true),
      onPointerCancel: () => end(false),
      onLostPointerCapture: () => {
        if (session.current) end(true);
      },
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        if (disabled) return;
        if (event.key === "ArrowUp" && index > 0) {
          event.preventDefault();
          refocus.current = index - 1;
          moveTo(index, index - 1, label);
        } else if (event.key === "ArrowDown" && index < count - 1) {
          event.preventDefault();
          refocus.current = index + 1;
          moveTo(index, index + 1, label);
        } else if (event.key === "Escape" && session.current) {
          end(false);
        }
      },
    };
  }

  /** Where row `index` draws while a drag is under way. */
  function rowStyle(index: number): CSSProperties | undefined {
    if (!drag) return undefined;
    if (index === drag.from) {
      return {
        transform: `translateY(${drag.dy}px)`,
        position: "relative",
        zIndex: 10,
      };
    }
    let offset = 0;
    if (drag.to > drag.from && index > drag.from && index <= drag.to) {
      offset = -drag.shift;
    } else if (drag.to < drag.from && index < drag.from && index >= drag.to) {
      offset = drag.shift;
    }
    return {
      transform: offset ? `translateY(${offset}px)` : undefined,
      transition,
    };
  }

  return {
    rowRef,
    handleProps,
    rowDragProps,
    rowStyle,
    /** The index being dragged, or `null`. */
    dragging: drag?.from ?? null,
    /** The last move, said for a screen reader ("Alpha, 2 of 5"). */
    announcement,
  };
}
