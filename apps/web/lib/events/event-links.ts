import { eventWebHref, WEB_ADDRESS_PARAMS } from "@repo/validation";
/**
 * The web events deep-link contract: `/events?event=<id>` (`eventWebHref` in
 * `@repo/validation`) opens that event's detail sheet on the Events page,
 * where an officer can edit it. The Events page reads the parameter; the
 * Activity panel builds the link (#3897), and the API builds it with the same
 * `eventWebHref` in each calendar subscription item it serves
 * (`apps/api/src/application/services/calendar-feed/calendar-feed.service.ts`,
 * #3322), so a change there changes every one of them.
 */
export const EVENT_PARAM = WEB_ADDRESS_PARAMS.events.event;

/**
 * `&excuse=1` also opens the sheet's Can't make it line: the chat event
 * card's button (#4660). Only the Events page reads it.
 */
export const EXCUSE_PARAM = WEB_ADDRESS_PARAMS.events.excuse;

export function eventDeepLink(
  eventId: string,
  options: { excuse?: boolean } = {},
): string {
  const href = eventWebHref(eventId);
  return options.excuse ? `${href}&${EXCUSE_PARAM}=1` : href;
}
