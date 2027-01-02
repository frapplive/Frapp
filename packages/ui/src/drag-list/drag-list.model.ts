import { space } from "@repo/theme/tokens";

/**
 * Where a held row or a held group lands, and how the rows it passes make way
 * for it. Rows wrap, so each one's place is measured and never assumed.
 *
 * Worklets: the phone reads them on the thread it draws with. One may only call
 * those above it.
 */

/** A row's measured place in its list: its top and its height. */
export interface RowBox {
  y: number;
  h: number;
}

/** A row's measured places, in the order drawn; one not drawn has none. */
export type RowBoxes = readonly (RowBox | undefined)[];

/**
 * The index a held row drops at: the furthest row whose middle its own
 * middle has passed, dragged `dy` from where it was picked up.
 */
function dropIndex(rows: RowBoxes, held: number, dy: number): number {
  "worklet";
  const own = rows[held];
  if (!own) return held;
  const centre = own.y + own.h / 2 + dy;
  let to = held;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row) continue;
    const mid = row.y + row.h / 2;
    if (i > held && centre > mid) to = Math.max(to, i);
    if (i < held && centre < mid) to = Math.min(to, i);
  }
  return to;
}

/**
 * How far row `index` slides while row `held` is over `to`: by the held
 * row's height and the gap after it, up when the held row passes it going
 * down, down when going up.
 */
function rowShift(
  rows: RowBoxes,
  held: number,
  to: number,
  index: number,
): number {
  "worklet";
  const own = rows[held];
  if (!own || index === held) return 0;
  const next = rows[held + 1];
  const prev = rows[held - 1];
  const gap = next
    ? next.y - (own.y + own.h)
    : prev
      ? own.y - (prev.y + prev.h)
      : 0;
  const step = own.h + Math.max(0, gap);
  if (to > held && index > held && index <= to) return -step;
  if (to < held && index < held && index >= to) return step;
  return 0;
}

/** One row of a dragged list, as the drag needs to know it. */
export interface DragRow {
  /** Stable across moves: the row's thing's id. */
  key: string;
  /**
   * A heading over the rows after it, which they move with: `moves` among the
   * other headings, or `stays` where it is. A heading left out of this moves
   * alone, as a row.
   */
  head?: "moves" | "stays";
}

/** A heading and the rows under it: they move as one. */
export interface DragGroup {
  /** The heading's index, and its last row's. */
  head: number;
  last: number;
  moves: boolean;
}

/** The groups a list's headings make, in order. */
export function groupsOf(rows: readonly DragRow[]): DragGroup[] {
  const groups: DragGroup[] = [];
  rows.forEach((row, index) => {
    const open = groups.at(-1);
    if (row.head)
      groups.push({ head: index, last: index, moves: row.head === "moves" });
    else if (open) open.last = index;
  });
  return groups;
}

/** The group row `held` is the heading of and moves with, or -1. */
export function heldGroup(groups: readonly DragGroup[], held: number): number {
  "worklet";
  return groups.findIndex((group) => group.moves && group.head === held);
}

/** How tall a run of rows is, with the gap to the row after it. */
function heightOf(rows: RowBoxes, first: number, last: number): number {
  "worklet";
  const top = rows[first];
  const end = rows[last];
  if (!top || !end) return 0;
  return (rows[last + 1]?.y ?? end.y + end.h) - top.y;
}

/**
 * Where a held group can be put down: the top its heading would have at each
 * place among the groups that move, top to bottom. The held one is as tall as
 * its heading, since its rows fold away while it is held; the others stay as
 * tall as they are.
 */
function groupSlots(
  rows: RowBoxes,
  groups: readonly DragGroup[],
  held: number,
): number[] {
  "worklet";
  const first = groups.find((group) => group.moves);
  let top = first ? (rows[first.head]?.y ?? 0) : 0;
  const slots = [top];
  for (let i = 0; i < groups.length; i++) {
    const group = groups[i]!;
    if (!group.moves || i === held) continue;
    top += heightOf(rows, group.head, group.last);
    slots.push(top);
  }
  return slots;
}

/** What the held group's rows take up, and give back while it is folded. */
export function foldedHeight(rows: RowBoxes, group: DragGroup): number {
  "worklet";
  return (
    heightOf(rows, group.head, group.last) -
    heightOf(rows, group.head, group.head)
  );
}

/** The place what is at `held` already has, as `dropPlace` counts it. */
export function placeOf(groups: readonly DragGroup[], held: number): number {
  "worklet";
  const group = heldGroup(groups, held);
  if (group < 0) return held;
  return groups.slice(0, group).filter((each) => each.moves).length;
}

/**
 * Where what is held lands, dragged `dy` from where it was picked up: a
 * group's place among the groups that move, or a row's index.
 */
export function dropPlace(
  rows: RowBoxes,
  groups: readonly DragGroup[],
  held: number,
  dy: number,
): number {
  "worklet";
  const group = heldGroup(groups, held);
  const own = rows[held];
  if (group < 0 || !own) return dropIndex(rows, held, dy);
  // The nearest place: its heading's own height is all it has to clear.
  const slots = groupSlots(rows, groups, group);
  const off = (slot: number) => Math.abs(slot - (own.y + dy));
  let to = 0;
  for (let i = 1; i < slots.length; i++) {
    if (off(slots[i]!) < off(slots[to]!)) to = i;
  }
  return to;
}

/**
 * How far row `index` slides while what is at `held` is over `to`
 * (`dropPlace`). A held group's own rows follow the gap that opens for it,
 * out of sight.
 */
export function slideOf(
  rows: RowBoxes,
  groups: readonly DragGroup[],
  held: number,
  to: number,
  index: number,
): number {
  "worklet";
  const group = heldGroup(groups, held);
  if (group < 0) return rowShift(rows, held, to, index);
  const own = groups[group]!;
  const top = rows[own.head]?.y ?? 0;
  if (index >= own.head && index <= own.last) {
    return (groupSlots(rows, groups, group)[to] ?? top) - top;
  }
  const from = placeOf(groups, held);
  const at = groups.findIndex(
    (each) => index >= each.head && index <= each.last,
  );
  if (at < 0) return 0;
  const heading = heightOf(rows, own.head, own.head);
  const whole = heightOf(rows, own.head, own.last);
  // Below the held group the list is its rows shorter.
  const closes = at > group ? heading - whole : 0;
  if (!groups[at]!.moves) return closes;
  const place = placeOf(groups, groups[at]!.head);
  if (place > from && place <= to) return closes - heading;
  if (place < from && place >= to) return heading;
  return closes;
}

/** A stretch of the screen. */
export interface Span {
  top: number;
  bottom: number;
}

/** The held row's top at the first and at the last place it can land. */
export function landingRange(
  rows: RowBoxes,
  groups: readonly DragGroup[],
  held: number,
): { first: number; last: number } {
  "worklet";
  const group = heldGroup(groups, held);
  if (group >= 0) {
    const slots = groupSlots(rows, groups, group);
    return { first: slots[0]!, last: slots[slots.length - 1]! };
  }
  const own = rows[held];
  const end = rows[rows.length - 1];
  return {
    first: rows[0]?.y ?? 0,
    last: own && end ? end.y + end.h - own.h : 0,
  };
}

/**
 * What a held row can scroll its list to: every place it can land, and the row
 * over the first of them, so what stays first is seen to.
 */
export function scrollRange(
  rows: RowBoxes,
  groups: readonly DragGroup[],
  held: number,
): Span {
  "worklet";
  const { first, last } = landingRange(rows, groups, held);
  let top = first;
  for (const row of rows) if (row && row.y < first) top = row.y;
  return { top, bottom: last + (rows[held]?.h ?? 0) };
}

/** How far the held row is drawn from its place: a group stops at its ends. */
export function heldOffset(
  rows: RowBoxes,
  groups: readonly DragGroup[],
  held: number,
  dy: number,
): number {
  "worklet";
  const own = rows[held];
  if (!own || heldGroup(groups, held) < 0) return dy;
  const { first, last } = landingRange(rows, groups, held);
  return Math.min(Math.max(own.y + dy, first), last) - own.y;
}

/**
 * How far the list scrolls for a group just dropped to show: down until its
 * last row does, as far as its heading can stay, or up to a heading that is
 * past the top of `view`.
 */
export function showGroupBy(group: Span, view: Span): number {
  const over = group.top - view.top;
  if (over < 0) return over - space[2];
  return Math.max(0, Math.min(group.bottom + space[2] - view.bottom, over));
}

/** What a held row scrolls its list by, near an edge of what shows of it. */
const EDGE = {
  /** How near the edge it starts, and how deep in it is at full speed. */
  zone: space[12],
  /** At full speed, in px a millisecond. */
  speed: 0.85,
  /** How long it takes to get going, so a pass over the edge barely moves it. */
  ramp: 500,
  /** How far a row picked up at the edge goes toward it before it counts. */
  toward: space[5],
  /** What shows past the ends of what it can scroll to. */
  room: space[2],
} as const;

/** Where a held row is at an edge: which it may scroll past, and for how long. */
export interface EdgeHold {
  up: boolean;
  down: boolean;
  ms: number;
}
export const NO_EDGE: EdgeHold = { up: false, down: false, ms: 0 };

/**
 * How far the list scrolls in the next `ms`, while the pointer is at `at`
 * near the top or the bottom of what shows. It goes only as far as there are
 * places to land, and a row picked up at an edge waits until it is taken
 * toward it, so picking one up never scrolls by itself.
 */
export function edgeScroll(
  was: EdgeHold,
  ms: number,
  now: {
    /** The pointer, and where it picked the row up. */
    at: number;
    from: number;
    /** What shows of the list. */
    view: Span;
    /** All it can scroll to (`scrollRange`), where it is now. */
    reach: Span;
  },
): { edge: EdgeHold; by: number } {
  "worklet";
  const { at, from, view, reach } = now;
  const over = view.top + EDGE.zone - at;
  const under = at - (view.bottom - EDGE.zone);
  const up = was.up || over <= 0 || from - at > EDGE.toward;
  const down = was.down || under <= 0 || at - from > EDGE.toward;
  const more =
    over > 0 && up
      ? view.top + EDGE.room - reach.top
      : under > 0 && down
        ? reach.bottom + EDGE.room - view.bottom
        : 0;
  if (more <= 0) return { edge: { up, down, ms: 0 }, by: 0 };
  const held = was.ms + ms;
  const deep = Math.min(Math.max(over, under) / EDGE.zone, 1);
  const by = Math.min(
    deep * EDGE.speed * Math.min(held / EDGE.ramp, 1) * ms,
    more,
  );
  return { edge: { up, down, ms: held }, by: over > 0 ? -by : by };
}
