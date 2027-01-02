"use client";

import {
  useContext,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import { useKeptMemory } from "@repo/hooks/kept-view";
import { PageAddressContext } from "@repo/ui/web/page-move";
import { usePaneFrame } from "./pane-frame";

/** Which way a box scrolls: its place, how much it holds and how much shows. */
const AXES = {
  down: ["scrollTop", "scrollHeight", "clientHeight"],
  across: ["scrollLeft", "scrollWidth", "clientWidth"],
} as const;

/** What a member does to scroll: any of it ends a restore still under way. */
const HANDS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

type Axis = keyof typeof AXES;

/**
 * Where a box was left, for each width it was drawn at since it was scrolled,
 * the one it was scrolled at first. The same rows are at another number in a
 * page drawn narrower, so the number of one width means nothing at another.
 */
type Places = readonly { width: number; at: number }[];

/** `places` with the same rows at `at` in a box of this `width`. */
const alsoAt = (places: Places, width: number, at: number): Places =>
  places.some((place) => place.width === width)
    ? places.map((place) => (place.width === width ? { width, at } : place))
    : [...places, { width, at }];

/**
 * What stands at the top of a box: the smallest thing there, and what it is
 * in, smallest first, with how far the top of each is from the box's.
 */
type Held = {
  rows: readonly { row: Element; by: number }[];
  at: number;
  width: number;
};

const topOf = (node: Element) => node.getBoundingClientRect().top;

/** It stays put while the box scrolls, so it can't say where the box is. */
const stays = (node: Element) =>
  ["sticky", "fixed"].includes(getComputedStyle(node).position);

/** The first thing in `node` that reaches below `edge` and scrolls. */
function acrossIn(node: Element, edge: number): Element | null {
  for (const child of node.children) {
    const { height, bottom } = child.getBoundingClientRect();
    if (height > 0) {
      if (bottom > edge && !stays(child)) return child;
    } else if (getComputedStyle(child).display === "contents") {
      // No box of its own: what is in it is drawn in its place.
      const inside = acrossIn(child, edge);
      if (inside) return inside;
    }
  }
  return null;
}

/** What is across the top of `box`; `null` while it is at its top. */
function heldAtTop(box: HTMLElement): Held | null {
  if (box.scrollTop <= 0) return null;
  const edge = topOf(box);
  const rows: { row: Element; by: number }[] = [];
  let row = acrossIn(box, edge);
  while (row) {
    rows.unshift({ row, by: topOf(row) - edge });
    row = acrossIn(row, edge);
  }
  return { rows, at: box.scrollTop, width: box.clientWidth };
}

/** Scrolls `box` so that what was across its top is there again. */
function putBack(box: HTMLElement, { rows, at, width }: Held): void {
  // Another width can draw another row in the place of the smallest ones.
  const there = rows.find(
    ({ row }) => box.contains(row) && row.getBoundingClientRect().height > 0,
  );
  if (there && !rows.some(({ row }) => stays(row))) {
    box.scrollTop += topOf(there.row) - topOf(box) - there.by;
  } else if (box.clientWidth === width) {
    box.scrollTop = at;
  }
}

/**
 * Puts `box` where it was `left` and keeps where it is from then on. The rows
 * may still be loading, so it holds the place as they arrive, until they reach
 * it, the member scrolls, or something else moves the list (a held row
 * scrolled to). Returns how to stop.
 *
 * A box that changes its width, or comes back into sight, draws its rows
 * taller, shorter or in other places. What was at its top where it was last
 * scrolled to is put there again, each time, so a page that is moved to the
 * side and back is where it was left. The browser keeps a place too, but
 * picks another row to keep at each width and drifts from one to the next.
 */
function holdScroll(
  box: HTMLElement,
  axis: Axis,
  left: Places | undefined,
  keep: (to: Places) => void,
): () => void {
  const [at, whole, shows] = AXES[axis];
  let places = left ?? [];
  const start = places[0]?.at ?? box[at];
  let placed: number | null = null;
  /** How much the box held once it was all the way there. */
  let reached: number | null = null;
  let restoring = true;
  let held: Held | null = null;
  let hidden = false;
  /** How it was when it was put back, until it is scrolled from there. */
  let put: { at: number; whole: number; width: number } | null = null;
  let byHand = false;
  const rows = new MutationObserver(place);
  const size = new ResizeObserver(() => {
    if (box[shows] === 0) {
      hidden = true;
      return;
    }
    place();
    follow();
    hidden = false;
  });
  function settle() {
    restoring = false;
    rows.disconnect();
  }
  /**
   * Moved since it was placed, and not by its rows getting shorter, or by the
   * browser as a page that has just been measured is drawn again for its width.
   */
  function moved() {
    if (placed === null) return false;
    if (reached !== null && box[whole] !== reached) return false;
    const end = box[whole] - box[shows];
    return box[at] > placed + 1 || (box[at] < placed - 1 && box[at] < end - 1);
  }
  function place() {
    if (!restoring || (hidden && box[shows] === 0)) return;
    if (moved()) {
      settle();
      return;
    }
    const { clientWidth } = box;
    const target =
      places.find(({ width }) => width === clientWidth)?.at ?? start;
    box[at] = target;
    placed = box[at];
    // It is there once the browser says it scrolled, which at its top it won't.
    if (placed >= target - 1) reached = box[whole];
    if (target <= 0) settle();
  }
  /** Keeps the held row at the top once the box is drawn another way. */
  function follow() {
    if (!held || restoring) return;
    if (!put) {
      if (!hidden && box.clientWidth === held.width) return;
      // What is in it is drawn again after it, and says so by its height.
      for (const child of box.children) size.observe(child);
    }
    hidden = byHand = false;
    placed = null;
    putBack(box, held);
    put = { at: box[at], whole: box[whole], width: box.clientWidth };
    keep((places = alsoAt(places, put.width, put.at)));
  }
  function onHand() {
    settle();
    byHand = true;
  }
  function onScroll() {
    // A hidden box reads 0, which is not where it was left.
    if (box[shows] === 0) return;
    if (held && !restoring) {
      // The browser moved it as it was drawn another way.
      const redrawn =
        hidden ||
        box.clientWidth !== (put ?? held).width ||
        (put && !byHand && box[whole] !== put.whole);
      if (redrawn) return follow();
      if (put && Math.abs(box[at] - put.at) <= 1) return;
    }
    if (put) {
      put = null;
      for (const child of box.children) size.unobserve(child);
    }
    const there = restoring && !moved();
    if (there) place();
    if (axis === "down") held = heldAtTop(box);
    if (there) {
      if (reached !== null) settle();
      return;
    }
    if (restoring) settle();
    // The browser says so where it was put too, which is no one's scroll.
    else if (placed !== null && Math.abs(box[at] - placed) <= 1) return;
    placed = null;
    keep((places = [{ width: box.clientWidth, at: box[at] }]));
  }
  rows.observe(box, { childList: true, subtree: true });
  // A box drawn again after being hidden changes its own size.
  size.observe(box);
  place();
  box.addEventListener("scroll", onScroll, { passive: true });
  for (const hand of HANDS) {
    box.addEventListener(hand, onHand, { passive: true });
  }
  return () => {
    settle();
    size.disconnect();
    box.removeEventListener("scroll", onScroll);
    for (const hand of HANDS) box.removeEventListener(hand, onHand);
  };
}

/** At its top, or its first column, however wide it is. */
const AT_START: Places = [{ width: 0, at: 0 }];

const keyOf = (axis: Axis, name: string) => `scroll:${axis}:${name}`;

/**
 * Keeps where `box` was scrolled under `name`, and puts it back there when a
 * list of that name is drawn again (#8644). Another name in the same box
 * (Schedule, then Month) opens at its own place.
 *
 * `name` left out keeps nothing. `axis` is `across` for a board of columns.
 * `fresh` is a link to what is at its start: it opens there, wherever it was
 * left.
 */
export function useKeptScroll(
  box: RefObject<HTMLElement | null>,
  name: string | undefined,
  axis: Axis = "down",
  fresh = false,
): void {
  const { read, write } = useKeptMemory();
  const shown = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const node = box.current;
    const switched = shown.current !== undefined && shown.current !== name;
    shown.current = name;
    if (!node || name === undefined) return;
    const key = keyOf(axis, name);
    if (fresh) write(key, AT_START);
    const left = read<Places>(key) ?? (switched ? AT_START : undefined);
    return holdScroll(node, axis, left, (to) => write(key, to));
  }, [box, name, axis, fresh, read, write]);
}

/**
 * What a record keeps of how it was left, by the address of its pane, and
 * what was kept once it is gone back to. Opened any other way, it is fresh.
 */
function useKeptForReturn<T>(what: string | null) {
  const { read, write } = useKeptMemory();
  const frame = usePaneFrame();
  const at = useContext(PageAddressContext);
  const key = `${what}:${at?.pathname}?${at?.search}`;
  const keeps = what !== null && frame !== null && at !== null;
  return {
    /** Nothing is, outside a pane of the shell's. */
    keeps,
    key,
    left: () => (keeps && frame.cameBack() ? read<T>(key) : undefined),
    keep: (to: T) => {
      if (keeps) write(key, to);
    },
  };
}

/**
 * How a record was left, for one that puts itself back there: the page of a
 * PDF, whose pages take their own sizes as they come. `null` keeps nothing.
 */
export function useLeftAt<T>(
  what: string | null,
): [T | undefined, (to: T) => void] {
  const { left, keep } = useKeptForReturn<T>(what);
  const [was] = useState(left);
  return [was, keep];
}

/**
 * Where `useKeptScroll` last had a list (`at`), and how to open one at its top
 * however it was left (`forget`): a page picked anew, not gone back to.
 */
export function useLeftScroll(): {
  at: (name: string) => number | undefined;
  forget: (name: string) => void;
} {
  const { read, write } = useKeptMemory();
  return useMemo(
    () => ({
      at: (name) => read<Places>(keyOf("down", name))?.[0]?.at,
      forget: (name) => write(keyOf("down", name), undefined),
    }),
    [read, write],
  );
}

/**
 * The same as `useKeptScroll` for a record, whose body has no name of its own:
 * an event, and its tasks. It opens at its top, and where it was left once it
 * is gone back to, by the address of its pane.
 */
export function useScrollOnReturn(
  box: RefObject<HTMLElement | null>,
  enabled: boolean,
): void {
  const kept = useKeptForReturn<Places>("scroll:down");
  const { key } = kept;
  const keeps = enabled && kept.keeps;
  const left = useEffectEvent(kept.left);
  const keep = useEffectEvent(kept.keep);
  const last = useRef<Places>(AT_START);
  useLayoutEffect(() => {
    const node = box.current;
    if (!node || !keeps) return;
    const from = left();
    last.current = from ?? AT_START;
    return holdScroll(node, "down", from, (to) => {
      last.current = to;
      keep(to);
    });
  }, [box, keeps]);
  // Under each address it is at: a mark is taken off it, and one it was at
  // before may have been left elsewhere.
  useLayoutEffect(() => {
    if (keeps) keep(last.current);
  }, [keeps, key]);
}
