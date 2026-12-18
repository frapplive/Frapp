import type { components } from "@repo/api-sdk";
import {
  formatPhone,
  formatPhoneInput,
  normalizePhone,
} from "@repo/formatting";
import {
  BIRTHDAY_VISIBILITY_DEFAULT,
  birthdayDraftProblem,
  type BirthdayDraftProblem,
  type BirthdayVisibility,
  DISPLAY_NAME_MAX_LENGTH,
  GRADUATION_YEAR_MAX,
  GRADUATION_YEAR_MESSAGE,
  GRADUATION_YEAR_MIN,
  isPhoneNumber,
  keepsTypedValue,
  MAJOR_MAX_LENGTH,
  nameParts,
  namePartsTooLong,
  realNamePartProblem,
  REAL_NAME_COPY,
  parseBirthdayVisibility,
  parseGraduationYear,
  PHONE_INVALID_MESSAGE,
  tooLongRefusal,
} from "@repo/validation";

/**
 * A member's own profile draft, the one rule every Edit profile form runs
 * (#7437): the draft a member types into, and the `PATCH /v1/users/me` body
 * it becomes. Pure, so the rules are tested here and the forms only wire them
 * up. Used by the phone's Edit sheet (s15, #3387) and s03's About you, and by
 * the new Frapp's Profile on both apps.
 *
 * Every field is a string while it is being typed, the graduation year
 * included: a half-typed "20" is a draft, not a number.
 */
export type ProfileDraft = {
  /** First and last name (2026-12-07); the API joins them into the shown name. */
  firstName: string;
  lastName: string;
  /** Free text (#6780), or one of `PRONOUN_SUGGESTIONS` tapped in. */
  pronouns: string;
  phone: string;
  major: string;
  graduationYear: string;
  bio: string;
  city: string;
  company: string;
  /** The birthday (#4959), typed as digits: month, day, optional year. */
  birthdayMonth: string;
  birthdayDay: string;
  birthdayYear: string;
  /** `chapter` or `nobody`, set by the sheet's segmented control. */
  birthdayVisibility: string;
};

/**
 * The `PATCH /v1/users/me` body, the generated `UpdateUserDto`, so a renamed
 * field fails to compile here rather than going quietly unsent.
 */
export type ProfilePatch = components["schemas"]["UpdateUserDto"];

/**
 * The stored profile a draft opens on: the fields of the phone's
 * `ViewerProfile` (`apps/mobile/lib/more/profile.ts`) and web's narrowed
 * `/v1/users/me` that the draft edits.
 */
export type ProfileDraftSource = {
  displayName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  pronouns?: string | null;
  phone?: string | null;
  major?: string | null;
  bio?: string | null;
  graduationYear?: number | null;
  currentCity?: string | null;
  currentCompany?: string | null;
  birthdayMonth?: number | null;
  birthdayDay?: number | null;
  birthdayYear?: number | null;
  birthdayVisibility?: string | null;
};

export type ProfileDraftField = keyof ProfileDraft;

export type ProfilePatchResult =
  | { ok: true; patch: ProfilePatch }
  | { ok: false; field: ProfileDraftField; message: string };

export const NAME_REQUIRED_MESSAGE = "Your name can't be empty.";
// The year refusal is `@repo/validation`'s, shared with an officer's correction.
export { GRADUATION_YEAR_MESSAGE };
const MAJOR_TOO_LONG_MESSAGE = `Keep your major under ${MAJOR_MAX_LENGTH} characters.`;

/** What the sheet opens on: the profile as it stands, blanks for unset. */
export function draftFromProfile(
  profile: ProfileDraftSource | null,
): ProfileDraft {
  // The stored parts, or the name split as the database splits it when the
  // response has neither (an API without them yet), so the sheet never opens
  // blank for a member who has a name.
  const name = nameParts({
    display_name: profile?.displayName,
    first_name: profile?.firstName,
    last_name: profile?.lastName,
  });
  return {
    firstName: name.first,
    lastName: name.last,
    pronouns: profile?.pronouns ?? "",
    // Shown formatted, as the field formats what is typed (#5798).
    phone: formatPhone(profile?.phone),
    major: profile?.major ?? "",
    bio: profile?.bio ?? "",
    graduationYear:
      profile?.graduationYear === null || profile?.graduationYear === undefined
        ? ""
        : String(profile.graduationYear),
    city: profile?.currentCity ?? "",
    company: profile?.currentCompany ?? "",
    birthdayMonth: digits(profile?.birthdayMonth),
    birthdayDay: digits(profile?.birthdayDay),
    birthdayYear: digits(profile?.birthdayYear),
    birthdayVisibility: profile?.birthdayVisibility ?? "nobody",
  };
}

/** The draft field each part of a birthday refusal lands on. */
const BIRTHDAY_DRAFT_FIELD: Record<
  BirthdayDraftProblem["field"],
  ProfileDraftField
> = {
  month: "birthdayMonth",
  day: "birthdayDay",
  year: "birthdayYear",
};

function digits(value: number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

/**
 * A typed whole number, `null` for blank, and `NaN` for anything else, which
 * `birthdayDraftProblem` refuses on that field.
 */
function typedNumber(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  return /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
}

/**
 * The body to send, holding only the fields the member changed, or the first
 * field that can't be sent and why.
 *
 * Only changes are sent so a save from the phone can't write back a value
 * another device changed after this sheet opened. Values are trimmed, and a
 * field compares as unchanged when only its surrounding spaces differ.
 *
 * - The first name can't be cleared (the API refuses it, "Enter a name."):
 *   every surface that names a member (the directory, chat, the roster) would
 *   fall back to an id-shaped label. Nor can the two parts joined pass the
 *   API's cap, which each field's own `maxLength` doesn't catch.
 * - A blank graduation year clears it (`null`); anything else must be a whole
 *   year the API will take, so the refusal comes before a round trip that
 *   would only end in a 400.
 * - The phone (#3711) may be cleared (`null`); anything else must read as a
 *   phone number (`isPhoneNumber`), the rule the API applies.
 * - Major, bio, city and company may be cleared; an empty string reads back as "Not
 *   set" (`lib/more/narrow.ts` `str`).
 */
export function profilePatch(
  original: ProfileDraft,
  draft: ProfileDraft,
): ProfilePatchResult {
  const patch: ProfilePatch = {};

  // First and last name go together whenever either changed (2026-12-07),
  // so the API saves the name as the member split it.
  const first = draft.firstName.trim();
  const last = draft.lastName.trim();
  const nameChanged =
    first !== original.firstName.trim() || last !== original.lastName.trim();
  if (first.length === 0) {
    return { ok: false, field: "firstName", message: NAME_REQUIRED_MESSAGE };
  }
  if (nameChanged && namePartsTooLong(first, last)) {
    return {
      ok: false,
      field: "firstName",
      message: tooLongRefusal("your name", DISPLAY_NAME_MAX_LENGTH),
    };
  }
  // The real-name rule Your room holds (#8209), which the API also checks.
  if (nameChanged && realNamePartProblem(first) === "not-a-name") {
    return { ok: false, field: "firstName", message: REAL_NAME_COPY.notAName };
  }
  if (nameChanged && last && realNamePartProblem(last) === "not-a-name") {
    return { ok: false, field: "lastName", message: REAL_NAME_COPY.notAName };
  }
  if (nameChanged) {
    patch.first_name = first;
    patch.last_name = last || null;
  }

  // Compared and sent normalized (#5798): the API stores E.164 either way.
  const phone = normalizePhone(draft.phone);
  if (phone !== normalizePhone(original.phone)) {
    if (phone.length > 0 && !isPhoneNumber(phone)) {
      return { ok: false, field: "phone", message: PHONE_INVALID_MESSAGE };
    }
    patch.phone = phone.length > 0 ? phone : null;
  }

  if (draft.graduationYear.trim() !== original.graduationYear.trim()) {
    const year = parseGraduationYear(draft.graduationYear);
    if (year === undefined) {
      return {
        ok: false,
        field: "graduationYear",
        message: GRADUATION_YEAR_MESSAGE,
      };
    }
    patch.graduation_year = year;
  }

  const major = draft.major.trim();
  if (major !== original.major.trim()) {
    // The field stops at the cap (`maxLength`); this covers a paste that
    // somehow lands past it, which the API would refuse with a 400.
    if (major.length > MAJOR_MAX_LENGTH) {
      return { ok: false, field: "major", message: MAJOR_TOO_LONG_MESSAGE };
    }
    patch.major = major;
  }

  // The birthday (#4959): month and day together, or both blank to clear
  // it (and its year). Sent whole whenever any part changed, so the API checks
  // the day against the month and year as one.
  const birthdayChanged = (
    ["birthdayMonth", "birthdayDay", "birthdayYear"] as const
  ).some((key) => draft[key].trim() !== original[key].trim());
  if (birthdayChanged) {
    // Non-digit text is a part that isn't a number: NaN fails its check.
    const month = typedNumber(draft.birthdayMonth);
    const day = typedNumber(draft.birthdayDay);
    const year = typedNumber(draft.birthdayYear);
    const problem = birthdayDraftProblem(month, day, year);
    if (problem) {
      // On the part that is wrong, so it shows when the member leaves it.
      return {
        ok: false,
        field: BIRTHDAY_DRAFT_FIELD[problem.field],
        message: problem.message,
      };
    }
    const cleared = month === null && day === null && year === null;
    patch.birthday_month = cleared ? null : month;
    patch.birthday_day = cleared ? null : day;
    patch.birthday_year = cleared ? null : year;
  }
  if (draft.birthdayVisibility !== original.birthdayVisibility) {
    patch.birthday_visibility = parseBirthdayVisibility(
      draft.birthdayVisibility,
    );
  }

  // Pronouns (#6780) may be cleared: blank is sent as null, which the API
  // stores. The field stops at the cap, which the API also refuses past.
  const pronouns = draft.pronouns.trim();
  if (pronouns !== original.pronouns.trim()) {
    patch.pronouns = pronouns.length > 0 ? pronouns : null;
  }

  const bio = draft.bio.trim();
  if (bio !== original.bio.trim()) patch.bio = bio;
  const city = draft.city.trim();
  if (city !== original.city.trim()) patch.current_city = city;
  const company = draft.company.trim();
  if (company !== original.company.trim()) patch.current_company = company;

  return { ok: true, patch };
}

/** Whether a patch would change anything, which is what enables Save. */
export function hasChanges(patch: ProfilePatch): boolean {
  return Object.keys(patch).length > 0;
}

/**
 * The fields a member has typed into, as typed. The sheet shows them over the
 * live profile (`{ ...original, ...edits }`), so every field the member left
 * alone shows the profile as it stands.
 */
export type ProfileEdits = Partial<ProfileDraft>;

/**
 * `edits` with `field` typed to `value`. A field typed to the profile's value
 * leaves `edits`, so it follows the profile again.
 */
export function applyEdit(
  edits: ProfileEdits | null,
  original: ProfileDraft,
  field: ProfileDraftField,
  value: string,
): ProfileEdits {
  const next: ProfileEdits = { ...edits };
  if (value === original[field]) delete next[field];
  else next[field] = value;
  return next;
}

/**
 * `edits` carried over a profile that moved from `previous` to `next` (a
 * refetch of `/v1/users/me`, such as a return to the app once the cached
 * profile is five minutes stale): a field whose profile value moved stays
 * typed only while it changes `previous`, the value it was typed against, so
 * one that held no change follows `next`.
 *
 * "No change" is `profilePatch`'s: trimmed. So a stray trailing space doesn't
 * pin the old value for a later save to write back over the newer one. The
 * rule is `keepsTypedValue` in `@repo/validation`, which web `/profile` runs
 * too (#3392).
 */
export function rebaseEdits(
  edits: ProfileEdits | null,
  previous: ProfileDraft,
  next: ProfileDraft,
): ProfileEdits | null {
  if (edits === null) return null;
  const kept: ProfileEdits = {};
  for (const [field, value] of Object.entries(edits) as [
    ProfileDraftField,
    string,
  ][]) {
    if (keepsTypedValue(value, previous[field], next[field])) {
      kept[field] = value;
    }
  }
  return kept;
}

/** Whether two drafts hold the same values, field by field. */
export function sameDraft(a: ProfileDraft, b: ProfileDraft): boolean {
  return (Object.keys(a) as ProfileDraftField[]).every(
    (field) => a[field] === b[field],
  );
}

/**
 * `profilePatch` for s03's About you (#5284): the same rules and the same
 * refusals as the Edit sheet, over the fields that step asks. The name isn't
 * on the step (the screen before it saved it), so it is held equal on both
 * sides and is never sent or refused here.
 */
export function aboutYouPatch(
  original: ProfileDraft,
  draft: ProfileDraft,
): ProfilePatchResult {
  const held = {
    firstName: "-",
    lastName: "",
    bio: "",
    city: "",
    company: "",
  };
  return profilePatch({ ...original, ...held }, { ...draft, ...held });
}

/**
 * The phone as typed, formatted as it goes (#5798). `onChangeText` reports no
 * caret, so it is worked out from the text before. Shared by the Edit sheet
 * and s03's About you.
 */
export function typedPhone(value: string, previous: string): string {
  return formatPhoneInput(value, undefined, previous).value;
}

/**
 * The phone once the member leaves the field: a 7-digit local number reads
 * `555-0142`, not half-grouped as a longer one (#5798). `null` when there is
 * nothing to tidy.
 */
export function tidiedPhone(phone: string): string | null {
  const tidy = formatPhone(phone);
  return tidy === phone ? null : tidy;
}

/**
 * Web's legacy `/profile` and `/welcome` (`apps/web/components/profile/`),
 * which hold the stored types rather than typed strings. The same diff rule as
 * `profilePatch` above, kept beside it until the cutover deletes those pages
 * (#6440).
 */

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
 * was loaded, as `profilePatch` above does for a typed draft.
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
