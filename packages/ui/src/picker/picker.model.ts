import type { ReactNode } from "react";
import { optionMatchesSearch } from "@repo/hooks/fuzzy-match";
import { nothingMatchesLine } from "@repo/validation";

export type PickerOption<T extends string> = {
  value: T;
  label: string;
  /** A second, quieter line. */
  detail?: string;
  /** A dot, a face, a symbol. */
  lead?: ReactNode;
  /** How many it holds, after its words: a role's members (#8315). */
  count?: number;
  /** A count that asks for something, in the warning color. */
  countTone?: "warn";
  /** All of the row for a screen reader, when its label and count aren't. */
  spoken?: string;
  /**
   * Why picking it does nothing now (the last role a `MultiPicker` keeps).
   * Said under the option once it is pressed.
   */
  held?: string;
  /**
   * The heading of the run of options it starts or continues: Ask's event
   * list reads "Coming up", then "Earlier".
   */
  group?: string;
};

/** Past this many options a picker shows its search line. */
export const PICKER_SEARCH_PAST = 8;

/** What both apps' pickers are given. */
export type PickerSaid<T extends string> = {
  options: readonly PickerOption<T>[];
  /** What the dashed pill says while nothing is picked. */
  placeholder?: string;
  disabled?: boolean;
};

/** What a list of options is given, whatever opened it. */
export type PickerListSaid<T extends string> = {
  value: T | null;
  options: readonly PickerOption<T>[];
  onPick: (value: T) => void;
  /** Ticks each option this says is picked, in place of `value`'s one. */
  checked?: (value: T) => boolean;
  /** The search line's words, shown whatever the list's length. */
  search?: string;
  /**
   * What the list says when it holds nothing at all; empty while what it
   * holds is still on its way.
   */
  empty?: string;
  /** What is being picked, for a screen reader. */
  label?: string;
};

/**
 * The options a search leaves: every word typed starts a word of the label or
 * the detail, case and accents ignored ("vi pre" finds "Vice President").
 */
export const matchingOptions = <T extends string>(
  options: readonly PickerOption<T>[],
  query: string,
): readonly PickerOption<T>[] =>
  options.filter((option) => optionMatchesSearch(option, query));

/** The option a value is, and what the pill says of it. */
export function pickedOption<T extends string>(
  options: readonly PickerOption<T>[],
  value: T | null,
  says?: (option: PickerOption<T>) => string,
) {
  const current = options.find((option) => option.value === value) ?? null;
  return {
    current,
    shown: current ? (says?.(current) ?? current.label) : null,
  };
}

/** What a pick from one value's list does: closes it, and commits a change. */
export const pickOne =
  <T extends string>({
    value,
    onChange,
    close,
  }: {
    value: T | null;
    onChange: (value: T) => void;
    close: () => void;
  }) =>
  (next: T) => {
    close();
    if (next !== value) onChange(next);
  };

/** The options in runs of one group each, in their order. */
export function runsOf<T extends string>(
  options: readonly PickerOption<T>[],
): { group: string | undefined; options: PickerOption<T>[] }[] {
  const out: { group: string | undefined; options: PickerOption<T>[] }[] = [];
  for (const option of options) {
    const last = out.at(-1);
    if (last && last.group === option.group) last.options.push(option);
    else out.push({ group: option.group, options: [option] });
  }
  return out;
}

/** What a list shows for what was typed, worked out once for both drawings. */
export function pickerListOf<T extends string>(
  { value, options, checked, search, empty }: Omit<PickerListSaid<T>, "onPick">,
  /** What was typed, and the held option that was pressed. */
  { query, asked }: { query: string; asked: T | null },
) {
  const shown = matchingOptions(options, query);
  // The check's room is kept, so counts line up down the list.
  const keepsRoom = options.some(({ count }) => count !== undefined);
  return {
    searches: search !== undefined || options.length > PICKER_SEARCH_PAST,
    runs: runsOf(shown),
    /** What it says in place of options. */
    note: shown.length
      ? null
      : query.trim() || empty === undefined
        ? nothingMatchesLine(query)
        : empty || null,
    row: ({ held, ...option }: PickerOption<T>) => ({
      label: option.label,
      detail: held && asked === option.value ? held : option.detail,
      lead: option.lead,
      count: option.count,
      countTone: option.countTone,
      checked: checked ? checked(option.value) : option.value === value,
      keepsRoom,
    }),
  };
}
