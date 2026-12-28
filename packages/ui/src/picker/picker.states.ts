import type { menuRowLook } from "../menu-row/menu-row.look";
import type { PickerListSaid, PickerOption } from "./picker.model";

type Part = keyof typeof menuRowLook.parts;
const ROW: Part[] = ["row", "words", "label"];
const many = (count: number): PickerOption<string>[] =>
  Array.from({ length: count }, (_, at) => ({
    value: `role-${at}`,
    label: `Role ${at}`,
  }));

/**
 * What a list draws of each thing it can be given: its rows' parts, how many
 * are checked, and whether it can be searched.
 */
export const pickerListStates: Record<
  string,
  {
    props: Omit<PickerListSaid<string>, "onPick">;
    draws: Part[];
    checks: number;
    searches?: true;
    says?: string;
  }
> = {
  "a few, one of them picked": {
    props: {
      value: "name",
      options: [
        { value: "name", label: "Name" },
        { value: "class", label: "Pledge class" },
      ],
    },
    draws: [...ROW, ...ROW],
    checks: 1,
  },
  "each with what it means": {
    props: {
      value: null,
      options: [{ value: "mine", label: "Mine", detail: "Only your tasks" }],
    },
    draws: [...ROW, "detail"],
    checks: 0,
  },
  "with how many each holds": {
    props: {
      value: "a",
      options: [
        { value: "a", label: "Actives", count: 42 },
        { value: "b", label: "Late", count: 3, countTone: "warn" },
      ],
    },
    draws: [...ROW, "count", ...ROW, "count", "room"],
    checks: 1,
  },
  "several ticked": {
    props: {
      value: null,
      checked: (value) => value !== "c",
      options: ["a", "b", "c"].map((value) => ({ value, label: value })),
    },
    draws: [...ROW, ...ROW, ...ROW],
    checks: 2,
  },
  "in runs": {
    props: {
      value: null,
      search: "Search events",
      options: [
        { value: "a", label: "Chapter", group: "Coming up" },
        { value: "b", label: "Formal", group: "Earlier" },
      ],
    },
    draws: ["heading", ...ROW, "heading", ...ROW],
    checks: 0,
    searches: true,
  },
  "more than a few": {
    props: { value: "role-1", options: many(9) },
    draws: many(9).flatMap(() => ROW),
    checks: 1,
    searches: true,
  },
  "nothing to pick": {
    props: { value: null, options: [], search: "Search", empty: "No events" },
    draws: [],
    checks: 0,
    searches: true,
    says: "No events",
  },
};
