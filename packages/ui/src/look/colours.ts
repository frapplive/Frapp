import {
  PERSON_COLOURS,
  type PersonColour,
  type TicketColour,
} from "@repo/theme/paper";
import type { Style } from "./look";

/** Every color a ticket comes in: the event types', and none. */
export const TICKET_COLOURS = [
  "plain",
  "amber",
  "coral",
  "sky",
  "pink",
  "sand",
  "lime",
  "teal",
  "green",
] as const satisfies readonly TicketColour[];

/**
 * A part in each color a ticket comes in: `ticketStub` is its bright end, and
 * `ticket` the same color with the lights down. `dot` is the one a day wears.
 */
export const inEachColour = (
  key: "backgroundColor" | "borderColor" | "fill",
  family: "ticket" | "ticketStub" | "dot",
): Record<TicketColour, Style> => each((it) => ({ [key]: `${family}.${it}` }));

/** The dark color again, cut as paper: light falls across it. */
export const cutInEachColour: Record<TicketColour, Style> = each((it) => ({
  paper: `ticket.${it}`,
}));

/** A person's own color, cut as paper: their name card. */
export const cutInEachPerson = Object.fromEntries(
  PERSON_COLOURS.map((it) => [it, { paper: `person.${it}` }]),
) as Record<PersonColour, Style>;

function each(styleOf: (it: TicketColour) => Style) {
  return Object.fromEntries(
    TICKET_COLOURS.map((it) => [it, styleOf(it)]),
  ) as Record<TicketColour, Style>;
}
