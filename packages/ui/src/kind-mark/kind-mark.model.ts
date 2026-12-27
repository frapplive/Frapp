import type { TicketColour } from "@repo/theme/paper";

export type KindMarkProps = {
  /** The color everything of this kind wears. */
  color: TicketColour;
};

export type KindDayProps = KindMarkProps & {
  /** "Dec" over "16". */
  day: { month: string; date: string };
};
