/**
 * The terms a chapter started on (`chapters.billing_start`, #8877), written
 * once by the database when it starts (`chapters_start_billing`):
 *
 * - `founding`: one of the first {@link FOUNDING_CHAPTER_COUNT}, with its number.
 * - `new`: every chapter after them.
 * - `on_us`: never charged. A council, or a chapter Frapp made for itself.
 */
export const CHAPTER_BILLING_STARTS = ["founding", "new", "on_us"] as const;

export type ChapterBillingStart = (typeof CHAPTER_BILLING_STARTS)[number];

/**
 * How many chapters start as founding ones. The database hands the numbers
 * out; `scripts/pglite/tiers/chapter-billing-start.mjs` holds the two to the
 * same count.
 */
export const FOUNDING_CHAPTER_COUNT = 25;
