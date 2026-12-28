import type { RecordPillProps } from "./record-pill.model";

export const recordPillStates: Record<string, RecordPillProps> = {
  "an event": {
    symbol: "calendar",
    title: "Fall formal",
    facts: [{ says: "Friday, March 6" }],
  },
  "a late task": {
    symbol: "task",
    title: "Order shirts",
    facts: [{ says: "Jordan Hale" }, { says: "Due March 2", late: true }],
  },
  "one the reader can't open": {
    symbol: "document",
    title: "a document",
    quiet: true,
  },
};
