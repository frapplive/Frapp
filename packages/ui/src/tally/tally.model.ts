import type { TicketColour } from "@repo/theme/paper";

export type TallyProps = {
  color: TicketColour;
  /** "1,250". */
  figure: string;
  /** "points", in the chapter's own word. */
  unit: string;
  /** "#2 of 23", or what the number covers when there is no place to give. */
  name: string;
  /** "This semester". */
  line?: string | null;
  /** The whole of it for a screen reader. */
  spoken: string;
};

export type TallyTileProps = {
  color: TicketColour;
  /** "2.5". */
  figure: string;
  /** "of 3 study hours this week". */
  says: string;
  /** How much of what is owed is done, 0 to 1. */
  share?: number | null;
  spoken: string;
};

/** How far along the bar it is. */
export const filledTo = (share: number): { width: `${number}%` } => ({
  width: `${Math.min(1, Math.max(0, share)) * 100}%`,
});
