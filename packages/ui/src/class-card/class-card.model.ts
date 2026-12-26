import type { TicketColour } from "@repo/theme/paper";

export type ClassCardProps = {
  /** What the college calls it: "MATH 2010". */
  code: string;
  /** What it is: "Calculus II". */
  name?: string;
  /** How much is in it, and who teaches it on its own page. */
  line: string;
  color: TicketColour;
  /** At the top of the class's own page. */
  open?: boolean;
};

export const classCardPicks = ({ color, open }: ClassCardProps) => ({
  color,
  size: open ? ("open" as const) : undefined,
});
