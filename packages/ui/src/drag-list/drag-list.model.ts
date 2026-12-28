/**
 * Where a held row lands, and how the rows it passes make way for it. Rows
 * wrap, so each one's place is measured and never assumed.
 *
 * Worklets: the phone reads them on the thread it draws with.
 */

/** A row's measured place in its list: its top and its height. */
export interface RowBox {
  y: number;
  h: number;
}

/**
 * The index a held row drops at: the furthest row whose middle its own
 * middle has passed, dragged `dy` from where it was picked up.
 */
export function dropIndex(
  rows: readonly (RowBox | undefined)[],
  held: number,
  dy: number,
): number {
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
export function rowShift(
  rows: readonly (RowBox | undefined)[],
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
