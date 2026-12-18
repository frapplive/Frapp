/**
 * The cards Activity was made of (#5520), named by key. The saved
 * arrangement was taken out on 2026-12-18 (#8258): the pattern and the cap
 * stay for the retired `PUT /v1/activity/layout`'s contract, and the keys for
 * the legacy Edit Activity screens.
 */

/** Every card a member may move or hide, in no particular order. */
export const ACTIVITY_CARD_KEYS = ["nudge", "todo", "running"] as const;

export type ActivityCardKey = (typeof ACTIVITY_CARD_KEYS)[number];

/**
 * What the API stores: lower-case words joined by hyphens, at most 32
 * characters: wider than {@link ACTIVITY_CARD_KEYS}, so a newer client's card
 * passed.
 */
export const ACTIVITY_CARD_KEY_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;

/** The most keys either list may hold, so a row stays small whatever a client sends. */
export const ACTIVITY_LAYOUT_MAX_KEYS = 32;
