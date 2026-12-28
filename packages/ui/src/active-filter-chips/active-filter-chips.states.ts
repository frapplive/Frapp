import type { FilterRow } from "@repo/hooks/filter-rows";

const TAG = {
  key: "tag",
  label: "Tag",
  options: [
    { value: "any", label: "Any" },
    { value: "on", label: "Soccer · 4", short: "Soccer" },
  ],
  anyValue: "any",
};
const OWNER = { ...TAG, key: "owner", label: "Owner" };

/** Every way the chips are drawn, the words on them and what each press says. */
export const activeFilterChipsStates: Record<
  string,
  {
    filters: readonly Omit<FilterRow, "onChange">[];
    words: string[];
    presses: string[];
  }
> = {
  "nothing on: a sort is not a filter": {
    filters: [
      { ...TAG, value: "any" },
      { ...TAG, key: "sort", label: "Sort", value: "on", isSort: true },
    ],
    words: [],
    presses: [],
  },
  "one on, in its short words": {
    filters: [{ ...TAG, value: "on" }],
    words: ["Tag", "Soccer"],
    presses: ["Remove filter Tag: Soccer"],
  },
  "one with words of its own": {
    filters: [{ ...TAG, value: "on", chip: "Class of 2018 to 2022" }],
    words: ["Class of 2018 to 2022"],
    presses: ["Remove filter Tag: Soccer"],
  },
  "two on, and the way to clear both": {
    filters: [
      { ...TAG, value: "on" },
      { ...OWNER, value: "on" },
    ],
    words: ["Tag", "Soccer", "Owner", "Soccer", "Clear all"],
    presses: [
      "Remove filter Tag: Soccer",
      "Remove filter Owner: Soccer",
      "Clear all",
    ],
  },
};
