/**
 * How a member is named when the app or the server writes their name: web,
 * the phone and the API's own name slots (system chat cards, the rush pipeline,
 * downloaded reports) share this one rule, so the same unnamed person reads the
 * same on each of them (#2422, #2765). API push sentences still say "A member"
 * through `displayNameOrNull` plus their own fallback (#7231 tracks folding
 * them in).
 *
 * Pure and dependency-free, so `@repo/hooks` re-exports it for the clients and
 * the API imports it directly (the API can't import a React package).
 */

/**
 * The trimmed display name, or `null` when there is none.
 *
 * `users.display_name` is `NOT NULL DEFAULT ''`, so `''` is the real "no name
 * set" case, and `display_name ?? fallback` is a guard that cannot fire: it
 * renders a blank name. Trimming is part of the rule, not a nicety: a name of
 * spaces is as unset as an empty one.
 *
 * `null` rather than a fallback string so a caller that isn't naming a member
 * (a DM row wants `Direct message`) picks its own copy. A caller naming a
 * member wants {@link memberLabel}, which owns that copy. Never write
 * `displayNameOrNull(x) ?? "…"` for a member: that is how the tree grew four
 * spellings of one person (#2422).
 *
 * Takes `string | null | undefined` rather than `string` because not every
 * caller holds a contract-typed row: `/v1/search` ships no response DTO, so the
 * Find bar's member rows are hand-narrowed and nullable, and a spec may hand a
 * component a partial row. A non-string is "no name", not a `.trim()` that
 * throws mid-render.
 */
export function displayNameOrNull(
  name: string | null | undefined,
): string | null {
  if (typeof name !== "string") return null;
  const trimmed = name.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/** How many characters of a user id the fallback label shows. */
const FALLBACK_ID_CHARS = 6;

/**
 * What to render in a name slot when nothing can name someone: `Member 2f4a1c`.
 *
 * A departed member keeps their rows (leaderboard, audit list, old chat cards),
 * so this is a permanent state for them, not a transient one, and two surfaces
 * disagreeing about how to spell it means an officer cannot tell that two rows
 * are the same person.
 *
 * Not a bare uuid: a 36-character id in a name column is unreadable and, per
 * `spec/ui/design-system/foundations.md` §7, would drag mono type into a slot
 * that otherwise holds a person.
 */
export function memberFallbackLabel(userId: string): string {
  return `Member ${userId.slice(0, FALLBACK_ID_CHARS)}`;
}

/** Rendered in a name slot when there is neither a name nor an id. */
export const UNKNOWN_MEMBER_LABEL = "Unknown member";

/**
 * The label for a member: their name, or {@link memberFallbackLabel}.
 *
 * The rule: **one fallback spelling for a member, on every surface.** A member
 * with no name set reads `Member 2f4a1c` in the directory, on the leaderboard,
 * in a task card, in a picker, in chat and in the server's own card text
 * alike. The cost is that an unnamed member never gets a generic "no name"
 * label anywhere; the gain is that an officer comparing two surfaces can see
 * the rows are the same person, which a generic label on one and an id prefix
 * on the other made impossible (#2422). A caller that shows extra identity
 * beside the label (an email, the full id in a fine's picker) adds it around
 * this, never instead of it. Not for copy a non-member reads (a PNM's bid
 * email): the id prefix means nothing outside the chapter.
 *
 * Both arguments are `unknown` because not every caller holds a contract-typed
 * row: the Find bar's search results are hand-narrowed and the member detail
 * sheet reads a loosely-typed record. A non-string is treated as absent. With neither a name nor an id, the
 * label is `Unknown member`, the same words chat uses for an author it cannot
 * name.
 */
export function memberLabel(displayName: unknown, userId: unknown): string {
  const name = displayNameOrNull(
    typeof displayName === "string" ? displayName : null,
  );
  if (name) return name;
  // `typeof`, not truthiness: a hand-narrowed row can carry a non-string id,
  // and `.slice` on it would throw.
  return typeof userId === "string" && userId.length > 0
    ? memberFallbackLabel(userId)
    : UNKNOWN_MEMBER_LABEL;
}
