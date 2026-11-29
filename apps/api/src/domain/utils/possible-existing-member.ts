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
 * - **The same verified address.** The joiner's verified sign-in address
 *   against a member's sign-in address or the school address they verified.
 *   Only a verified address counts on the joiner's side, so nobody can fish
 *   for whether an address belongs to a member by signing up with it unread.
 */

/** A chapter member, as far as the match reads them. */
export interface ExistingMemberCandidate {
  user_id: string;
  display_name: string;
  /** Their sign-in address and verified school addresses, any case. */
  emails: string[];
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

function normalizedEmail(email: string | null | undefined): string | null {
  const trimmed = (email ?? '').trim().toLowerCase();
  return trimmed.includes('@') ? trimmed : null;
}

/**
 * The first member who matches the joiner, or null. An address match beats a
 * name match, since it is the stronger sign the two accounts are one person.
 */
export function findPossibleExistingMember(
  joiner: Joiner,
  members: ExistingMemberCandidate[],
): ExistingMemberCandidate | null {
  const address = normalizedEmail(joiner.verified_email);
  if (address) {
    const byAddress = members.find((m) =>
      m.emails.some((e) => normalizedEmail(e) === address),
    );
    if (byAddress) return byAddress;
  }
  const name = needsName(joiner.display_name, joiner.email)
    ? null
    : normalizedFullName(joiner.display_name);
  if (!name) return null;
  return (
    members.find((m) => normalizedFullName(m.display_name) === name) ?? null
  );
}

/**
 * The line the join screens show under "Already a member?": the member's name
 * as the chapter knows it, or, for a member who never gave one, the address
 * that matched, which is the joiner's own.
 */
export function possibleExistingMemberMessage(
  member: Pick<ExistingMemberCandidate, 'display_name'>,
  chapterName: string,
): string {
  const name = member.display_name.trim().replace(/\s+/g, ' ');
  return needsName(name)
    ? `Someone with your email is already a member of ${chapterName}.`
    : `${name} is already a member of ${chapterName}.`;
}
