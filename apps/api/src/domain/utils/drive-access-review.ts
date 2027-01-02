/**
 * What turning on Drive access would change (#6598;
 * `spec/behavior/chapter-docs.md` § Access in Google Drive): who loses a
 * folder, who gets one, and who can't because they have no Google account.
 * Pure, over the same tree the plan works on.
 */
import {
  DOCUMENT_FOLDER_PATH_SEPARATOR,
  channelAccessEntry,
  levelAtLeast,
} from '@repo/validation';
import type { ChapterDocumentFolder } from '../entities/chapter-document.entity';
import type { GoogleDriveAccessEntry } from '../adapters/google-drive.interface';
import { levelOfSeer } from './document-access';
import {
  driveRoleOn,
  type DriveAccountNames,
  type DriveRole,
  type DriveSeer,
} from './drive-access';
import {
  DriveTree,
  driveRank,
  driveWanted,
  type DriveTreeFolder,
  type DriveTreeInput,
} from './drive-access-tree';

/** A synced folder as Documents holds it. */
export type DriveReviewDocumentFolder = Pick<
  ChapterDocumentFolder,
  'id' | 'name' | 'who_can_see' | 'can_edit' | 'can_manage'
> & { drive_folder_id: string };

/** A member, or a role's email, with what it takes to name them. */
export interface DriveReviewSeer extends DriveSeer {
  /** The member; null for a role's email. */
  userId: string | null;
  /** The role whose email it is; null for a member. */
  roleId: string | null;
  /** What they are called: a member's highest role, or the role itself. */
  roleName: string | null;
}

/** A role, a pledge class or everyone: what a folder's lists are written in. */
export interface DriveReviewPart {
  kind: 'role' | 'group' | 'everyone';
  /** The role's or group's id; null for everyone. */
  id: string | null;
  name: string;
  color: string | null;
  /** For a role. */
  tierId: string | null;
  /** The role passes every list (`*`). */
  wildcard: boolean;
  /** The role holds `chapter_docs:manage`. */
  manage: boolean;
}

interface DriveReviewFolder {
  /** The Documents folder's id. */
  id: string;
  name: string;
  can: DriveRole;
}

/** One person, group or link that loses something. */
interface DriveReviewLosing {
  kind: 'member' | 'role' | 'account' | 'group' | 'domain' | 'link';
  user_id: string | null;
  role_id: string | null;
  /** The role whose email it is. */
  role_name: string | null;
  /** The address Google has; null for a link, and when Google names none. */
  address: string | null;
  /** They lose the connected folder and everything in it. */
  every_folder: boolean;
  /** The folders they can't open any more, without those inside one of them. */
  folders: DriveReviewFolder[];
  /** The folders they can open and no longer change. */
  view_only: DriveReviewFolder[];
}

/** The folders a role, a pledge class or everyone opens, and who gets them. */
interface DriveReviewGetting {
  kind: DriveReviewPart['kind'];
  id: string | null;
  name: string;
  color: string | null;
  user_ids: string[];
  /** The role's own email, when it gets something. */
  email: string | null;
  every_folder: boolean;
  folders: DriveReviewFolder[];
}

/** Someone Frapp shows a folder to who has no Google account to open it with. */
export interface DriveReviewNoAccount {
  user_id: string | null;
  role_id: string | null;
  role_name: string | null;
  /** The address Google refused; null for a member without one. */
  address: string | null;
}

export interface DriveReview {
  losing: DriveReviewLosing[];
  getting: DriveReviewGetting[];
  no_account: DriveReviewNoAccount[];
}

export interface DriveReviewInput extends DriveTreeInput {
  documents: readonly DriveReviewDocumentFolder[];
  seers: readonly DriveReviewSeer[];
  /** The chapter's roles by rank, then its pledge classes, then everyone. */
  parts: readonly DriveReviewPart[];
  nameOf: DriveAccountNames;
}

export function reviewDriveAccess(input: DriveReviewInput): DriveReview {
  const tree = new DriveTree(input);
  const documents = new Map(
    input.documents.map((folder) => [folder.drive_folder_id, folder]),
  );
  const show = folderNames(tree, documents);
  return {
    losing: losing(tree, input, show),
    getting: getting(tree, input, documents, show),
    no_account: withoutGoogleAccount(input),
  };
}

function losing(
  tree: DriveTree,
  { seers, nameOf, now }: DriveReviewInput,
  show: ShowFolders,
): DriveReviewLosing[] {
  const owners = new Map<string, DriveReviewSeer>();
  for (const seer of seers) {
    for (const email of seer.emails) {
      const name = nameOf(email);
      // A member before the role whose email is also their own.
      if (name && !owners.get(name)?.userId) owners.set(name, seer);
    }
  }
  const listed = new Map<string, GoogleDriveAccessEntry>();
  for (const folder of tree.folders) {
    for (const entry of now.get(folder.id)?.entries ?? []) {
      listed.set(entry.id, entry);
    }
  }
  const out: DriveReviewLosing[] = [];
  for (const [account, entry] of listed) {
    const lost = new Map<DriveTreeFolder, DriveRole>();
    const lowered = new Map<DriveTreeFolder, DriveRole>();
    for (const folder of tree.folders) {
      const rank = tree.reach(folder, account);
      const should = driveWanted(folder, account);
      if (rank <= should || !tree.managed(account, rank)) continue;
      // A commenter Frapp makes a Viewer reads as before: nothing to say.
      if (should === 0) lost.set(folder, 'reader');
      else if (rank === driveRank('writer')) lowered.set(folder, 'reader');
    }
    if (lost.size === 0 && lowered.size === 0) continue;
    const owner = owners.get(account);
    const folders = show(lost);
    out.push({
      kind: owner ? (owner.userId ? 'member' : 'role') : KINDS[entry.type],
      user_id: owner?.userId ?? null,
      role_id: owner?.userId ? null : (owner?.roleId ?? null),
      role_name: owner?.userId ? null : (owner?.roleName ?? null),
      address: entry.address,
      every_folder: folders.every,
      folders: folders.list,
      view_only: show(lowered).list,
    });
  }
  const order = (each: DriveReviewLosing) => LOSING_ORDER.indexOf(each.kind);
  return out.sort(
    (a, b) =>
      order(a) - order(b) ||
      (a.address ?? '').localeCompare(b.address ?? '') ||
      (a.user_id ?? '').localeCompare(b.user_id ?? ''),
  );
}

const KINDS = {
  user: 'account',
  group: 'group',
  domain: 'domain',
  anyone: 'link',
} as const;

/** The widest and least known first. */
const LOSING_ORDER: readonly DriveReviewLosing['kind'][] = [
  'link',
  'domain',
  'group',
  'account',
  'role',
  'member',
];

function getting(
  tree: DriveTree,
  { seers, parts, nameOf }: DriveReviewInput,
  documents: ReadonlyMap<string, DriveReviewDocumentFolder>,
  show: ShowFolders,
): DriveReviewGetting[] {
  const gains = (seer: DriveReviewSeer, folder: DriveTreeFolder) =>
    seer.emails.some((email) => {
      const name = nameOf(email);
      return (
        name !== null &&
        !tree.keepers.has(name) &&
        tree.reach(folder, name) < driveWanted(folder, name)
      );
    });
  const out: DriveReviewGetting[] = [];
  for (const part of parts) {
    const holds = (seer: DriveReviewSeer) =>
      part.id === null ||
      (part.kind !== 'everyone' &&
        seer.holder.entries.has(channelAccessEntry(part.kind, part.id)));
    const holders = seers.filter(holds);
    const opened = new Map<DriveTreeFolder, DriveRole>();
    const gaining = new Set<DriveReviewSeer>();
    for (const folder of tree.folders) {
      const document = documents.get(folder.id);
      const can = document ? partRoleOn(document, part) : null;
      if (can === null) continue;
      const who = holders.filter((seer) => gains(seer, folder));
      if (who.length === 0) continue;
      opened.set(folder, can);
      for (const seer of who) gaining.add(seer);
    }
    if (gaining.size === 0) continue;
    const folders = show(opened);
    const people = [...gaining];
    out.push({
      kind: part.kind,
      id: part.id,
      name: part.name,
      color: part.color,
      user_ids: people.flatMap((seer) => (seer.userId ? [seer.userId] : [])),
      email:
        people.find((seer) => !seer.userId && seer.roleId === part.id)
          ?.emails[0] ?? null,
      every_folder: folders.every,
      folders: folders.list,
    });
  }
  return out;
}

/**
 * What the part opens by itself: the folders whose list names it, and for
 * everyone, those with no list. Null for a folder its holders only reach
 * through something else they hold.
 */
function partRoleOn(
  folder: DriveReviewDocumentFolder,
  part: DriveReviewPart,
): DriveRole | null {
  if (part.kind === 'everyone') {
    return folder.who_can_see === null ? 'reader' : null;
  }
  const entries = new Set([channelAccessEntry(part.kind, part.id!)]);
  if (part.tierId) entries.add(channelAccessEntry('tier', part.tierId));
  const holder = { entries, wildcard: part.wildcard, holdsMembersView: true };
  const named = folder.who_can_see?.some((entry) => entries.has(entry));
  if (!named && !part.wildcard) {
    // Open to everyone, and the role may change more there than they can.
    if (folder.who_can_see !== null) return null;
    const level = levelOfSeer(folder, holder, { manage: part.manage });
    return levelAtLeast(level, 'edit') ? 'writer' : null;
  }
  return driveRoleOn(folder, { holder, manage: part.manage });
}

/** Whoever sees a folder and has no address Google shares with. */
export function withoutGoogleAccount({
  seers,
  documents,
  nameOf,
}: Pick<
  DriveReviewInput,
  'seers' | 'documents' | 'nameOf'
>): DriveReviewNoAccount[] {
  return seers
    .filter(
      (seer) =>
        seer.emails.every((email) => nameOf(email) === null) &&
        documents.some((folder) => driveRoleOn(folder, seer) !== null),
    )
    .map((seer) => ({
      user_id: seer.userId,
      role_id: seer.userId ? null : seer.roleId,
      role_name: seer.roleName,
      address: seer.emails[0] ?? null,
    }));
}

type ShowFolders = (which: ReadonlyMap<DriveTreeFolder, DriveRole>) => {
  every: boolean;
  list: DriveReviewFolder[];
};

/**
 * Names a set of folders: one that holds everything inside it stands for them,
 * and "every folder" for the connected one. A synced folder's name is its path,
 * and the connected folder's part of it says nothing here.
 */
function folderNames(
  tree: DriveTree,
  documents: ReadonlyMap<string, DriveReviewDocumentFolder>,
): ShowFolders {
  const top = tree.folders[0];
  const prefix = `${documents.get(top?.id)?.name ?? ''}${DOCUMENT_FOLDER_PATH_SEPARATOR}`;
  return (which) => {
    const whole = new Set<DriveTreeFolder>();
    for (const folder of [...tree.folders].reverse()) {
      const can = which.get(folder);
      const all = folder.children.every(
        (child) => whole.has(child) && which.get(child) === can,
      );
      if (can && all) whole.add(folder);
    }
    const list = tree.folders.flatMap((folder) => {
      const can = which.get(folder);
      const { parent } = folder;
      if (!can) return [];
      if (parent && whole.has(parent)) return [];
      const document = documents.get(folder.id);
      if (!document) return [];
      const name = document.name.startsWith(prefix)
        ? document.name.slice(prefix.length)
        : document.name;
      return [{ id: document.id, name, can }];
    });
    return { every: top !== undefined && whole.has(top), list };
  };
}
