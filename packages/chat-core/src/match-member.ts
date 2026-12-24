import type { ResolveMember } from "./dispatch";

/** A roster row, as much of it as matching a name needs. */
export interface RosterName {
  user_id: string;
  display_name: string;
}

/**
 * Resolve a `/points @member` or `/task @member` token to a single chapter
 * member. Tiered and fail-closed: exact user id, then exact display name,
 * then the name without spaces, then the first name, then a unique prefix.
 * Ambiguity at any tier (or no match) returns `null`, so the dispatcher
 * never adjusts the wrong person. Both chats' composers resolve through it.
 */
export function matchMember(
  list: readonly RosterName[],
  token: string,
): RosterName | null {
  const needle = token.trim().toLowerCase();
  if (needle.length === 0) return null;
  const lower = (s: string) => s.toLowerCase();
  const noSpace = (s: string) => s.toLowerCase().replace(/\s+/g, "");
  const firstWord = (s: string) => s.toLowerCase().split(/\s+/)[0] ?? "";

  const tiers: Array<(m: RosterName) => boolean> = [
    (m) => m.user_id.toLowerCase() === needle,
    (m) => lower(m.display_name) === needle,
    (m) => noSpace(m.display_name) === needle,
    (m) => firstWord(m.display_name) === needle,
    // One word only: past a space it would take the start of a due date or
    // of a reason for a surname ("alex mon").
    (m) => !/\s/.test(needle) && lower(m.display_name).startsWith(needle),
  ];
  for (const pred of tiers) {
    const hits = list.filter(pred);
    if (hits.length === 1) {
      return { user_id: hits[0]!.user_id, display_name: hits[0]!.display_name };
    }
    if (hits.length > 1) return null;
  }
  return null;
}

/** A {@link ResolveMember} over a roster read (anything not a row is skipped). */
export function rosterResolver(roster: unknown): ResolveMember {
  const list: RosterName[] = Array.isArray(roster)
    ? roster.filter(
        (row): row is RosterName =>
          typeof row === "object" &&
          row !== null &&
          typeof (row as RosterName).user_id === "string" &&
          typeof (row as RosterName).display_name === "string",
      )
    : [];
  return (token) => matchMember(list, token);
}
