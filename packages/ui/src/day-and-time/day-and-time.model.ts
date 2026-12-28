/** One moment: when a message goes, when a vote closes. */
export type DayAndTimeProps = {
  labels: { date: string; time: string };
  /** `YYYY-MM-DD` and `HH:MM`, each empty until it is picked. */
  date: string;
  time: string;
  /** The first and last day that can be picked. */
  days: { first: string; last: string };
  onDate: (date: string) => void;
  onTime: (time: string) => void;
  /** Where the times open while none is picked: "09:00". */
  anchor?: string;
  /** What is wrong with the moment. */
  problem: string | null;
};

/** Said on the time, once both are picked. */
export const problemShown = ({
  date,
  time,
  problem,
}: Pick<DayAndTimeProps, "date" | "time" | "problem">) =>
  date && time ? problem : null;
