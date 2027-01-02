"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";

import { captureUiEvent } from "@repo/observability/identified-posthog";
import { gesture, layer, motion } from "@repo/theme/tokens";
import { SORTABLE_WORDS } from "@repo/validation";
import { usePrefersReducedMotion } from "../reduced-motion/reduced-motion.web";
import { scrollerOf } from "../scroll-within/scroll-within.web";
import {
  dropPlace,
  edgeScroll,
  groupsOf,
  heldGroup,
  heldOffset,
  landingRange,
  NO_EDGE,
  placeOf,
  slideOf,
  type DragGroup,
  type DragRow,
  type EdgeHold,
  type RowBoxes,
} from "./drag-list.model";
import { drawnRows, settleRows, type DrawnRows } from "./drag-settle.web";

/** A row being dragged: lifted over the others. */
export const HELD_ROW_CLASS = "fr:cursor-grabbing fr:bg-held fr:shadow-float";
/** A row making room for one dragged past it. */
export const SLIDING_ROW_CLASS =
  "fr:transition-transform fr:duration-micro fr:motion-reduce:transition-none";
/** A drag grip's look; each list places it. */
export const GRIP_CLASS =
  "fr:grid fr:w-6 fr:cursor-grab fr:touch-none fr:place-items-center fr:rounded-chip fr:border-0 fr:bg-transparent fr:p-0 fr:hover:text-text-muted fr:active:cursor-grabbing fr:aria-disabled:cursor-default";

/** What is held, from the press that picked it up until it is let go. */
type Held = {
  from: number;
  /** Where it would land now. */
  to: number;
  label: string;
  what: "row" | "group";
  pointerId: number;
  /** The rows as they were then: a list that changed since lets go. */
  order: string;
  boxes: RowBoxes;
  /** Where the pointer picked it up, and where it is. */
  startY: number;
  y: number;
  /** The box that scrolls under it, and how far it was scrolled. */
  scroller: HTMLElement | null;
  startScroll: number;
  edge: EdgeHold;
  /** Stops what runs while it is held. */
  stop: () => void;
};

/** What is drawn of it. */
type Drag = {
  from: number;
  to: number;
  dy: number;
  order: string;
  boxes: RowBoxes;
  /** Let go on a new place, and drawn there until the list redraws. */
  dropped: boolean;
};

/** A list that refuses a move says so; any other answer is a move made. */
type Moves = (from: number, to: number) => boolean | void;

/**
 * Drag to reorder a list. The row is picked up by its grip or by itself,
 * follows the pointer, and the rows it passes slide out of its way. Dropping
 * it calls `onMove(from, to)` once. Held near the edge of what scrolls, the
 * list scrolls under it. Escape puts it back.
 *
 * Under a heading that moves (`DragRow.head`), the rows go with it: while it
 * is held they fold away and only the heading follows the pointer, the other
 * groups stay as they are and make room between them, and dropping it calls
 * `onMoveGroup(from, place)`, its place among the headings that move.
 *
 * The grip is also the keyboard's way in: focused, the up and down arrows
 * move its row, or its group, one place, so the list never needs arrow
 * buttons on every row to be reachable without a mouse. Focus follows the
 * moved row, and each move is announced as "Alpha, 2 of 5" through
 * `announcement`, which the caller puts in a polite live region.
 *
 * Its rows are measured once, as a drag starts. A list that changes while a
 * row is held (someone else moved one) lets it go and saves nothing: the
 * place it was held over is no longer there.
 */
export function useDragList({
  list,
  rows,
  onMove,
  onMoveGroup,
  disabled = false,
}: {
  /** The list's name as its drags are recorded: wording fixed in code. */
  list: string;
  /** The rows, in the order drawn. */
  rows: readonly DragRow[];
  onMove: Moves;
  onMoveGroup?: Moves;
  disabled?: boolean;
}) {
  const elements = useRef<(HTMLElement | null)[]>([]);
  const held = useRef<Held | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const still = usePrefersReducedMotion();
  const order = rows.map((row) => row.key).join("\n");
  const groups = onMoveGroup ? groupsOf(rows) : NO_GROUPS;
  const groupCount = groups.filter((group) => group.moves).length;
  // A list that changed under the drag has let it go (`Held.order`).
  const shown =
    drag && drag.order === order && (drag.dropped || !disabled) ? drag : null;
  if (drag && !shown) setDrag(null);

  const rowRef = useCallback(
    (index: number) => (element: HTMLElement | null) => {
      elements.current[index] = element;
    },
    [],
  );
  const drawn = () =>
    rows.map((row, index) => [row.key, elements.current[index]!] as const);

  // Each row slides to its place from where it was, once the list has redrawn.
  const landing = useRef<{
    was: DrawnRows;
    scroller: HTMLElement | null;
    scrollTop: number;
    /** The group dropped, by its heading's key. */
    group: string | null;
  } | null>(null);
  const waits = useRef(0);
  const settling = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const landed = landing.current;
    if (!landed || drag) return;
    landing.current = null;
    clearTimeout(waits.current);
    const { scroller, was } = landed;
    // The rows are in another order, and the list stays where it was.
    if (scroller) scroller.scrollTop = landed.scrollTop;
    keepInPlace(scroller, false);
    settling.current = settleRows(drawn(), was, {
      scroller,
      still,
      group:
        groups.find((group) => rows[group.head]!.key === landed.group) ?? null,
    });
  });
  useEffect(
    () => () => {
      const current = held.current;
      current?.stop();
      keepInPlace(current?.scroller, false);
      clearTimeout(waits.current);
    },
    [],
  );

  // The row whose grip takes focus back once the list is in its new order, if
  // the move cost it its focus: React puts a moved row's node back, which
  // blurs it, and a row under another heading is a new one.
  const refocus = useRef<{ key: string; order: string } | null>(null);
  useEffect(() => {
    const kept = refocus.current;
    if (!kept || kept.order === order) return;
    refocus.current = null;
    const focused = document.activeElement;
    if (focused && focused !== document.body) return;
    elements.current[rows.findIndex((row) => row.key === kept.key)]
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
  // The click a drag ends with, which mustn't open the row. It comes straight
  // after the release, so the next one is the member's own.
  const swallowClick = useRef(false);
  // A press let go off the rows never reaches them: forget it there, so a
  // later drag that sweeps into a row can't pick up the old one.
  useEffect(() => {
    const forget = () => {
      pressed.current = null;
      if (swallowClick.current) {
        setTimeout(() => {
          swallowClick.current = false;
        }, 0);
      }
    };
    window.addEventListener("pointerup", forget);
    window.addEventListener("pointercancel", forget);
    return () => {
      window.removeEventListener("pointerup", forget);
      window.removeEventListener("pointercancel", forget);
    };
  }, []);

  /** Moves row `from`, or its group, and says so; false when the list refuses. */
  function moveTo(
    from: number,
    to: number,
    label: string,
    how: "drag" | "keys",
  ): boolean {
    const what = whatIs(from);
    const group = what === "group";
    const moved =
      (group ? onMoveGroup?.(from, to) : onMove(from, to)) !== false;
    record(what, how, moved ? "moved" : "refused");
    if (moved) {
      setAnnouncement(
        SORTABLE_WORDS.movedTo(label, to + 1, group ? groupCount : rows.length),
      );
    }
    return moved;
  }

  function whatIs(index: number): Held["what"] {
    return heldGroup(groups, index) < 0 ? "row" : "group";
  }

  function record(what: Held["what"], how: string, outcome: string) {
    captureUiEvent("reorder-ended", { list, what, how, outcome });
  }

  /** Lets go of what is held: on its new place, or put back. */
  function end(commit: boolean) {
    const current = held.current;
    if (!current) return;
    held.current = null;
    current.stop();
    const { from, to, label, what, scroller } = current;
    if (current.order !== order) {
      keepInPlace(scroller, false);
      record(what, "drag", "list-changed");
      setDrag(null);
      return;
    }
    const group = groups[heldGroup(groups, from)];
    landing.current = {
      was: drawnRows(drawn(), (index) => isFolded(group, index)),
      scroller,
      scrollTop: scroller?.scrollTop ?? 0,
      group: group ? rows[from]!.key : null,
    };
    if (!commit || to === placeOf(groups, from)) {
      record(what, "drag", commit ? "same-place" : "cancelled");
      setDrag(null);
      return;
    }
    // It stays where it was let go until the list redraws in its new order,
    // so no row flashes at its old place first.
    setDrag((now) => now && { ...now, dropped: true });
    if (!moveTo(from, to, label, "drag")) {
      setDrag(null);
      return;
    }
    waits.current = window.setTimeout(
      () => setDrag(null),
      motion.micro.duration,
    );
  }

  /** Picks row `index` up; false when it isn't drawn, or one is held. */
  function begin(
    index: number,
    label: string,
    startY: number,
    pointerId: number,
  ): boolean {
    const element = elements.current[index];
    if (held.current || drag || !element) return false;
    settling.current();
    const scroller = scrollerOf(element);
    keepInPlace(scroller, true);
    held.current = {
      from: index,
      to: placeOf(groups, index),
      label,
      what: whatIs(index),
      pointerId,
      order,
      boxes: rows.map((_, at) => {
        const rect = elements.current[at]?.getBoundingClientRect();
        return rect && { y: rect.top, h: rect.height };
      }),
      startY,
      y: startY,
      scroller,
      startScroll: scroller?.scrollTop ?? 0,
      edge: NO_EDGE,
      stop: whileHeld({
        onEscape: () => latest.current.end(false),
        onFrame: (ms) => latest.current.creep(ms),
      }),
    };
    follow(startY);
    return true;
  }

  /** What is held follows the pointer, and what it passes makes way. */
  function follow(y: number) {
    const current = held.current;
    if (!current) return;
    if (disabled || current.order !== order) return end(false);
    const { from, boxes, startY, scroller, startScroll } = current;
    const scrolled = scroller ? scroller.scrollTop - startScroll : 0;
    const dy = heldOffset(boxes, groups, from, y - startY + scrolled);
    const to = dropPlace(boxes, groups, from, dy);
    current.y = y;
    current.to = to;
    setDrag({ from, to, dy, order, boxes, dropped: false });
  }

  /** Near an edge of what scrolls, what is held takes the list with it. */
  function creep(ms: number) {
    const current = held.current;
    if (!current?.scroller) return;
    const { from, boxes, y, startY, scroller, startScroll } = current;
    const { first, last } = landingRange(boxes, groups, from);
    const at = scroller.scrollTop;
    const scrolled = at - startScroll;
    const { edge, by } = edgeScroll(current.edge, ms, {
      at: y,
      from: startY,
      view: scroller.getBoundingClientRect(),
      places: {
        top: first - scrolled,
        bottom: last + (boxes[from]?.h ?? 0) - scrolled,
      },
    });
    current.edge = edge;
    scroller.scrollTop = at + by;
    if (scroller.scrollTop !== at) follow(y);
  }

  // What runs while a row is held calls the newest of these.
  const latest = useRef({ end, creep });
  useLayoutEffect(() => {
    latest.current = { end, creep };
  });

  const onPointer = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerId === held.current?.pointerId) follow(event.clientY);
  };

  /**
   * Drag row `index` by the row itself: a press that travels past a few
   * pixels picks it up, and one that doesn't stays a click. For a mouse only:
   * a finger or a pen would scroll the list from under the row, so on a touch
   * screen the grip (`handleProps`) is what they drag by, and the keyboard's
   * way in too.
   */
  function rowDragProps(index: number, label: string) {
    return {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        // A Mac's Ctrl and click is a right click.
        if (disabled || event.button !== 0 || event.ctrlKey) return;
        if (event.pointerType !== "mouse") return;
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
          end(false);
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
        onPointer(event);
      },
      onPointerUp: () => {
        pressed.current = null;
        end(true);
      },
      onPointerCancel: () => {
        pressed.current = null;
        end(false);
      },
      onLostPointerCapture: () => end(false),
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
      "data-sortable-grip": "",
      // Not `disabled`, which would take the focus from the grip just moved.
      "aria-disabled": disabled || undefined,
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (disabled || event.button !== 0) return;
        if (!begin(index, label, event.clientY, event.pointerId)) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture?.(event.pointerId);
      },
      onPointerMove: onPointer,
      onPointerUp: () => end(true),
      onPointerCancel: () => end(false),
      onLostPointerCapture: () => end(false),
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        const by =
          event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
        if (disabled || by === 0) return;
        const to = placeOf(groups, index) + by;
        const count = heldGroup(groups, index) < 0 ? rows.length : groupCount;
        if (to < 0 || to >= count) return;
        event.preventDefault();
        if (moveTo(index, to, label, "keys")) {
          refocus.current = { key: rows[index]!.key, order };
        }
      },
    };
  }

  const folding = shown ? groups[heldGroup(groups, shown.from)] : undefined;

  /** Where row `index` draws while a drag is under way. */
  function rowStyle(index: number): CSSProperties | undefined {
    if (!shown) return undefined;
    if (index === shown.from) {
      return {
        transform: `translateY(${shown.dy}px)`,
        position: "relative",
        zIndex: layer.sticky,
      };
    }
    const offset = slideOf(shown.boxes, groups, shown.from, shown.to, index);
    return {
      transform: offset ? `translateY(${offset}px)` : undefined,
      visibility: isFolded(folding, index) ? "hidden" : undefined,
    };
  }

  return {
    rowRef,
    handleProps,
    rowDragProps,
    rowStyle,
    /** The index being dragged, or `null`. */
    dragging: shown?.from ?? null,
    /** The last move, said for a screen reader ("Alpha, 2 of 5"). */
    announcement,
    /**
     * A one-place move the list makes by its own rule (a parent with its
     * sub-items): recorded as these are, and its grip keeps the focus.
     */
    stepped: (index: number, moved: boolean) => {
      record(whatIs(index), "keys", moved ? "moved" : "refused");
      if (moved) refocus.current = { key: rows[index]!.key, order };
    },
  };
}

const NO_GROUPS: DragGroup[] = [];

/** Whether row `index` is folded away under the heading held. */
function isFolded(group: DragGroup | undefined, index: number): boolean {
  return group !== undefined && index > group.head && index <= group.last;
}

/**
 * Whether `scroller` stays where it is as its rows change places. A browser
 * moves it, to keep a row of its own choosing in sight.
 */
function keepInPlace(scroller: HTMLElement | null | undefined, on: boolean) {
  if (scroller) scroller.style.overflowAnchor = on ? "none" : "";
}

/** Runs while something is held: Escape, before anything it would close, and every frame. */
function whileHeld({
  onEscape,
  onFrame,
}: {
  onEscape: () => void;
  onFrame: (ms: number) => void;
}): () => void {
  let before = performance.now();
  const step = (now: number) => {
    frame = requestAnimationFrame(step);
    onFrame(now - before);
    before = now;
  };
  let frame = requestAnimationFrame(step);
  const onKey = (event: globalThis.KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    onEscape();
  };
  window.addEventListener("keydown", onKey, true);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("keydown", onKey, true);
  };
}
