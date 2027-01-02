import { curve, motion } from "@repo/theme/tokens";
import { showGroupBy } from "./drag-list.model";

/** A row as it was drawn, by its key. */
type Drawn = { top: number; hidden: boolean };
export type DrawnRows = ReadonlyMap<string, Drawn>;
type RowElements = readonly (readonly [string, HTMLElement | null])[];

/** Where each row is on screen now, before the list is drawn another way. */
export function drawnRows(
  rows: RowElements,
  hidden: (index: number) => boolean,
): DrawnRows {
  return new Map(
    rows.flatMap(([key, element], index) =>
      element
        ? [
            [
              key,
              {
                top: element.getBoundingClientRect().top,
                hidden: hidden(index),
              },
            ] as const,
          ]
        : [],
    ),
  );
}

/**
 * The list has been drawn anew, in its new order or put back: each row slides
 * there from where it was on screen, and a folded group's rows fade in. The
 * group dropped (`from` its heading `to` its last row) is scrolled into view
 * first, as far as its heading can stay. Answers how to stop it, for a drag
 * that starts before it ends.
 */
export function settleRows(
  rows: RowElements,
  was: DrawnRows,
  {
    scroller,
    group,
    still,
  }: {
    scroller: HTMLElement | null;
    group: { head: number; last: number } | null;
    /** The person asked for less motion. */
    still: boolean;
  },
): () => void {
  const drawn = rows.flatMap(([key, element]) =>
    element ? [{ element, before: was.get(key) }] : [],
  );
  // Each is measured at its place: its own slide out of the way may still be
  // running.
  drawn.forEach(({ element }) => (element.style.transition = "none"));
  if (scroller && group) showGroup(rows, scroller, group);
  const placed = drawn.map(({ element, before }) => ({
    element,
    hidden: before?.hidden ?? false,
    by: before ? before.top - element.getBoundingClientRect().top : 0,
  }));
  const sliding: Animation[] = [];
  placed.forEach(({ element, hidden, by }) => {
    element.style.transition = "";
    const slides = !still && typeof element.animate === "function";
    if (!slides || (Math.abs(by) < 1 && !hidden)) return;
    sliding.push(
      element.animate(
        [
          { transform: `translateY(${by}px)`, opacity: hidden ? 0 : 1 },
          { transform: "none", opacity: 1 },
        ],
        {
          duration: motion.standard.duration,
          easing: `cubic-bezier(${curve[motion.standard.curve].join(", ")})`,
        },
      ),
    );
  });
  return () => sliding.forEach((slide) => slide.cancel());
}

/** Scrolls just enough for the group to show: see `showGroupBy`. */
function showGroup(
  rows: RowElements,
  scroller: HTMLElement,
  { head, last }: { head: number; last: number },
) {
  const heading = rows[head]?.[1]?.getBoundingClientRect();
  const end = rows[last]?.[1]?.getBoundingClientRect();
  if (!heading || !end) return;
  scroller.scrollTop += showGroupBy(
    { top: heading.top, bottom: end.bottom },
    scroller.getBoundingClientRect(),
  );
}
