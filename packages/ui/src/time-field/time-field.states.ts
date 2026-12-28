import type { TimeFieldProps } from "./time-field.model";

/** Every way a time reads on its pill, and what a screen reader hears. */
export const timeFieldStates: Record<
  string,
  { props: Omit<TimeFieldProps, "onChange">; words: string; says: string }
> = {
  "a time": {
    props: { value: "18:30", label: "Starts" },
    words: "6:30 PM",
    says: "Starts, 6:30 PM",
  },
  "on the hour": {
    props: { value: "21:00", label: "Starts" },
    words: "9:00 PM",
    says: "Starts, 9:00 PM",
  },
  "no time yet": {
    props: { value: null, label: "Starts", placeholder: "Add a time" },
    words: "Add a time",
    says: "Starts, Add a time",
  },
  "not right now": {
    props: { value: "18:30", label: "Starts", disabled: true },
    words: "6:30 PM",
    says: "Starts, 6:30 PM",
  },
};
