import { needsName } from '@repo/validation';

/**
 * Whether someone joining a chapter may already be in it under another
 * account (#5775). A person who signs in with Apple's Hide My Email on one
 * device and with Google on another gets two accounts, which Supabase never
 * links, and each can redeem an invite: the chapter then lists them twice.
 * The join screens warn before the second membership is made, and the person
 * either signs in with the account that's already in or joins anyway as a
 * namesake (`spec/behavior/onboarding.md` § Invite Token Rules).
 *
 * It's a warning, not a block, so the match leans narrow:
 * - **The same full name.** Two words or more, compared without case,
 *   accents, punctuation or extra spaces ({@link normalizedFullName}). A first
 *   name alone ("Evan") would warn every second Evan, and a name the person
 *   never gave (the API's `Member` stand-in, or the email before the `@`,
 *   `needsName`) matches nothing.
 * - **A short first name.** "Matt Reyes" and "Matthew Reyes": Apple or Google
 *   often gives the long form to someone the chapter knows by the short one
 *   ({@link isShortForm}).
 * - **The same verified address.** The joiner's verified sign-in address
 *   against a member's sign-in address, or one they proved with a code: a
 *   school address, or an email they added in Settings.
 *   Only a verified address counts on the joiner's side, so nobody can fish
 *   for whether an address belongs to a member by signing up with it unread.
 */

/** A chapter member, as far as the match reads them. */
export interface ExistingMemberCandidate {
  user_id: string;
  display_name: string;
  /**
   * Their sign-in address (`users.email`), any case. It tells a name they
   * never gave (the email before the `@`) from a real one, and it is matched:
   * a member's stored address can be one their Auth account no longer uses,
   * which a new account can then verify.
   */
  email: string | null;
  /** The school addresses they verified and still hold, any case. */
  school_emails: string[];
  /** The emails they added in Settings, each proved by a code, any case. */
  contact_emails: string[];
}

/** A member's name as they gave it, or null for a stand-in (`needsName`). */
function givenName(member: ExistingMemberCandidate): string | null {
  return needsName(member.display_name, member.email)
    ? null
    : member.display_name.trim().replace(/\s+/g, ' ');
}

/** Who is joining. */
export interface Joiner {
  display_name: string | null;
  /** The sign-in address, used only to tell a stand-in name from a real one. */
  email: string | null;
  /** The address Supabase Auth verified for this account, or null. */
  verified_email: string | null;
}

/**
 * A name reduced to what two spellings of it share: lower case, accents off
 * ("Zoë" is "zoe"), punctuation dropped ("O'Brien" is "obrien", "Mary-Kate"
 * is "marykate"), spaces collapsed. Null when it isn't a full name: fewer than
 * two words left.
 */
export function normalizedFullName(
  name: string | null | undefined,
): string | null {
  const words = (name ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’\-.]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  return words.length >= 2 ? words.join(' ') : null;
}

/**
 * Whether one first name is short for the other, both already normalized: the
 * same first three letters, and the shorter one at most five ("matt" and
 * "matthew", "dave" and "david", "steve" and "stephen"). Two long names
 * ("christian", "christopher") and two of one length ("mark", "mary") are
 * different people. A short form spelled another way ("mike", "bill") is
 * missed, which costs a warning and nothing else.
 */
function isShortForm(a: string, b: string): boolean {
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  return (
    short.length >= 3 &&
    short.length <= 5 &&
    short.length < long.length &&
    long.startsWith(short.slice(0, 3))
  );
}

/**
 * Whether two normalized full names differ only by a short first name. All
 * that follows the first word has to be the same, so "matt reyes jr" is not
 * "matthew reyes".
 */
function sameButForShortForm(a: string, b: string): boolean {
  const [firstA, ...restA] = a.split(' ');
  const [firstB, ...restB] = b.split(' ');
  return restA.join(' ') === restB.join(' ') && isShortForm(firstA, firstB);
}

function normalizedEmail(email: string | null | undefined): string | null {
  const trimmed = (email ?? '').trim().toLowerCase();
  return trimmed.includes('@') ? trimmed : null;
}

/**
 * The member who matches the joiner best, or null. An address match beats a
 * name match, since it is the stronger sign the two accounts are one person,
 * and the same name beats a short form of it.
 */
export function findPossibleExistingMember(
  joiner: Joiner,
  members: ExistingMemberCandidate[],
): ExistingMemberCandidate | null {
  const address = normalizedEmail(joiner.verified_email);
  if (address) {
    const byAddress = members.find((m) =>
      [m.email, ...m.school_emails, ...m.contact_emails].some(
        (e) => normalizedEmail(e) === address,
      ),
    );
    if (byAddress) return byAddress;
  }
  const name = needsName(joiner.display_name, joiner.email)
    ? null
    : normalizedFullName(joiner.display_name);
  if (!name) return null;
  // A member's stand-in never matches either, so an address's first half
  // (`kamryn_gavin`) is never read as their name.
  const named = members.flatMap((member) => {
    const theirs = normalizedFullName(givenName(member));
    return theirs ? [{ member, theirs }] : [];
  });
  const match =
    named.find(({ theirs }) => theirs === name) ??
    named.find(({ theirs }) => sameButForShortForm(theirs, name));
  return match?.member ?? null;
}

/**
 * The line the join screens show under "Already a member?": the member's name
 * as they gave it, or, for a member who never gave one (a match by address),
 * "someone with your email", so no part of any address is ever shown.
 */
export function possibleExistingMemberMessage(
  member: ExistingMemberCandidate,
  chapterName: string,
): string {
  const name = givenName(member);
  return name
    ? `${name} is already a member of ${chapterName}.`
    : `Someone with your email is already a member of ${chapterName}.`;
}
