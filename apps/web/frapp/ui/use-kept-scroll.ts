"use client";

import {
  useContext,
  useEffectEvent,
  useLayoutEffect,
  useRef,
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

/** What stands at the top of a box, and how far its own top is from there. */
type Held = { row: Element; by: number; width: number };

const topOf = (node: Element) => node.getBoundingClientRect().top;

/** The smallest thing drawn across the top of `box`. */
function rowAtTop(box: HTMLElement): Element | null {
  const edge = topOf(box);
  let row: Element | null = null;
  let inside: Element = box;
  for (;;) {
    const next = [...inside.children].find((child) => {
      const at = child.getBoundingClientRect();
      return at.height > 0 && at.bottom > edge;
    });
    if (!next) return row;
    row = inside = next;
  }
}

/**
 * Puts `box` at `target` and says where it is from then on. The rows may
 * still be loading, so it holds the place as they arrive, until they reach
 * it, the member scrolls, or something else moves the list (a held row
 * scrolled to). Returns how to stop.
 *
 * A box that was out of sight can come back another width, its rows taller or
 * shorter: the row that was at its top is there again. In sight the browser
 * sees to that itself.
 */
function holdScroll(
  box: HTMLElement,
  axis: Axis,
  target: number,
  onMoved: (to: number) => void,
): () => void {
  const [at, whole, shows] = AXES[axis];
  let placed: number | null = null;
  let restoring = true;
  let held: Held | null = null;
  let hidden = false;
  const rows = new MutationObserver(place);
  const size = new ResizeObserver(() => {
    place();
    if (box[shows] === 0) {
      hidden = true;
    } else if (hidden) {
      hidden = false;
      if (held?.row.isConnected && box.clientWidth !== held.width) {
        box[at] += topOf(held.row) - topOf(box) - held.by;
      }
    }
  });
  function settle() {
    restoring = false;
    rows.disconnect();
  }
  /** Moved since it was placed, and not by its rows getting shorter. */
  function moved() {
    if (placed === null) return false;
    const end = box[whole] - box[shows];
    return box[at] > placed + 1 || (box[at] < placed - 1 && box[at] < end - 1);
  }
  function place() {
    if (!restoring) return;
    if (moved()) {
      settle();
      return;
    }
    box[at] = target;
    placed = box[at];
    if (placed >= target - 1) settle();
  }
  function onScroll() {
    // A hidden box reads 0, which is not where it was left.
    if (box[shows] === 0) return;
    if (axis === "down") {
      const row = rowAtTop(box);
      held = row && {
        row,
        by: topOf(row) - topOf(box),
        width: box.clientWidth,
      };
    }
    if (restoring && !moved()) return;
    if (restoring) settle();
    onMoved(box[at]);
  }
  rows.observe(box, { childList: true, subtree: true });
  // A box drawn again after being hidden changes its own size.
  size.observe(box);
  place();
  box.addEventListener("scroll", onScroll, { passive: true });
  for (const hand of HANDS) {
    box.addEventListener(hand, settle, { passive: true });
  }
  return () => {
    settle();
    size.disconnect();
    box.removeEventListener("scroll", onScroll);
    for (const hand of HANDS) box.removeEventListener(hand, settle);
  };
}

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
    if (fresh) write(key, 0);
    const target = read<number>(key) ?? (switched ? 0 : node[AXES[axis][0]]);
    return holdScroll(node, axis, target, (to) => write(key, to));
  }, [box, name, axis, fresh, read, write]);
}

/**
 * The same for a record, whose body has no name of its own: an event, and its
 * tasks. It opens at its top, and where it was left once it is gone back to,
 * by the address of its pane.
 */
export function useScrollOnReturn(
  box: RefObject<HTMLElement | null>,
  enabled: boolean,
): void {
  const { read, write } = useKeptMemory();
  const frame = usePaneFrame();
  const at = useContext(PageAddressContext);
  const key = keyOf("down", `${at?.pathname}?${at?.search}`);
  const keeps = enabled && frame !== null && at !== null;
  const left = useEffectEvent(() =>
    frame?.cameBack() ? read<number>(key) : undefined,
  );
  const keep = useEffectEvent((to: number) => write(key, to));
  useLayoutEffect(() => {
    const node = box.current;
    if (!node || !keeps) return;
    return holdScroll(node, "down", left() ?? node.scrollTop, keep);
  }, [box, keeps]);
  // The same body at another address, once a mark is taken off it.
  useLayoutEffect(() => {
    const node = box.current;
    if (node && keeps && node.scrollTop > 0) keep(node.scrollTop);
  }, [box, keeps, key]);
}
