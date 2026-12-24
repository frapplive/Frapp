import type { BirthdayVisibility } from '@repo/validation';

/**
 * The only user columns a display surface needs: who this is, what to call
 * them, and what to draw. Deliberately excludes every PII column on {@link
 * User} — `email`, `phone`, `bio`, `graduation_year`, `current_city`,
 * `current_company` — because the chat surface resolves author and DM names on
 * the client, and a display concern must not be the reason a member's contact
 * details reach another member's device (#1000, #986).
 *
 * `display_name` is `NOT NULL DEFAULT ''` in the schema, so an empty string is
 * the real "no name set" case; consumers treat it as unresolved. A deleted
 * account already reads `'Deleted User'` (the `anonymize_user` RPC writes it),
 * so it needs no special handling here.
 */
export interface UserDisplayIdentity {
  id: string;
  display_name: string;
  avatar_url: string | null;
}

/**
 * A birthday its member shares with their chapter (#4959), for the calendar
 * and the birthday post: who, and the month and day. Never the year.
 */
export interface UserSharedBirthday {
  id: string;
  display_name: string;
  avatar_url: string | null;
  birthday_month: number;
  birthday_day: number;
}

/** A user's name and address, for officer-facing exports such as the roster. */
export interface UserContact {
  id: string;
  display_name: string;
  email: string;
  /** Their other emails and the preferred one, as on {@link User}. */
  contact_email?: string | null;
  contact_emails?: string[];
}

export interface User {
  id: string;
  supabase_auth_id: string;
  email: string;
  /**
   * The one of `contact_emails` they prefer to be reached at, or null for
   * `email` (#8944). Read both through `preferredEmail` and `otherEmails`
   * (`@repo/validation`). Optional so fixtures that predate them still
   * type-check.
   */
  contact_email?: string | null;
  /** Emails they added beside `email`, each proved by a code. */
  contact_emails?: string[];
  /**
   * What an active member gave the setting contact emails replaced: shown to
   * nobody, and dropped with `alumni-email.service.ts` (#8949).
   */
  alumni_email?: string | null;
  display_name: string;
  /**
   * First and last name (2026-12-07), kept beside `display_name`: the member
   * sets them on their profile, and any write of the name alone splits it on
   * its last word (`users_keep_name_parts`). Last name is null for a one-word
   * name. Optional so fixtures that predate them still type-check.
   */
  first_name?: string | null;
  last_name?: string | null;
  /**
   * When the member last confirmed their first and last name on setup's Your
   * room (#8209); null until they do. Set, only an officer holding
   * `roles:manage` changes the name. Optional so fixtures that predate it
   * still type-check.
   */
  name_confirmed_at?: string | null;
  avatar_url: string | null;
  bio: string | null;
  graduation_year: number | null;
  /** Free text, like "Mechanical Engineering". Added 2026-11-06. */
  major: string | null;
  /**
   * Free text, like "she/her" (#6780), or null. Only they set it; it shows
   * after the line under their name. Optional so fixtures that predate it
   * still type-check.
   */
  pronouns?: string | null;
  current_city: string | null;
  current_company: string | null;
  /**
   * The member's own phone number (#3711), stored E.164 when it is a valid number (#5798), or null. Only
   * they set it; it shows on their profile in every chapter they are in.
   * Optional so fixtures that predate it still type-check.
   */
  phone?: string | null;
  /**
   * The member's birthday (#4959): month (1-12) and day, both set or both
   * null, and an optional year no surface shows to anyone but them. Only they
   * set it. Optional so fixtures that predate it still type-check.
   */
  birthday_month?: number | null;
  birthday_day?: number | null;
  birthday_year?: number | null;
  /**
   * Who may see the birthday: `'chapter'` (members of their chapters, on the
   * profile, the calendar and the chapter's birthday post) or `'nobody'`, the
   * default.
   */
  birthday_visibility?: BirthdayVisibility;
  /**
   * Persisted active chapter. `custom_access_token_hook` stamps it into the
   * access token as the `active_chapter_id` claim; null means "auto-resolve if
   * the user has exactly one membership" (see spec/behavior/multi-tenancy.md).
   */
  active_chapter_id: string | null;
  /**
   * Tombstone marker set by the `anonymize_user` RPC. A non-null value means
   * the account was deleted: PII columns hold the "Deleted User"
   * representation and the Supabase Auth account is gone (or about to be —
   * auth deletion runs last and retries against this same row). See
   * spec/behavior/data-retention.md "Individual Account Deletion".
   */
  deleted_at: string | null;
  /**
   * When this user last accepted the Terms of Service and Privacy Policy, and
   * which `LEGAL_POLICY_VERSION` they accepted. Null means never. Stamped only
   * by `LegalAcceptanceService`, from the session and the server clock
   * (spec/behavior/legal.md § Acceptance record). Optional, like the chapter
   * columns it mirrors, so fixtures that predate it still type-check.
   */
  legal_accepted_at?: string | null;
  legal_policy_version?: string | null;
  /**
   * The newest What's new entry any of this member's devices has shown, as a
   * `releaseNoteVersion` (#4043). Moved forward only, by `UserService`.
   * Optional so fixtures that predate it still type-check.
   */
  whats_new_seen_version?: string | null;
  /**
   * When this person first walked through the front door after joining
   * (#6560), or null: the door opens once per person, across devices and
   * chapters. Set once by `UserService.markFrontDoorSeen`, never cleared.
   * Optional so fixtures that predate it still type-check.
   */
  front_door_seen_at?: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * The two `users` fields an officer may correct on another member's profile
 * (#4367): a field left out is unchanged, and a `null` year clears it.
 * `spec/behavior/members.md` § Profiles (Officer corrections).
 */
export interface UserProfileCorrection {
  display_name?: string;
  graduation_year?: number | null;
}

/** The emails a person added, and the one they prefer (null: sign-in). */
export type ContactEmails = Required<
  Pick<User, 'contact_email' | 'contact_emails'>
>;

/** A row of `contact_email_codes`: one code sent for `users.contact_emails`. */
export interface ContactEmailCode {
  id: string;
  user_id: string;
  email: string;
  code_salt: string;
  code_hash: string;
  ip_hash: string | null;
  attempts: number;
  expires_at: string;
  closed_at: string | null;
  outcome: 'verified' | 'superseded' | 'exhausted' | null;
  created_at: string;
}

/** What {@link UserProfileCorrection}'s locked write answered (#4484). */
export type UserProfileCorrectionOutcome =
  'written' | 'other_chapter' | 'not_member' | 'missing';
