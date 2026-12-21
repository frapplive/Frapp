/**
 * Layout key rules for the retired `PUT /v1/activity/layout` contract
 * (#5520, #8258).
 */

/**
 * What the API stores: lower-case words joined by hyphens, at most 32
 * characters, so any client's card key validates.
 */
export const ACTIVITY_CARD_KEY_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;

/** The most keys either list may hold, so a row stays small whatever a client sends. */
export const ACTIVITY_LAYOUT_MAX_KEYS = 32;
