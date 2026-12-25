/**
 * The category of a council's and its chapters' word to each other: an
 * invite, a request to join, a reminder about one, and its answer (#8916).
 * Like `RUSH_NOTIFICATION_CATEGORY` it has no switch in the notification
 * settings, since each one waits on the person told or answers what they
 * asked. Not in `NOTIFICATION_CATEGORIES`, so no stored row can mute it.
 */
export const COUNCIL_NOTIFICATION_CATEGORY = 'council';
