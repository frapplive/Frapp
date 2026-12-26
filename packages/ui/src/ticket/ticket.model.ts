import type { TicketColour } from "@repo/theme/paper";
import type { PictureName } from "@repo/theme/pictures";
import type { Detail } from "../detail/detail.model";
import type { LabelWord } from "../label/label.model";

export type TicketProps = {
  /** What the stub says: "7:00 PM", "19:00", "All day". */
  time: string;
  title: string;
  /** Its day, where nothing round the ticket says it: "Saturday, January 2". */
  day?: string;
  /** Where it is, or what else there is to say of it. */
  place?: string;
  /** How long it goes on, on the one coming up: "Until 9:00 PM". */
  until?: string;
  /** The event type's color, or none. */
  color: TicketColour;
  /** What is drawn on it; none where it is one line of a conversation. */
  picture?: PictureName;
  /** The one coming up, or on now: a white ticket, and a bigger one. */
  next?: boolean;
  /** One in a sidebar: too narrow for the picture. */
  small?: boolean;
  /** Its time has passed. */
  over?: boolean;
  /** What else it is, in a word: "Required", "Attended". Its color never says it alone. */
  label?: LabelWord;
  /** What else there is to say of it, on one still being offered. */
  details?: readonly Detail[];
};

/** "7:00 PM" is an hour and what goes under it; "All day" is only words. */
function stubWords(time: string): { hour?: string; under?: string } {
  const [, hour, under] = /^(\d{1,2}[:.]\d{2})(?:\s+(\S+))?$/.exec(time) ?? [];
  return hour ? { hour, under } : { under: time };
}

/** About what fits on one line of the big ticket on a phone. */
const ONE_LINE = 16;

/** What decides how the ticket is drawn, worked out once for both drawings. */
export function ticketPicks({
  time,
  title,
  color,
  next = false,
  small = false,
  over = false,
}: TicketProps) {
  return {
    ...stubWords(time),
    size: next ? "next" : small ? "small" : undefined,
    // A ticket that is over is dark all through; the rest have a bright stub.
    stub: over ? { worn: color } : { color },
    cut: next ? "sheet" : color,
    state: over ? "over" : undefined,
    name: next && title.length > ONE_LINE ? "long" : undefined,
  } as const;
}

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
