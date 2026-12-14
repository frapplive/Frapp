import { DISPLAY_NAME_MAX_LENGTH } from "./field-limits";

/** A member's name as its two stored parts (2026-12-07). */
export type NameParts = { first: string; last: string };

/**
 * The first and last name a profile form shows: the stored parts when the
 * account has them, else `display_name` split the way the database splits it
 * (`split_display_name`): the last word is the last name, the rest the first,
 * and a one-word name is a first name only. The fallback covers a response
 * from an API that doesn't send the parts yet, so the form never opens blank
 * for a member who has a name.
 */
export function nameParts(
  user:
    | {
        display_name?: string | null;
        first_name?: string | null;
        last_name?: string | null;
      }
    | null
    | undefined,
): NameParts {
  const first = user?.first_name?.trim() ?? "";
  const last = user?.last_name?.trim() ?? "";
  if (first || last) return { first, last };
  const words = (user?.display_name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return { first: words[0] ?? "", last: "" };
  return { first: words.slice(0, -1).join(" "), last: words.at(-1) ?? "" };
}

/**
 * The first word of a name, how the apps speak to or about someone in a
 * short line: "Jordan" from "Jordan Reyes", "Marcus" from "Marcus H.", or
 * null for no name (blank included). The one copy: the invite card's
 * `inviterFirstName`, the join flow's `joinFirstName` and `JOIN_WORDS` all
 * read it.
 */
export function firstNameOf(name: string | null | undefined): string | null {
  const first = name?.trim().split(/\s+/)[0];
  return first ? first : null;
}

/**
 * What a prospect goes by (#6561): their preferred name, else their first
 * name, else null. The one copy: the bid page, its email and the walk-in's
 * name step all read it.
 */
export function preferredFirstName(
  person:
    | { preferred_name?: string | null; first_name?: string | null }
    | null
    | undefined,
): string | null {
  return person?.preferred_name?.trim() || person?.first_name?.trim() || null;
}

/**
 * Whether the two parts joined (the name the chapter sees, `PATCH
 * /v1/users/me` joins them with one space) pass the API's cap, counted in code
 * points as the API counts them.
 */
export function namePartsTooLong(first: string, last: string): boolean {
  const joined = last.trim() ? `${first.trim()} ${last.trim()}` : first.trim();
  return [...joined].length > DISPLAY_NAME_MAX_LENGTH;
}
