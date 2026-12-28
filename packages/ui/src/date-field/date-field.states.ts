import type { DateFieldProps } from "./date-field.model";

/** Every way a date reads on its pill, on Wednesday, December 2, 2026. */
export const dateFieldStates: Record<
  string,
  {
    props: Omit<DateFieldProps, "onChange">;
    words: string;
    /** What a screen reader hears. */
    says: string;
  }
> = {
  "a day this year": {
    props: { value: "2026-12-12", label: "Due" },
    words: "Saturday, December 12",
    says: "Due, Saturday, December 12",
  },
  "a day in another year": {
    props: { value: "2027-01-09", label: "Due" },
    words: "Saturday, January 9, 2027",
    says: "Due, Saturday, January 9, 2027",
  },
  "no day yet": {
    props: { value: null, label: "Due", placeholder: "Add a date" },
    words: "Add a date",
    says: "Due, Add a date",
  },
  "a guess": {
    props: { value: "2026-12-12", label: "Due", dashed: true },
    words: "Saturday, December 12",
    says: "Due, Saturday, December 12",
  },
  "not right now": {
    props: { value: "2026-12-12", label: "Due", disabled: true },
    words: "Saturday, December 12",
    says: "Due, Saturday, December 12",
  },
};
