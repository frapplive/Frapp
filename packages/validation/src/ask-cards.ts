/**
 * The cards an Ask answer comes with (#4904, `spec/behavior/ai.md` § Asking
 * Frapp to do something). The words both clients show that the single card's
 * copy (`ACT_COPY`) does not have.
 */
export const ASK_CARDS_COPY = {
  /**
   * The asker's waiting cards could not be read. Not "gone": the card may
   * still be waiting, and it is drawn once the list is read.
   */
  unread: "Couldn't load this. It may still be waiting.",
  /** Under `unread`: reads the cards again. */
  retry: "Try again",
} as const;

/**
 * Where one of the asker's own Ask cards stands now
 * (`GET /v1/ai/suggestions/states`, #7740), for a card missing from their
 * waiting list: so a card folds only with what really became of it.
 *
 * - `pending`: still waiting (or being confirmed right now). Never folded.
 * - `accepted`, `dismissed`: decided, here or on another screen.
 * - `expired`: its day ran out before anyone decided.
 * - `unavailable`: still waiting, but the asker can no longer act on it (its
 *   module was turned off, or they lost the permission it needs).
 *
 * A card the server does not hold for the asker is left out of the answer.
 */
export const ASK_CARD_STATES = [
  "pending",
  "accepted",
  "dismissed",
  "expired",
  "unavailable",
] as const;
export type AskCardState = (typeof ASK_CARD_STATES)[number];

/** The most card ids one states read takes. */
export const ASK_CARD_STATES_MAX = 20;
