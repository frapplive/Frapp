import type { FilterRow } from "@repo/hooks/filter-rows";

/** A page's or a list's filters. */
export type PageFilter = {
  /** In order, a sort among them (`isSort`). */
  rows: readonly FilterRow[];
  /** How many the list now holds, beside the way out: "12 of 41". */
  fact?: string;
};

/** What is picked by itself: a filter, or one end of a range. */
export type FilterPick = { row: FilterRow; label: string };

/** One filter's picks: itself, or a range's From and its To. */
export const filterPicks = (filter: FilterRow): FilterPick[] =>
  filter.ends?.map((end) => ({
    row: end,
    label: `${filter.label}, ${end.label.toLowerCase()}`,
  })) ?? [{ row: filter, label: filter.label }];
