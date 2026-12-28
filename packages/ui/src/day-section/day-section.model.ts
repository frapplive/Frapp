import type { ReactNode } from "react";

export type DaySectionProps = {
  /** "Today", "Saturday". */
  heading: string;
  /** "Thursday, December 3", "December 5", or nothing. */
  date?: string;
  children: ReactNode;
};

/** The day whole, for a screen reader. */
export const daySays = ({
  heading,
  date,
}: Omit<DaySectionProps, "children">) =>
  date ? `${heading}, ${date}` : heading;
