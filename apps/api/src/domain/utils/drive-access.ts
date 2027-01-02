/**
 * Who should open each of a chapter's folders in Google Drive (#6598;
 * `spec/behavior/chapter-docs.md` § Access in Google Drive). Pure: the caller
 * reads the folders, the members and what Google listed.
 *
 * Who sees a folder is `document-access.ts`'s, asked here and never decided
 * again. This module only turns its answer into Google's terms: Can view is a
 * Viewer, and Can edit and Can manage are an Editor. Someone who may only add
 * files (`chapter_docs:upload`) is a Viewer, since Drive has no such level.
 */
import { levelAtLeast } from '@repo/validation';
import type { ChapterDocumentFolder } from '../entities/chapter-document.entity';
import type { ChapterDriveAccessAccount } from '../entities/chapter-drive-access.entity';
import type { GoogleDriveAccessEntry } from '../adapters/google-drive.interface';
import type { ChannelAccessHolder } from './channel-access';
import { documentListAdmits, levelOfSeer } from './document-access';

/** What Frapp ever gives. */
export type DriveRole = 'reader' | 'writer';

/** A folder's lists, as far as this asks. */
export type DriveFolderLists = Pick<
  ChapterDocumentFolder,
  'who_can_see' | 'can_edit' | 'can_manage'
>;

/** Whoever Frapp shows folders to: a member, or whoever holds a role's email. */
export interface DriveSeer {
  holder: ChannelAccessHolder;
  /** Holds `chapter_docs:manage`. */
  manage: boolean;
  /** Their Google accounts, as they typed or signed in with them. */
  emails: readonly string[];
}

/** One account's place in a folder, and the address to share it with. */
export interface DriveWant {
  role: DriveRole;
  email: string;
}

const GMAIL_HOSTS = new Set(['gmail.com', 'googlemail.com']);

/**
 * The mailbox an address reaches, however it is written: lower case, and for
 * Gmail without the dots and "+tag" Google ignores. Google can list an account
 * under another spelling than the one it was shared by, and comparing the two
 * as text would take it off and add it back every day.
 */
export function mailboxOf(email: string): string {
  const address = email.trim().toLowerCase();
  const at = address.lastIndexOf('@');
  const host = address.slice(at + 1);
  if (at < 1 || !GMAIL_HOSTS.has(host)) return address;
  const local = address.slice(0, at).split('+')[0].replaceAll('.', '');
  return `${local}@gmail.com`;
}

/**
 * How long an address Google refused is left alone. Under a day, so each daily
 * check asks once more.
 */
const REFUSED_FOR_MS = 16 * 60 * 60 * 1000;

/**
 * The name an address goes by: Google's id for the account once it is known
 * (the same on every folder, and through a change of address), until then the
 * mailbox. Null for an address Google just refused.
 */
export type DriveAccountNames = (email: string) => string | null;

const MAILBOX = 'mailbox:';
/** The name of an account Google hasn't given an id for yet. */
export const mailboxName = (email: string): string =>
  `${MAILBOX}${mailboxOf(email)}`;
/** Whether a name is Google's own id: there is an account, and it takes it. */
export const isGoogleId = (name: string): boolean => !name.startsWith(MAILBOX);

/**
 * @param stored What Frapp kept from sharing with these addresses before.
 * @param entries Everyone Google listed. What it lists now wins over what was
 *   kept: a school can give an old address to someone new.
 */
export function driveAccountNames(
  stored: readonly Pick<
    ChapterDriveAccessAccount,
    'email' | 'permission_id' | 'refused_at'
  >[],
  entries: Iterable<Pick<GoogleDriveAccessEntry, 'id' | 'type' | 'address'>>,
  now: Date,
): DriveAccountNames {
  const ids = new Map<string, string>();
  const refused = new Set<string>();
  for (const account of stored) {
    if (account.permission_id) ids.set(account.email, account.permission_id);
    if (
      account.refused_at &&
      now.getTime() - Date.parse(account.refused_at) < REFUSED_FOR_MS
    ) {
      refused.add(account.email);
    }
  }
  for (const entry of entries) {
    if (entry.type !== 'user' || !entry.address) continue;
    const mailbox = mailboxOf(entry.address);
    ids.set(mailbox, entry.id);
    refused.delete(mailbox);
  }
  return (email) => {
    const mailbox = mailboxOf(email);
    if (refused.has(mailbox)) return null;
    return ids.get(mailbox) ?? mailboxName(mailbox);
  };
}

/** What `seer` gets on a folder, or null when Frapp doesn't show it to them. */
export function driveRoleOn(
  folder: DriveFolderLists,
  seer: Pick<DriveSeer, 'holder' | 'manage'>,
): DriveRole | null {
  // Documents' own routes ask for `members:view` first.
  if (!seer.holder.holdsMembersView) return null;
  if (!documentListAdmits(folder.who_can_see, seer.holder)) return null;
  const level = levelOfSeer(folder, seer.holder, { manage: seer.manage });
  return levelAtLeast(level, 'edit') ? 'writer' : 'reader';
}

/** Every account that should be able to open a folder. */
export function driveWantOn(
  folder: DriveFolderLists,
  seers: readonly DriveSeer[],
  nameOf: DriveAccountNames,
): Map<string, DriveWant> {
  const want = new Map<string, DriveWant>();
  for (const seer of seers) {
    const role = driveRoleOn(folder, seer);
    if (role === null) continue;
    for (const email of seer.emails) {
      const name = nameOf(email);
      if (name === null) continue;
      // One account two ways, such as a role's email that is also its
      // officer's own: it gets the higher of the two.
      if (want.get(name)?.role === 'writer') continue;
      want.set(name, { role, email });
    }
  }
  return want;
}
