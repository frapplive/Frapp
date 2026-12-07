import type { components } from "@repo/api-sdk";
import { normalizePhone } from "@repo/formatting";
import {
  BIRTHDAY_VISIBILITY_DEFAULT,
  type BirthdayDraftProblem,
  birthdayDraftProblem,
  type BirthdayVisibility,
  GRADUATION_YEAR_MAX,
  GRADUATION_YEAR_MIN,
  isPhoneNumber,
  namePartsTooLong,
} from "@repo/validation";

/** The `PATCH /v1/users/me` body, the generated `UpdateUserDto`. */
export type ProfileSaveBody = components["schemas"]["UpdateUserDto"];

/** The profile fields `/profile` edits, as stored and as typed. */
export type ProfileFields = {
  display_name?: string | null;
  first_name?: string | null;
  last_name?: string | null;
  phone?: string | null;
  major?: string | null;
  pronouns?: string | null;
  bio?: string | null;
  graduation_year?: number | null;
  current_city?: string | null;
  current_company?: string | null;
  birthday_month?: number | null;
  birthday_day?: number | null;
  birthday_year?: number | null;
  birthday_visibility?: BirthdayVisibility;
};

const TEXT_FIELDS = [
  "display_name",
  "major",
  "pronouns",
  "bio",
  "current_city",
  "current_company",
] as const;

const BIRTHDAY_FIELDS = [
  "birthday_month",
  "birthday_day",
  "birthday_year",
] as const;

/**
 * What `/profile`'s Save sends: only the fields the member changed from what
 * was loaded, as the phone's Edit sheet does (`profilePatch` in
 * `apps/mobile/lib/more/edit-profile.ts`).
 *
 * Sending every field on every save let a value stored before a limit, such
 * as a long name copied from a sign-in provider or a bio from before the cap,
 * refuse an unrelated edit like a new phone number, and wrote back any field
 * another device changed since the page loaded.
 *
 * Text compares trimmed and is sent trimmed, so a stray space is no change.
 * The birthday goes whole whenever any part of it or who can see it changed,
 * so the API checks the day against the month and year as one (#4959).
 */
export function profileSaveBody(
  saved: ProfileFields,
  draft: ProfileFields,
): ProfileSaveBody {
  const body: ProfileSaveBody = {};

  for (const field of TEXT_FIELDS) {
    const next = (draft[field] ?? "").trim();
    if (next !== (saved[field] ?? "").trim()) body[field] = next;
  }

  // First and last name (2026-12-07) go together whenever either changed, so
  // the API writes the name as the member split it; it joins them into
  // `display_name` itself. Only a form that edits them sends them.
  if ("first_name" in draft || "last_name" in draft) {
    const first = (draft.first_name ?? "").trim();
    const last = (draft.last_name ?? "").trim();
    if (
      first !== (saved.first_name ?? "").trim() ||
      last !== (saved.last_name ?? "").trim()
    ) {
      body.first_name = first;
      body.last_name = last || null;
    }
  }

  // Blank clears it; the API trims and stores null. The field shows the number
  // formatted and the API stores it normalized (#5798), so the two compare
  // normalized: `(518) 555-0142` against a stored `+15185550142` is no change.
  const phone = normalizePhone(draft.phone ?? "");
  if (phone !== normalizePhone(saved.phone ?? "")) body.phone = phone;

  const year = draft.graduation_year ?? null;
  if (year !== (saved.graduation_year ?? null)) body.graduation_year = year;

  const visibility = draft.birthday_visibility ?? BIRTHDAY_VISIBILITY_DEFAULT;
  const birthdayChanged =
    BIRTHDAY_FIELDS.some(
      (field) => (draft[field] ?? null) !== (saved[field] ?? null),
    ) ||
    visibility !== (saved.birthday_visibility ?? BIRTHDAY_VISIBILITY_DEFAULT);
  if (birthdayChanged) {
    const month = draft.birthday_month ?? null;
    body.birthday_month = month;
    body.birthday_day = draft.birthday_day ?? null;
    // The year rides with the month and day: no month, no year.
    body.birthday_year = month === null ? null : (draft.birthday_year ?? null);
    body.birthday_visibility = visibility;
  }

  return body;
}

/** Why a Save can't be sent yet, on the field the member must fix. */
export type ProfileSaveProblem =
  | { field: "displayName" }
  | { field: "nameTooLong" }
  | { field: "phone" }
  | { field: "graduationYear" }
  | { field: "birthday"; problem: BirthdayDraftProblem };

/**
 * The checks a Save runs before it sends `body` (from `profileSaveBody`):
 * a cleared name or one too long once its parts are joined, a phone the API would refuse (`isPhoneNumber`), a graduation year outside
 * `GRADUATION_YEAR_MIN`–`GRADUATION_YEAR_MAX` (the API's own range, checked
 * here rather than by the input's `min`/`max`, which a `noValidate` form
 * skips), or half a birthday or a day its month lacks (#4959). Shared by `/profile` and `/welcome`'s About
 * you, so the two refuse the same values in the same words.
 */
export function profileSaveProblem(
  body: ProfileSaveBody,
  draft: ProfileFields,
): ProfileSaveProblem | null {
  // A cleared name: the API refuses it ("Enter a name."), so the form says so
  // on the field instead of in a failed save's toast (#3392). Only a changed
  // name is in `body`, so a name that was never set doesn't block a save.
  if (body.display_name === "" || body.first_name === "") {
    return { field: "displayName" };
  }
  // Each part fits its field, but the API caps the two joined (2026-12-07).
  if (
    body.first_name !== undefined &&
    namePartsTooLong(body.first_name, body.last_name ?? "")
  ) {
    return { field: "nameTooLong" };
  }
  if (body.phone && !isPhoneNumber(body.phone)) return { field: "phone" };
  const year = body.graduation_year;
  if (
    year !== undefined &&
    year !== null &&
    (year < GRADUATION_YEAR_MIN || year > GRADUATION_YEAR_MAX)
  ) {
    return { field: "graduationYear" };
  }
  // Month and day go together; the year rides with them.
  if (body.birthday_visibility !== undefined) {
    const problem = birthdayDraftProblem(
      draft.birthday_month ?? null,
      draft.birthday_day ?? null,
      draft.birthday_year ?? null,
    );
    if (problem) return { field: "birthday", problem };
  }
  return null;
}
