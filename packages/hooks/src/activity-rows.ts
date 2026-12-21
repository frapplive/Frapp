/**
 * Shared Activity DTO types still read by chat links, message reminders and
 * resources minutes, plus `extensionDueWords` for task extension due dates.
 */

import type { components } from "@repo/api-sdk";
import {
  formatClockShort,
  formatDayWords,
  parseInstant,
  parseInstantOrBareLocalNoon,
} from "@repo/formatting";

export type Activity = components["schemas"]["ActivityDto"];

/** A request for more time the member can decide (#6096). */
type ActivityTaskExtension = components["schemas"]["ActivityTaskExtensionDto"];

export type ActivityLink = components["schemas"]["ActivityLinkDto"];

/** A link in one channel's own Links list, with the member's Done or Hide (#5809). */
export type ChannelLink = components["schemas"]["ChannelLinkDto"];

/**
 * A meeting that ended with no minutes, for a holder of `meetings:record`
 * (#5949).
 */
export type ActivityMinutesToWrite =
  components["schemas"]["ActivityMinutesToWriteDto"];

/**
 * The due a request asks for, in a row's words: "Saturday", "tomorrow at
 * 5 PM" (#6096).
 */
export function extensionDueWords(
  extension: Pick<ActivityTaskExtension, "to_due_date" | "to_due_at">,
  now: Date = new Date(),
): string {
  if (extension.to_due_at) {
    const at = parseInstant(extension.to_due_at);
    if (at) return `${formatDayWords(at, now)} at ${formatClockShort(at)}`;
  }
  return formatDayWords(
    parseInstantOrBareLocalNoon(extension.to_due_date) ?? extension.to_due_date,
    now,
  );
}
