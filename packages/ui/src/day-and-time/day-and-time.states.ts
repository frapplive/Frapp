import type { DayAndTimeProps } from "./day-and-time.model";

const MOMENT = {
  labels: { date: "Date", time: "Time" },
  days: { first: "2026-12-23", last: "2026-12-30" },
  problem: null,
} as const;

export const dayAndTimeStates: Record<
  string,
  Omit<DayAndTimeProps, "onDate" | "onTime">
> = {
  "nothing picked yet": { ...MOMENT, date: "", time: "" },
  "a moment": { ...MOMENT, date: "2026-12-24", time: "18:30" },
  "one that has passed": {
    ...MOMENT,
    date: "2026-12-23",
    time: "09:00",
    problem: "Pick a time in the future.",
  },
};
