/**
 * The colours an event type may take in the new look (the UI cutover's
 * backend, #6449; Paul, 2026-11-28: "each event type carries one colour,
 * picked from eight").
 *
 * These are keys, not values: `event_types.color_key` stores one, the API's
 * contract lists them, and `eventTypeColor` in `@repo/theme/tokens` gives each
 * its value (`event-type-color-keys.spec.ts` in `@repo/theme` holds the two
 * lists together, since that package depends on this one). So a
 * key is added, never renamed or removed.
 *
 * In the order the swatches are offered, which is also the order types take
 * them in when nobody picks.
 *
 * The legacy screens' hue is a different thing with its own list
 * (`EVENT_TYPE_HUES`, a hex in `event_types.color`), and goes with them at
 * the cutover's Stage 5.
 */
export const EVENT_TYPE_COLOR_KEYS = [
  "amber",
  "coral",
  "sky",
  "pink",
  "sand",
  "lime",
  "teal",
  "green",
] as const;

export type EventTypeColorKey = (typeof EVENT_TYPE_COLOR_KEYS)[number];

const KEYS: ReadonlySet<string> = new Set(EVENT_TYPE_COLOR_KEYS);

/** The value as a key, or null for anything that isn't one of the eight. */
export function eventTypeColorKeyOrNull(
  value: unknown,
): EventTypeColorKey | null {
  return typeof value === "string" && KEYS.has(value)
    ? (value as EventTypeColorKey)
    : null;
}

/**
 * The colour a new type takes when nobody picks one: the key the chapter's
 * types wear least, and among equals the first in
 * {@link EVENT_TYPE_COLOR_KEYS}' order. So a chapter's first eight types each
 * get their own, and from the ninth on the colours fill in evenly.
 *
 * `worn` is the `color_key` of every type the chapter already has; anything
 * in it that isn't a key is ignored. The API calls this on create, and a New
 * type form can call it with the same list to show the swatch the type will
 * get.
 */
export function nextEventTypeColorKey(
  worn: readonly unknown[],
): EventTypeColorKey {
  const counts = new Map<EventTypeColorKey, number>(
    EVENT_TYPE_COLOR_KEYS.map((key) => [key, 0]),
  );
  for (const value of worn) {
    const key = eventTypeColorKeyOrNull(value);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let next: EventTypeColorKey = EVENT_TYPE_COLOR_KEYS[0];
  for (const key of EVENT_TYPE_COLOR_KEYS) {
    if ((counts.get(key) ?? 0) < (counts.get(next) ?? 0)) next = key;
  }
  return next;
}
