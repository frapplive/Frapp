import { DISPLAY_NAME_MAX_LENGTH } from "./field-limits";
import { needsName } from "./onboarding-you";
import {
  nameParts,
  namePartsTooLong,
  type NameParts,
} from "./name-parts";
import { PROFILE_FIELD_COPY } from "./profile-copy";

/**
 * A member's real first and last name (Paul, 2026-12-17, #8209). Setup's
 * Your room asks both, on the web and the phone, and the API checks the same
 * rule (`PATCH /v1/users/me`), so the two can't disagree on what a name is.
 *
 * A part is letters from any language, with the spaces, hyphens,
 * apostrophes and periods real names carry ("Mary-Kate", "O'Neil",
 * "St. John", "de la Cruz"). Digits, emoji, symbols and links are refused:
 * nobody is named "jreyes2027". Capitals are never changed, so "McDonald"
 * and "van der Berg" stay as typed. Nothing here can tell a real name from a
 * made-up one; once a member confirms theirs, only an officer changes it
 * (`spec/behavior/members.md` § Profiles).
 */

/**
 * Letters and combining marks, with the joiners a name holds. At least one
 * letter, so "-" or "." alone is no name. Both apps and the API read it.
 */
export const REAL_NAME_PART_PATTERN = /^(?=.*\p{L})[\p{L}\p{M} .'\u2019-]+$/u;

export type RealNameProblem = "missing" | "too-long" | "not-a-name";

/** What's wrong with one part as typed, or null when it is a name. */
export function realNamePartProblem(
  value: string | null | undefined,
): RealNameProblem | null {
  const trimmed = tidyNamePart(value);
  if (!trimmed) return "missing";
  if ([...trimmed].length > DISPLAY_NAME_MAX_LENGTH) return "too-long";
  if (!REAL_NAME_PART_PATTERN.test(trimmed)) return "not-a-name";
  return null;
}

/** A part as it is saved: trimmed, with each run of spaces made one. */
export function tidyNamePart(value: string | null | undefined): string {
  return (value ?? "").trim().split(/\s+/).join(" ");
}

export const REAL_NAME_COPY = {
  firstLabel: PROFILE_FIELD_COPY.firstName.label,
  lastLabel: PROFILE_FIELD_COPY.lastName.label,
  /** Continue's hover word while either box is empty or wrong. */
  unmetWord: "First and last name",
  /** Under a box whose part has a digit, an emoji or a symbol. */
  notAName: "Letters only",
  tooLong: `${DISPLAY_NAME_MAX_LENGTH} characters at most`,
  /** The API's 400 for a part the rule refuses. */
  refusal:
    "Use your real first and last name: letters, spaces, hyphens, apostrophes and periods.",
  /** The API's 400 when setup's confirmation comes without a last name. */
  lastNameRequired: "Add your last name.",
  /** Under the boxes when Continue's save fails. */
  saveFailed: "Couldn't save your name. Check your connection and try again.",
} as const;

/** The line under a box, or null when the part is fine or still empty. */
export function realNamePartLine(
  problem: RealNameProblem | null,
): string | null {
  if (problem === "not-a-name") return REAL_NAME_COPY.notAName;
  if (problem === "too-long") return REAL_NAME_COPY.tooLong;
  return null;
}

/**
 * Whether both boxes hold a name, so Continue can go: each part a name, and
 * the two joined within the name's cap (`namePartsTooLong`), as the API
 * checks them.
 */
export function realNameReady(parts: NameParts): boolean {
  return (
    realNamePartProblem(parts.first) === null &&
    realNamePartProblem(parts.last) === null &&
    !namePartsTooLong(tidyNamePart(parts.first), tidyNamePart(parts.last))
  );
}

/**
 * What Your room's two boxes start with. A confirmed name is the member's
 * own and shows as it is. Otherwise the name sign-in carried, split
 * (`nameParts`): Apple's first and last as Apple sent them, Google's one
 * string split at the last word, for the member to check. A name from
 * elsewhere (a bid's rush sign-up) is offered when sign-in carried none.
 * A stand-in sign-in left (none, `Member`, the email's local part) starts
 * the boxes empty.
 */
export function realNameStart(
  me: {
    display_name?: string | null;
    first_name?: string | null;
    last_name?: string | null;
    email?: string | null;
    name_confirmed_at?: string | null;
  },
  offered: NameParts | null = null,
): NameParts {
  if (me.name_confirmed_at) return nameParts(me);
  if (!needsName(me.display_name, me.email ?? null)) return nameParts(me);
  if (offered && (offered.first.trim() || offered.last.trim())) {
    return { first: offered.first.trim(), last: offered.last.trim() };
  }
  return { first: "", last: "" };
}

/**
 * A name from elsewhere offered to Your room's boxes: a bid's rush sign-up
 * carries the prospect's first and last (#6561). Null when it holds neither.
 */
export function offeredName(
  from: { first_name?: string | null; last_name?: string | null } | null,
): NameParts | null {
  const first = tidyNamePart(from?.first_name);
  const last = tidyNamePart(from?.last_name);
  return first || last ? { first, last } : null;
}

/**
 * Whether this account still owes setup's name: it has never confirmed a
 * first and last name (`users.name_confirmed_at`). Every member did once
 * after 2026-12-17, so the app shows Your room to each again, filled in.
 * Only an answer that says so owes it: a read without the field (an API
 * from before it) never sends anyone back.
 */
export function owesRealName(
  me: { name_confirmed_at?: string | null } | null | undefined,
): boolean {
  return !!me && me.name_confirmed_at === null;
}
