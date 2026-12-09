/**
 * Your own Profile in the new Frapp (#6454 step 3D5, #7437; boards R9bBeside,
 * R9bStatus, R9bEdit, R9bLeave, R9bDraft, R9bPhones): the words both apps
 * show, the facts About draws, and the line that says what an unsaved edit
 * changed. Pure, so web's pane (`apps/web/frapp/profile/`) and the phone's
 * tab (`apps/mobile/frapp/profile/`) say the same thing in the same order.
 *
 * The draft and the save body are `profile-draft.ts`.
 */
import {
  type BirthdayVisibility,
  isDisplayNameLocked,
  parseBirthdayVisibility,
} from "@repo/validation";
import type { ProfileDraft, ProfileDraftField } from "./profile-draft";

export const OWN_PROFILE_WORDS = {
  title: "Profile",
  editTitle: "Edit profile",
  more: "More",
  editProfile: "Edit profile",
  setStatus: "Set a status",
  changePhoto: "Change photo",
  uploadPhoto: "Upload a photo",
  removePhoto: "Remove photo",
  settings: "Settings",
  tabs: "Profile sections",
  about: "About",
  points: "Points",
  hours: "Hours",
  cancel: "Cancel",
  save: "Save",
  /** A fact you haven't given, in its own place (R9bPhones, a new member). */
  add: "Add",
  /** After a birthday nobody else sees (R9bBeside). */
  onlyYou: "Only you",
  roles: "Roles",
  addRole: "Add role",
  moreRoles: (count: number) => `${count} more`,
  fewerRoles: "Fewer",
  noBio: "Add a line about yourself",
  loading: "Loading your profile",
  loadFailed: "Your profile didn't load. Check your connection.",
  retry: "Try again",
  // Edit profile's fields, in the board's order (R9bEdit).
  firstName: "First name",
  lastName: "Last name",
  nameLocked: "Your chapter set your name. Ask an officer to change it.",
  phone: "Phone",
  major: "Major",
  graduating: "Graduating",
  birthday: "Birthday",
  birthdayMonth: "Month",
  birthdayDay: "Day",
  birthdayYear: "Year",
  shareBirthday: "Share my birthday with my chapter",
  pronouns: "Pronouns",
  bio: "Bio",
  city: "City",
  company: "Company",
  saved: "Profile saved",
  saveFailed: "Your profile didn't save",
  // Set status (R9bStatus, R15Profile's status with an end).
  status: "Status",
  customStatus: "Set a custom status",
  customStatusPlaceholder: "At practice till 6",
  clearAfter: "Clear after",
  clearStatus: "Clear status",
  done: "Done",
  statusFailed: "Your status didn't change. Check your connection.",
  // The photo (R15Profile's photo menu).
  photoUpdated: "Photo updated",
  photoRemoved: "Photo removed",
  photoFailed: "Your photo didn't change",
  photoTooLarge: "That image is too large",
  photoWrongType: "That file isn't an image we accept",
  photoNeedsChapter: "Pick a chapter before adding a photo.",
} as const;

/** What each draft field is called in "You changed your major…". */
const FIELD_NAMES: Record<ProfileDraftField, string> = {
  firstName: "name",
  lastName: "name",
  pronouns: "pronouns",
  phone: "phone",
  major: "major",
  graduationYear: "graduating year",
  bio: "bio",
  city: "city",
  company: "company",
  birthdayMonth: "birthday",
  birthdayDay: "birthday",
  birthdayYear: "birthday",
  birthdayVisibility: "birthday",
};

/** Plural fields read "have", the rest "has": "your pronouns". */
const PLURAL = new Set(["pronouns"]);

/**
 * What the unsaved-changes guard says changed (R9bLeave): "You changed your
 * major and have not saved it." Fields compare trimmed, as the save does, so
 * a stray space is no change. `null` when nothing changed.
 */
export function unsavedChangesLine(
  original: ProfileDraft,
  draft: ProfileDraft,
): string | null {
  const names: string[] = [];
  for (const field of Object.keys(FIELD_NAMES) as ProfileDraftField[]) {
    if (draft[field].trim() === original[field].trim()) continue;
    const name = FIELD_NAMES[field];
    if (!names.includes(name)) names.push(name);
  }
  if (names.length === 0) return null;
  if (names.length > 2)
    return "You changed your profile and have not saved it.";
  const which = names.map((name) => `your ${name}`).join(" and ");
  const it = names.length === 1 && !PLURAL.has(names[0]!) ? "it" : "them";
  return `You changed ${which} and have not saved ${it}.`;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** One fact on About: its label, its value, or `null` for Add. */
export type OwnFact = {
  key:
    | "class"
    | "year"
    | "major"
    | "birthday"
    | "phone"
    | "email"
    | "city"
    | "company";
  label: string;
  value: string | null;
  /** "Only you", after a birthday nobody else sees. */
  note?: string;
};

/**
 * Your facts on About (R9bBeside, R9bPhones). Unlike another member's page,
 * where a fact they haven't given is left out, yours keeps its place and
 * reads Add, because most profiles are mostly empty and this is where you
 * fill them in (MANIFEST, Round 9 second pass). Nothing reads as zero.
 *
 * Your class is the chapter's to set, so it shows only when you have one;
 * so does your email, which you don't edit here. An alumnus leads with where
 * they are now, as their page does in the Directory.
 */
export function ownFacts(input: {
  profile: {
    isAlumni?: boolean;
    graduationYear?: number | null;
    major?: string | null;
    birthdayMonth?: number | null;
    birthdayDay?: number | null;
    birthdayVisibility?: string | null;
    phone?: string | null;
    email?: string | null;
    currentCity?: string | null;
    currentCompany?: string | null;
    orderNumber?: number | null;
  };
  /** The phone as people read it (`formatPhone`), or blank. */
  phoneShown: string;
  className: string | null;
  classWord: string;
  graduatingWord: string;
}): OwnFact[] {
  const { profile, className, classWord } = input;
  const text = (value: string | null | undefined) => value?.trim() || null;
  const facts: OwnFact[] = [];
  if (profile.isAlumni) {
    facts.push({
      key: "company",
      label: OWN_PROFILE_WORDS.company,
      value: text(profile.currentCompany),
    });
    facts.push({
      key: "city",
      label: OWN_PROFILE_WORDS.city,
      value: text(profile.currentCity),
    });
  }
  if (className) {
    const number =
      typeof profile.orderNumber === "number" ? profile.orderNumber : null;
    facts.push({
      key: "class",
      label: classWord,
      value: number !== null ? `${className}, number ${number}` : className,
    });
  }
  facts.push({
    key: "year",
    label: input.graduatingWord,
    value:
      typeof profile.graduationYear === "number"
        ? String(profile.graduationYear)
        : null,
  });
  facts.push({
    key: "major",
    label: OWN_PROFILE_WORDS.major,
    value: text(profile.major),
  });
  const month = profile.birthdayMonth;
  const day = profile.birthdayDay;
  const hasBirthday =
    typeof month === "number" &&
    month >= 1 &&
    month <= 12 &&
    typeof day === "number";
  facts.push({
    key: "birthday",
    label: OWN_PROFILE_WORDS.birthday,
    value: hasBirthday ? `${MONTHS[month - 1]} ${day}` : null,
    ...(hasBirthday && profile.birthdayVisibility !== "chapter"
      ? { note: OWN_PROFILE_WORDS.onlyYou }
      : {}),
  });
  facts.push({
    key: "phone",
    label: OWN_PROFILE_WORDS.phone,
    value: text(input.phoneShown),
  });
  const email = text(profile.email);
  if (email) facts.push({ key: "email", label: "Email", value: email });
  return facts;
}

/** The draft field an Add opens Edit profile on, so the cursor lands there. */
export const ADD_FOCUS: Record<OwnFact["key"], ProfileDraftField | null> = {
  class: null,
  year: "graduationYear",
  major: "major",
  birthday: "birthdayMonth",
  phone: "phone",
  email: null,
  city: "city",
  company: "company",
};

/** Your own `GET /v1/users/me`, as much as Profile reads. */
export type OwnProfile = {
  id: string;
  displayName: string | null;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  phone: string | null;
  pronouns: string | null;
  major: string | null;
  bio: string | null;
  graduationYear: number | null;
  currentCity: string | null;
  currentCompany: string | null;
  birthdayMonth: number | null;
  birthdayDay: number | null;
  birthdayYear: number | null;
  birthdayVisibility: BirthdayVisibility;
  photoUrl: string | null;
  /** The chapter locks your name (#5801): Edit profile shows it read-only. */
  nameLocked: boolean;
};

function field(data: Record<string, unknown>, key: string): string | null {
  const value = data[key];
  return typeof value === "string" ? value : null;
}

function count(data: Record<string, unknown>, key: string): number | null {
  const value = data[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * `GET /v1/users/me`, narrowed at runtime (the route carries no response
 * schema, so the generated type is `never`). `null` before the first answer.
 */
export function ownProfileOf(data: unknown): OwnProfile | null {
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  const id = field(row, "id");
  if (!id) return null;
  return {
    id,
    displayName: field(row, "display_name"),
    firstName: field(row, "first_name"),
    lastName: field(row, "last_name"),
    email: field(row, "email"),
    phone: field(row, "phone"),
    pronouns: field(row, "pronouns"),
    major: field(row, "major"),
    bio: field(row, "bio"),
    graduationYear: count(row, "graduation_year"),
    currentCity: field(row, "current_city"),
    currentCompany: field(row, "current_company"),
    birthdayMonth: count(row, "birthday_month"),
    birthdayDay: count(row, "birthday_day"),
    birthdayYear: count(row, "birthday_year"),
    birthdayVisibility: parseBirthdayVisibility(
      field(row, "birthday_visibility"),
    ),
    photoUrl: field(row, "avatar_url"),
    nameLocked: isDisplayNameLocked(data),
  };
}
