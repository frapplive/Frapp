import type { FindTimeRow } from "@repo/chat-core/find-time-card";

const tuesday: FindTimeRow = {
  id: "tue",
  day: "Tuesday, December 29",
  time: "7 PM",
  counts: "3 yes, 1 if needed",
  yesShare: 0.5,
  maybeShare: 0.17,
  mine: "yes",
  label: "Tuesday, December 29, 7 PM",
  makeLabel: null,
};
const wednesday: FindTimeRow = {
  id: "wed",
  day: "Wednesday, December 30",
  time: "8:30 PM",
  counts: "No answers yet",
  yesShare: 0,
  maybeShare: 0,
  mine: null,
  label: "Wednesday, December 30, 8:30 PM",
  makeLabel: null,
};

/** Every way the list stands. Each row draws the same parts until it is open. */
export const timeAnswersStates: Record<
  string,
  { facts: string; rows: FindTimeRow[]; canAnswer: boolean }
> = {
  "still being answered": {
    facts: "1.5 hours · EST",
    rows: [tuesday, wednesday],
    canAnswer: true,
  },
  "once it is over": {
    facts: "1.5 hours · EST",
    rows: [{ ...tuesday, makeLabel: "Make the event" }, wednesday],
    canAnswer: false,
  },
};
