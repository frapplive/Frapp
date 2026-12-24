import { FILTER_RANGE_WORDS } from "@repo/validation";

/**
 * One filter of a list, as both apps draw it: web's `FilterMenu`
 * gives each a menu row that opens its options, and the phone's `FilterSheet`
 * gives each a sheet row that opens them in place. A screen on both apps
 * builds its rows in one shared function (the Directory's is
 * `directoryFilterRows`), so either app draws the same rows in one order.
 */
export type FilterRow = {
  key: string;
  label: string;
  options: readonly FilterRowOption[];
  value: string;
  /** The option that means "no filter" (All, Any). Not counted as on. */
  anyValue: string;
  onChange: (value: string) => void;
  /** A sort row is listed with the filters but never counted or cleared. */
  isSort?: boolean;
  /**
   * A filter picked as two ends (graduating years from 2018 to 2022,
   * `rangeFilterRow`): each end is a row of its own, drawn side by side under
   * this row's label. The two count, clear and show as this one filter.
   */
  ends?: readonly [FilterRow, FilterRow];
  /**
   * The applied chip's whole words, where the value alone doesn't say what
   * it is ("Class of 2018 to 2022"). Left out, web's chip reads the label
   * and the value, and the phone's the value.
   */
  chip?: string;
};

export type FilterRowOption = {
  value: string;
  label: string;
  /**
   * A dot before the label in the colour of what the option names (a role's
   * colour on the phone's Role list). `null` draws the neutral dot.
   */
  color?: string | null;
  /**
   * What the row and its applied chip read while this option is set, when
   * the list's label is longer than a chip should be: Backwork's
   * "COGS 2120 · Intro to Cognitive Science" lists whole and reads
   * "COGS 2120" once picked.
   */
  short?: string;
};

/** The "no filter" value `anyFilterRow` gives a row; no id or value can be it. */
export const ANY_FILTER = "\u0000any";

/**
 * A filter whose state is `null` for "any", as one row: its "any" option
 * leads the list. The Directory and Tasks keep their filters this way.
 */
export function anyFilterRow({
  key,
  label,
  anyLabel,
  options,
  value,
  onChange,
}: {
  key: string;
  label: string;
  anyLabel: string;
  options: readonly FilterRowOption[];
  value: string | null;
  onChange: (value: string | null) => void;
}): FilterRow {
  return {
    key,
    label,
    options: [{ value: ANY_FILTER, label: anyLabel }, ...options],
    value: value ?? ANY_FILTER,
    anyValue: ANY_FILTER,
    onChange: (next) => onChange(next === ANY_FILTER ? null : next),
  };
}

/** The two ends of a range filter; `null` on either leaves it open. */
export type FilterRange = { from: string | null; to: string | null };

/**
 * A filter picked as a range over `options`, which come in order. Each end
 * offers only what keeps the range the right way round, so From can't pass
 * To. An end whose option has gone reads as open.
 */
export function rangeFilterRow({
  key,
  label,
  anyLabel,
  options,
  value,
  chip,
  onChange,
}: {
  key: string;
  label: string;
  anyLabel: string;
  options: readonly FilterRowOption[];
  value: FilterRange;
  /** The chip's words for what the range says: "Class of 2018 to 2022". */
  chip: (says: string) => string;
  /** Only the end that changed; both, to clear it. */
  onChange: (patch: Partial<FilterRange>) => void;
}): FilterRow {
  const at = (end: string | null) => options.findIndex((o) => o.value === end);
  const first = at(value.from);
  const last = at(value.to);
  const from = options[first];
  const to = options[last];
  const says =
    from && to
      ? from.value === to.value
        ? from.label
        : FILTER_RANGE_WORDS.between(from.label, to.label)
      : from
        ? FILTER_RANGE_WORDS.since(from.label)
        : to
          ? FILTER_RANGE_WORDS.until(to.label)
          : null;
  const on = `${from?.value ?? ""}-${to?.value ?? ""}`;
  return {
    key,
    label,
    options: [
      { value: ANY_FILTER, label: anyLabel },
      ...(says === null ? [] : [{ value: on, label: says }]),
    ],
    value: says === null ? ANY_FILTER : on,
    anyValue: ANY_FILTER,
    onChange: () => onChange({ from: null, to: null }),
    ...(says === null ? {} : { chip: chip(says) }),
    ends: [
      anyFilterRow({
        key: `${key}-from`,
        label: FILTER_RANGE_WORDS.from,
        anyLabel,
        options: to ? options.slice(0, last + 1) : options,
        value: from?.value ?? null,
        onChange: (next) => onChange({ from: next }),
      }),
      anyFilterRow({
        key: `${key}-to`,
        label: FILTER_RANGE_WORDS.to,
        anyLabel,
        options: from ? options.slice(first) : options,
        value: to?.value ?? null,
        onChange: (next) => onChange({ to: next }),
      }),
    ],
  };
}

/** The filters that are on: off their "any" value, sorts never counted. */
export function filtersOn(filters: readonly FilterRow[]): FilterRow[] {
  return filters.filter((f) => !f.isSort && f.value !== f.anyValue);
}

/** Puts every filter that is on back to its "any" value; sorts stay. */
export function clearFilters(filters: readonly FilterRow[]): void {
  for (const filter of filtersOn(filters)) filter.onChange(filter.anyValue);
}

/** The label of a row's current option, for its value and its applied chip. */
export function filterValueLabel(filter: FilterRow): string {
  const current = filter.options.find((o) => o.value === filter.value);
  return current?.short ?? current?.label ?? "";
}
