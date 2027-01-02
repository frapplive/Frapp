import { eventWebHref, WEB_ADDRESS_PARAMS } from "@repo/validation";
import { newIntentPath, PLACE_PATHS } from "../shell/pages";

const { edit, ask } = WEB_ADDRESS_PARAMS.events;

const withDraft = (href: string, suggestionId: string) =>
  `${href}&${ask}=${encodeURIComponent(suggestionId)}`;

/** New event, filled in from one Frapp Intelligence drafted. */
export const draftedEventPath = (suggestionId: string): string =>
  withDraft(newIntentPath(PLACE_PATHS.calendar), suggestionId);

/** What it drafted for an event already on the calendar, ready to change. */
export const draftedChangePath = (
  eventId: string,
  suggestionId: string,
): string => withDraft(`${eventWebHref(eventId)}&${edit}=1`, suggestionId);
