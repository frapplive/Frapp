import type { daySectionLook } from "./day-section.look";
import type { DaySectionProps } from "./day-section.model";

type Part = keyof typeof daySectionLook.parts;

export const daySectionStates: Record<
  string,
  { props: Omit<DaySectionProps, "children">; draws: Part[] }
> = {
  "a day with its date": {
    props: { heading: "Saturday", date: "December 26" },
    draws: ["section", "heading", "name", "after"],
  },
  "a day whose name is its date": {
    props: { heading: "Monday, January 4" },
    draws: ["section", "heading", "name"],
  },
};
