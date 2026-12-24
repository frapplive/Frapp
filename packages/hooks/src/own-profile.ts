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
  emailReach,
  type EmailsOfUser,
  HIDDEN_BY_APPLE,
  isDisplayNameLocked,
  otherEmails,
  parseBirthdayVisibility,
  preferredEmail,
  PROFILE_FIELD_COPY,
  showsAfterGraduation,
} from "@repo/validation";
import { isRecord, num, str } from "./narrow";
import type { ProfileDraft, ProfileDraftField } from "./profile-draft";

export const OWN_PROFILE_WORDS = {
  title: "Profile",
  editTitle: "Edit profile",
  more: "More",
  editProfile: "Edit profile",
  setStatus: "Set a status",
  changePhoto: "Change photo",
  uploadPhoto: "Upload a photo",
  // The phone's photo sheet (R15Profile): take one or choose one.
  takePhoto: "Take a photo",
  choosePhoto: "Choose from your photos",
  removePhoto: "Remove photo",
  settings: "Settings",
  /** The web Profile's gear, whose rows are you; Settings is the account menu's. */
  profileSettings: "Profile settings",
  about: "About",
  points: "Points",
  hours: "Hours",
  cancel: "Cancel",
  save: "Save",
  /** A chapter field you haven't filled, on your Profile's card, its only editor. */
  add: "Add",
  /** After a birthday nobody else sees (R9bBeside). */
  onlyYou: "Only you",
  roles: "Roles",
  addRole: "Add role",
  /** After the three roles your Profile's card names (Paul, 2026-12-14). */
  andMoreRoles: (count: number) => `and ${count} more`,
  loading: "Loading your profile",
  loadFailed: "Your profile didn't load. Check your connection.",
  retry: "Try again",
  // Edit profile's fields, in the board's order (R9bEdit). The labels every
  // profile form shares are `PROFILE_FIELD_COPY`'s, so a wording fix lands on
  // every form (`spec/ui/design-system/writing.md` § Form copy); the words
  // here are the ones it doesn't have.
  firstName: PROFILE_FIELD_COPY.firstName.label,
  lastName: PROFILE_FIELD_COPY.lastName.label,
  /** The lock's hover word beside a name the chapter set (#7898 row 11). */
  nameLocked: "Set by your chapter",
  /** Your name as a fact on Edit profile, while it is locked. */
  name: "Name",
  /** The chapter's own fields on your Profile (#7898 row 3). */
  moreDetails: "More details",
  /** Profile's own pick of the roles a member gives themselves (#7898 row 2). */
  pickRoles: "Pick your roles",
  phone: PROFILE_FIELD_COPY.phone.label,
  email: "Email",
  otherEmail: "Other email",
  major: PROFILE_FIELD_COPY.major.label,
  /**
   * The board's word (R9bEdit), and the label of the fact it fills on About
   * (`DIRECTORY_WORDS.graduating`), where today's forms say "Grad year".
   */
  graduating: "Graduating",
  birthday: "Birthday",
  birthdayMonth: "Month",
  birthdayDay: "Day",
  birthdayYear: "Year",
  /** The month list's first row, which clears month, day and year at once. */
  noBirthday: "No birthday",
  shareBirthday: "Share my birthday with my chapter",
  pronouns: PROFILE_FIELD_COPY.pronouns.label,
  bio: PROFILE_FIELD_COPY.bio.label,
  city: PROFILE_FIELD_COPY.city.label,
  company: PROFILE_FIELD_COPY.company.label,
  saved: "Profile saved",
  saveFailed: "Your profile didn't save",
  // Set status (R9bStatus, R15Profile's status with an end).
  status: "Status",
  customStatus: "Set a custom status",
  customStatusPlaceholder: "At practice till 6",
  clearAfter: "Clear after",
  /** Do Not Disturb's length, under its row on the phone (R15Profile). */
  howLong: "How long",
  clearStatus: "Clear status",
  done: "Done",
  statusFailed: "Your status didn't change.",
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
] as const;

/**
 * Edit profile's month list: "No birthday" first, whose blank value clears
 * the whole birthday (the form clears day and year with it, and
 * `profilePatch` sends all three as null), then January to December.
 */
export const BIRTHDAY_MONTH_OPTIONS: readonly {
  value: string;
  label: string;
}[] = [
  { value: "", label: OWN_PROFILE_WORDS.noBirthday },
  ...MONTHS.map((month, index) => ({ value: String(index + 1), label: month })),
];

/**
 * Whether City and Company show, on About and in Edit profile: the shared
 * rule (`showsAfterGraduation`, `spec/behavior/members.md` § Profiles), from
 * the graduation year on, or while either holds a value. It reads the
 * SAVED city and company, so clearing one mid-edit doesn't hide its field,
 * and the saved year or the one typed (`typedYear`), so a year typed in
 * shows them before Save and a saved one keeps them.
 */
export function showsCityAndCompany(
  profile: {
    graduationYear?: number | null;
    currentCity?: string | null;
    currentCompany?: string | null;
  },
  typedYear?: string,
  now: Date = new Date(),
): boolean {
  const typed = typedYear?.trim() ?? "";
  const years = [
    profile.graduationYear ?? null,
    /^\d+$/.test(typed) ? Number(typed) : null,
  ];
  return years.some((graduationYear) =>
    showsAfterGraduation(
      {
        graduationYear,
        city: profile.currentCity,
        company: profile.currentCompany,
      },
      now,
    ),
  );
}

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
 * Your facts on your Profile's card (R9bBeside). One you haven't given
 * comes back with a null value, and both apps leave it out, as another
 * member's page does: Paul, 2026-12-14, changing the Round 9 "Add" rows (an
 * empty profile read as a wall of Adds); Edit profile reaches every field.
 * Nothing reads as zero.
 *
 * Your class is the chapter's to set, so it shows only when you have one;
 * so does your email, which you don't edit here. From your graduation year
 * on (`showsCityAndCompany`, the rule Edit profile draws its fields by),
 * you lead with where you are now, as an alumnus's page does in the
 * Directory.
 */
export function ownFacts(input: {
  profile: {
    graduationYear?: number | null;
    major?: string | null;
    birthdayMonth?: number | null;
    birthdayDay?: number | null;
    birthdayVisibility?: string | null;
    phone?: string | null;
    /** The one you prefer, then the others you share (#8944). */
    email?: string | null;
    otherEmails?: readonly string[];
    currentCity?: string | null;
    currentCompany?: string | null;
  };
  /** The phone as people read it (`formatPhone`), or blank. */
  phoneShown: string;
  className: string | null;
  classWord: string;
  graduatingWord: string;
  /** Today, for the graduation-year rule; tests pin it. */
  now?: Date;
}): OwnFact[] {
  const { profile, className, classWord } = input;
  const text = (value: string | null | undefined) => value?.trim() || null;
  const facts: OwnFact[] = [];
  if (showsCityAndCompany(profile, undefined, input.now)) {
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
  // The class alone: a typed order number decides nothing since #6529, so
  // it isn't shown (Paul, 2026-12-10).
  if (className) {
    facts.push({ key: "class", label: classWord, value: className });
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
  // As their card shows it: Apple's relay by name, a stand-in as no email.
  const email = text(profile.email);
  const reach = emailReach(email);
  if (email && reach !== "none") {
    facts.push({
      key: "email",
      label: OWN_PROFILE_WORDS.email,
      value: reach === "hidden" ? HIDDEN_BY_APPLE : email,
    });
  }
  for (const other of profile.otherEmails ?? []) {
    facts.push({
      key: "email",
      label: OWN_PROFILE_WORDS.otherEmail,
      value: other,
    });
  }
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
  otherEmails: string[];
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

/**
 * `GET /v1/users/me`'s fields, narrowed at runtime (the route carries no
 * response schema, so the generated type is `never`), without asking for an
 * id: today's phone Profile (`selectViewerProfile` in
 * `apps/mobile/lib/more/profile.ts`) builds on it, with its own initials. A
 * blank string reads as unset, like a missing one. `null` for no record.
 */
export function ownProfileFields(data: unknown): Omit<OwnProfile, "id"> | null {
  if (!isRecord(data)) return null;
  const emails = ownEmailsOf(data);
  return {
    displayName: str(data, "display_name"),
    firstName: str(data, "first_name"),
    lastName: str(data, "last_name"),
    email: (emails && preferredEmail(emails)) || null,
    otherEmails: emails ? otherEmails(emails) : [],
    phone: str(data, "phone"),
    pronouns: str(data, "pronouns"),
    major: str(data, "major"),
    bio: str(data, "bio"),
    graduationYear: num(data, "graduation_year"),
    currentCity: str(data, "current_city"),
    currentCompany: str(data, "current_company"),
    birthdayMonth: num(data, "birthday_month"),
    birthdayDay: num(data, "birthday_day"),
    birthdayYear: num(data, "birthday_year"),
    birthdayVisibility: parseBirthdayVisibility(
      str(data, "birthday_visibility"),
    ),
    photoUrl: str(data, "avatar_url"),
    nameLocked: isDisplayNameLocked(data),
  };
}

/** Your emails off your own row, or `null` before it is read. */
export function ownEmailsOf(data: unknown): EmailsOfUser | null {
  if (!isRecord(data)) return null;
  const added = data.contact_emails;
  return {
    email: str(data, "email") ?? "",
    contact_email: str(data, "contact_email"),
    contact_emails: Array.isArray(added)
      ? added.filter((address) => typeof address === "string")
      : [],
  };
}

/** Your own `GET /v1/users/me`, as Profile reads it. `null` before the first answer. */
export function ownProfileOf(data: unknown): OwnProfile | null {
  const fields = ownProfileFields(data);
  const id = isRecord(data) ? str(data, "id") : null;
  return fields && id ? { id, ...fields } : null;
}

/** How many roles your Profile's card names before "and N more". */
const PROFILE_ROLES_NAMED = 3;

/**
 * Your Profile card's Roles row, on both apps (Paul, 2026-12-14: "if it's
 * gonna say roles, just show me the roles"): the first three names as
 * words, then "and N more" for the rest, which a press on the row lists.
 * With no roles the row reads Add role, drawn only for someone who may give
 * themselves one. `spoken` names every role.
 */
export function profileRolesLine(roles: readonly { name: string }[]): {
  line: string;
  more: string | null;
  spoken: string;
} {
  const named = roles.slice(0, PROFILE_ROLES_NAMED).map((role) => role.name);
  const hidden = roles.length - named.length;
  return {
    line: named.join(", ") || OWN_PROFILE_WORDS.addRole,
    more: hidden > 0 ? OWN_PROFILE_WORDS.andMoreRoles(hidden) : null,
    spoken: `${OWN_PROFILE_WORDS.roles}: ${roles.map((role) => role.name).join(", ") || OWN_PROFILE_WORDS.addRole}`,
  };
}
