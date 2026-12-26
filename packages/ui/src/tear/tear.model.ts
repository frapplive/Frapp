import type { TicketColour } from "@repo/theme/paper";

export type TearProps = {
  /** What it tears off: a stub in that color, or in the same with the lights down. */
  stub: { color: TicketColour } | { worn: TicketColour };
  /** What is left: a ticket's color, or a white sheet. */
  body: TicketColour | "sheet";
  size?: "next" | "small";
};

/**
 * The strip a ticket tears along: two bites out of its edge with a line of
 * holes between them. Each bite is half a circle, drawn as the paper left on
 * either side of it, so what shows through is whatever the ticket lies on.
 */
export const TEAR = {
  box: "0 0 16 8",
  stub: "M0 0V8H8A8 8 0 0 1 0 0Z",
  body: "M16 0V8H8A8 8 0 0 0 16 0Z",
  /** The bottom's bites are the top's, upside down. */
  stubBottom: "M0 8V0H8A8 8 0 0 0 0 8Z",
  bodyBottom: "M16 8V0H8A8 8 0 0 1 16 8Z",
  holes: "5 5",
} as const;
