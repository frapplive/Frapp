import { GRADUATION_YEAR_MIN } from "./field-limits";

/**
 * The member profile form's labels and placeholders, shared by web `/profile`
 * and the mobile Edit profile sheet so the two can't drift apart.
 *
 * The rules they follow are `spec/ui/design-system/writing.md` § Form copy: a
 * placeholder never asks for what another field holds, never repeats its own
 * label, and says nothing a label already said. The bio used to ask for
 * "Major, year, anything brothers should know." right above a graduation year
 * field, before major had a field of its own (2026-11-06).
 */
export const PROFILE_FIELD_COPY = {
  displayName: { label: "Name", placeholder: "First and last name" },
  // The name as two fields (2026-12-07): fraternal order sorts by last name,
  // and the name every surface shows is the two joined.
  firstName: { label: "First name" },
  lastName: { label: "Last name" },
  major: {
    label: "Major",
    placeholder: "e.g. Mechanical Engineering",
    // The chapter's majors offered under the field (#5778), so a member
    // picks the spelling the chapter already pings instead of a near twin.
    suggestionsLabel: "Majors in your chapter",
  },
  // Optional (#6780): typed freely, or one of the suggestions under the
  // field, which fill it in. Shown after the line under a member's name.
  pronouns: {
    label: "Pronouns",
    placeholder: "Add your pronouns",
    suggestionsLabel: "Suggested pronouns",
  },
  // Optional, and the member's alone (#3711): leaving it empty keeps it off
  // their profile, which the hint under the field says.
  phone: {
    label: "Phone",
    placeholder: "(518) 555-0142",
    hint: "Members of your chapter see it on your profile.",
  },
  // "Grad year" fits beside Major on a phone; the full name is what a screen
  // reader announces.
  graduationYear: {
    label: "Grad year",
    accessibleLabel: "Graduation year",
    placeholder: "YYYY",
  },
  bio: {
    label: "Bio",
    placeholder: "Hometown, hidden talent, go-to late-night order.",
  },
  city: { label: "City", placeholder: "Where you live now" },
  company: { label: "Company", placeholder: "Where you work" },
} as const;

/**
 * The pronouns offered as chips under the field (#6780), the three most apps
 * suggest (Pinterest, TikTok, Handshake). Tapping one fills the field;
 * anything else is typed.
 */
export const PRONOUN_SUGGESTIONS = ["she/her", "he/him", "they/them"] as const;

/**
 * The line under a member's name with their pronouns after it, Pinterest and
 * Discord style: "Fall 2025 · she/her". Blank parts are left out, and an
 * empty result means the line isn't drawn.
 */
export function withPronouns(
  line: string | null | undefined,
  pronouns: string | null | undefined,
): string {
  return [line?.trim(), pronouns?.trim()].filter(Boolean).join(" · ");
}

/** The heading over City and Company, which exist for the alumni directory. */
export const PROFILE_ALUMNI_SECTION = {
  title: "After graduation",
  hint: "Shown in the alumni directory.",
} as const;

/**
 * Whether a profile form shows the after-graduation fields (City, Company).
 * An undergrad doesn't see them: they appear from the graduation year itself
 * on, so a year still ahead, or none entered yet, hides them (Paul,
 * 2026-11-06). A field that already holds a value always shows, so a member
 * can still see what the directory holds and clear it.
 */
export function showsAfterGraduation(
  profile: {
    graduationYear: number | null;
    city?: string | null;
    company?: string | null;
  },
  now: Date = new Date(),
): boolean {
  if (profile.city?.trim() || profile.company?.trim()) return true;
  // A year short of the range is one still being typed ("202"), not entered.
  return (
    profile.graduationYear !== null &&
    profile.graduationYear >= GRADUATION_YEAR_MIN &&
    profile.graduationYear <= now.getFullYear()
  );
}
