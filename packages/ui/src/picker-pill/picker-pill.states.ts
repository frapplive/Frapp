import type { pickerPillLook } from "./picker-pill.look";
import type { PickerPillSaid } from "./picker-pill.model";

type Part = keyof typeof pickerPillLook.parts;
const DRAWS: Part[] = ["pill", "words", "chevron"];

/** Every way a pill reads, and what a screen reader hears of it. */
export const pickerPillStates: Record<
  string,
  { props: PickerPillSaid; draws: Part[]; words: string; name: string }
> = {
  "a value": {
    props: { shown: "Name", label: "Sort by" },
    draws: DRAWS,
    words: "Name",
    name: "Sort by, Name",
  },
  "nothing picked": {
    props: { shown: null, label: "Starts", placeholder: "Add a time" },
    draws: DRAWS,
    words: "Add a time",
    name: "Starts, Add a time",
  },
  "nothing picked, and no words for that": {
    props: { shown: null, label: "Starts" },
    draws: DRAWS,
    words: "Starts",
    name: "Starts",
  },
  "a guess": {
    props: { shown: "Friday, December 11", label: "Due", dashed: true },
    draws: DRAWS,
    words: "Friday, December 11",
    name: "Due, Friday, December 11",
  },
  "asked for, and missing": {
    props: { shown: null, label: "Who", placeholder: "Pick who", warn: true },
    draws: DRAWS,
    words: "Pick who",
    name: "Who, Pick who",
  },
  "something that is on": {
    props: { shown: "Every week", label: "Repeats", on: true },
    draws: DRAWS,
    words: "Every week",
    name: "Repeats, Every week",
  },
  "not right now": {
    props: { shown: "Everyone", label: "Permissions", disabled: true },
    draws: DRAWS,
    words: "Everyone",
    name: "Permissions, Everyone",
  },
};
