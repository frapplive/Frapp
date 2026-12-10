/**
 * Whether an edit form keeps what the member typed in one field when the
 * record it was seeded from is read again mid-edit (a window-focus refetch, a
 * photo change, another device's save).
 *
 * - A field whose stored value didn't move keeps what was typed, spaces and
 *   all, or a trailing space the member is about to type past would vanish
 *   under their cursor.
 * - A field whose stored value moved keeps what was typed only when it is a
 *   real edit: trimmed, it differs from what the form was seeded with. A
 *   stray space alone follows the new value, so the next Save can't write the
 *   old value back over another device's newer one (#3392).
 * - Text that already equals the new value needs no keeping.
 *
 * Missing and empty compare alike, so typing into an empty field and clearing
 * it again isn't an edit. Shared by web `/profile` and every Edit profile form
 * (`rebaseEdits` in `packages/hooks/src/profile-draft.ts`).
 */
export function keepsTypedValue(
  typed: unknown,
  previous: unknown,
  next: unknown,
): boolean {
  if (typed === next) return false;
  if (previous === next) return true;
  return comparable(typed) !== comparable(previous);
}

function comparable(value: unknown): unknown {
  if (value === null || value === undefined) return "";
  return typeof value === "string" ? value.trim() : value;
}
