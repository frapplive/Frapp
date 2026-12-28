import type { FilterRow } from "@repo/hooks/filter-rows";

const TAG = {
  key: "tag",
  label: "Tag",
  options: [
    { value: "any", label: "Any" },
    { value: "sports", label: "Sports · 4", short: "Sports" },
  ],
  anyValue: "any",
};
const year = (key: string, label: string) => ({
  key,
  label,
  options: ["any", "2018", "2022"].map((value) => ({
    value,
    label: value === "any" ? "Any" : value,
  })),
  anyValue: "any",
});

type Shown = Omit<FilterRow, "onChange" | "ends"> & {
  ends?: readonly [Shown, Shown];
};

/** Every kind of filter a page has, and each thing it lets someone pick. */
export const filtersStates: Record<
  string,
  { filter: Shown; picks: { label: string; reads: string }[] }
> = {
  "one that is off": {
    filter: { ...TAG, value: "any" },
    picks: [{ label: "Tag", reads: "Any" }],
  },
  "one that is on, in its short words": {
    filter: { ...TAG, value: "sports" },
    picks: [{ label: "Tag", reads: "Sports" }],
  },
  "a range, as its two ends": {
    filter: {
      ...year("class", "Class of"),
      value: "2018",
      ends: [
        { ...year("class-from", "From"), value: "2018" },
        { ...year("class-to", "To"), value: "any" },
      ],
    },
    picks: [
      { label: "Class of, from", reads: "2018" },
      { label: "Class of, to", reads: "Any" },
    ],
  },
  "how the list is sorted": {
    filter: {
      key: "sort",
      label: "Sort",
      options: [{ value: "name", label: "Name" }],
      value: "name",
      anyValue: "name",
      isSort: true,
    },
    picks: [{ label: "Sort", reads: "Name" }],
  },
};
