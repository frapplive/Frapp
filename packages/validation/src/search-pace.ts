/**
 * How often one member may search (#9399). Search runs as they type, so the
 * apps keep a pace of their own that stays under what the API allows: past
 * that it refuses every search of theirs for a minute.
 */

/** Searches the API answers one member in a minute. */
export const SEARCH_MINUTE_MAX = 90;

/** Searches one app sends as fast as they are typed. */
export const SEARCH_BURST = 15;
/** Past those, how long it leaves between two. */
export const SEARCH_GAP_MS = 1_000;
