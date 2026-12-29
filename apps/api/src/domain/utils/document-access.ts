/**
 * Who can see a Documents folder or file (#3642 piece 1, Paul 2026-11-16;
 * `spec/behavior/chapter-docs.md` § Who can see). Pure: callers resolve the
 * viewer (`ChapterDocumentService.viewerFor`) and the folders, and every read
 * path asks here, so the list, a single read, Ask and attachments can't
 * decide differently.
 *
 * A list is a chat channel's (`channel-access-lists.ts` in `@repo/validation`):
 * `null` is everyone who can open Documents, else `tier:`, `role:` and
 * `group:` entries. A file's `null` is "same as its folder", and a file's own
 * list narrows its folder's: a member passes both. `*` passes every list, so
 * a chapter can't lock itself out, and a file's uploader always sees it,
 * unless it's a Google Drive copy: those are filed as uploaded by whoever
 * connected the folder, who mustn't see past every list through that.
 * Holding `chapter_docs:manage` passes nothing (Paul's pick 2): a chair who
 * runs the library doesn't see the exec board's files.
 *
 * A file may also add readers past both lists (`also_seen_by`, #7890; Paul,
 * 2026-12-02: a single file can carry more access than its folder). Whoever
 * holds an entry in it sees the file whatever its folder's list and its own
 * say, so a file is open to its folder's readers who pass its own list, and
 * to its added readers (`documentListsAdmit`).
 *
 * A row that files a meeting's minutes (`meeting_id`, #5949) is read by the
 * members the meeting invites who also pass its lists (Paul, 2026-12-14,
 * #7889): the invite is a ceiling and the folder decides within it
 * (`minutesListsAdmit`, which `MeetingService` asks for every door to
 * minutes). The caller hands in the minutes the viewer may read
 * (`MeetingService.readablePosted`), and a row whose meeting isn't among them
 * is hidden whatever its lists say. It has no uploader, so nobody passes as
 * one. The set is a required argument on purpose: a read path that forgets
 * the meeting's rule doesn't compile.
 *
 * A file uploaded to an event (`event_id`, #7974; Paul, 2026-12-22) is opened
 * by whoever that event invites, by the event's own rule and live, in place
 * of its folder's list: the event is why the file is there, so the invite is
 * its list. Its uploader opens it, its added readers do, and `*` does, since
 * a deleted event invites nobody and its file must not be lost. The events
 * the viewer may see are a required argument too, for the same reason.
 */
import { channelAccessEntry } from '@repo/validation';
import { listAdmits, type ChannelAccessHolder } from './channel-access';
import type {
  ChapterDocument,
  ChapterDocumentFolder,
  ChapterDocumentFolderAccess,
  MinutesRowLists,
} from '../entities/chapter-document.entity';
import { OUTSIDE_TIERS_RANK, roleRank, type ActorReach } from './role-rank';

/** The member reading Documents, as the gate needs them. */
export interface DocumentViewer {
  userId: string;
  holder: ChannelAccessHolder;
}

/** Whether `list` admits `holder`: `null` admits everyone, `*` passes any list. */
export function documentListAdmits(
  list: readonly string[] | null | undefined,
  holder: ChannelAccessHolder,
): boolean {
  return listAdmits(list ?? null, holder);
}

/**
 * What resolving the viewer must read for these folders and files: nothing
 * when none has a list (every chapter until an officer sets one), and their
 * groups only when some list names a group.
 */
export function listsInPlay(
  lists: Iterable<readonly string[] | null | undefined>,
): { any: boolean; groups: boolean } {
  let any = false;
  for (const list of lists) {
    if (list == null) continue;
    any = true;
    if (list.some((entry) => entry.startsWith('group:'))) {
      return { any, groups: true };
    }
  }
  return { any, groups: false };
}

/**
 * Whether a file's lists admit `holder`: its folder's and its own, or its
 * added readers (#7890). `null` added readers add nobody (unlike a `null`
 * who-can-see, which is everyone), and `*` passes as it passes any list.
 */
export function documentListsAdmit(
  document: Pick<ChapterDocument, 'who_can_see' | 'also_seen_by'>,
  folderList: readonly string[] | null | undefined,
  holder: ChannelAccessHolder,
): boolean {
  if (
    documentListAdmits(folderList, holder) &&
    documentListAdmits(document.who_can_see, holder)
  ) {
    return true;
  }
  return addedReadersAdmit(document.also_seen_by, holder);
}

/** Whether a file's added readers (`also_seen_by`) name `holder`. */
export function addedReadersAdmit(
  alsoSeenBy: readonly string[] | null | undefined,
  holder: ChannelAccessHolder,
): boolean {
  return (
    alsoSeenBy != null &&
    alsoSeenBy.length > 0 &&
    listAdmits(alsoSeenBy, holder)
  );
}

/**
 * The lists half of who reads posted minutes (#7889; Paul, 2026-12-14): the
 * reader must pass the lists of the Documents row that files them, as
 * `documentListsAdmit` decides. The other half, the event's invite, is
 * `MeetingService.readable`'s, and both must hold; `*` and `meetings:edit`
 * read every minutes before either is asked.
 *
 * Minutes not filed yet (a filing that failed and waits for the sweep) are
 * judged as if filed in the chapter's Minutes folder, where they will land,
 * so a gap in filing never opens them to the whole invite; with no Minutes
 * folder yet either, they are closed until filed.
 */
export function minutesListsAdmit(
  row: MinutesRowLists | null | undefined,
  folderLists: ReadonlyMap<string, readonly string[] | null>,
  minutesRootName: string | null,
  holder: ChannelAccessHolder,
): boolean {
  // Not filed, and no Minutes folder to land in yet: closed until filed.
  if (!row && minutesRootName === null) return false;
  const folder = row ? row.folder : minutesRootName;
  const folderList = folder !== null ? (folderLists.get(folder) ?? null) : null;
  return documentListsAdmit(
    row ?? { who_can_see: null, also_seen_by: null },
    folderList,
    holder,
  );
}

/**
 * Whether a file has no rule of its own, so whoever sees its folder sees it
 * (and its uploader). `read_resources_summary` counts files by the same rule.
 */
export function followsFolder(
  document: Pick<
    ChapterDocument,
    'who_can_see' | 'also_seen_by' | 'event_id' | 'meeting_id'
  >,
): boolean {
  return (
    document.who_can_see === null &&
    document.also_seen_by === null &&
    document.event_id === null &&
    document.meeting_id === null
  );
}

/** Each folder's list by its name, the key `ChapterDocument.folder` holds. */
export function folderListsByName(
  folders: readonly Pick<ChapterDocumentFolder, 'name' | 'who_can_see'>[],
): ReadonlyMap<string, readonly string[] | null> {
  return new Map(
    folders.map((folder) => [folder.name, folder.who_can_see ?? null]),
  );
}

/** Whether the viewer sees a folder. */
export function canSeeFolder(
  folder: Pick<ChapterDocumentFolder, 'who_can_see'>,
  viewer: DocumentViewer,
): boolean {
  return documentListAdmits(folder.who_can_see, viewer.holder);
}

/**
 * Whether `userId` is the file's own uploader, who always sees it and may set
 * its list. A file the member added by its Drive link (#5434) is theirs, as an
 * upload is; a folder copy is filed under whoever connected the folder and is
 * nobody's in that sense.
 */
export function isOwnUpload(
  document: Pick<
    ChapterDocument,
    'uploaded_by' | 'drive_file_id' | 'drive_link_status'
  >,
  userId: string,
): boolean {
  return document.uploaded_by === userId && !isDriveFolderCopy(document);
}

/** The minutes a viewer may read, by meeting id (`MeetingService.readablePosted`). */
export type ReadableMinutes = { has(meetingId: string): boolean };

/** No minutes at all: for a read that may never show a minutes row. */
export const NO_READABLE_MINUTES: ReadableMinutes = { has: () => false };

/** The events a viewer may see, by id (`EventService.findVisibleByIds`). */
export type SeenEvents = { has(eventId: string): boolean };

/** The ids of the events `documents` were uploaded to, once each. */
export function eventIdsOf(
  documents: readonly Pick<ChapterDocument, 'event_id'>[],
): string[] {
  return [
    ...new Set(
      documents.flatMap((doc) => (doc.event_id ? [doc.event_id] : [])),
    ),
  ];
}

/**
 * A copy from the chapter's connected Drive folder (#5157): Drive owns its
 * name, folder and existence, and whoever connected the folder is filed as
 * its uploader without owning it. A file added by its own link (#5434) has a
 * `drive_link_status` and is not one.
 */
export function isDriveFolderCopy(
  document: Pick<ChapterDocument, 'drive_file_id' | 'drive_link_status'>,
): boolean {
  return document.drive_file_id !== null && document.drive_link_status === null;
}

/**
 * Whether the viewer sees a file: its uploader always does (a folder copy
 * has no uploader in that sense); anyone else passes its folder's list and
 * its own, or its added readers (`documentListsAdmit`). A meeting's minutes
 * row needs the meeting among `readableMinutes` first, then the same lists.
 * A file uploaded to an event needs the event among `seenEvents` instead of
 * its folder's list (#7974).
 * A file filed under a name no folder row claims has no folder list to pass;
 * renaming and deleting a folder move its files in one transaction so that
 * never happens to a restricted one.
 */
export function canSeeDocument(
  document: Pick<
    ChapterDocument,
    | 'folder'
    | 'who_can_see'
    | 'also_seen_by'
    | 'uploaded_by'
    | 'drive_file_id'
    | 'drive_link_status'
    | 'meeting_id'
    | 'event_id'
  >,
  folderLists: ReadonlyMap<string, readonly string[] | null>,
  viewer: DocumentViewer,
  readableMinutes: ReadableMinutes,
  seenEvents: SeenEvents,
): boolean {
  if (document.meeting_id !== null) {
    // The meeting's rule first, and no uploader's pass after it.
    if (!readableMinutes.has(document.meeting_id)) return false;
  } else if (isOwnUpload(document, viewer.userId)) {
    return true;
  }
  if (document.event_id !== null) {
    return (
      viewer.holder.wildcard ||
      seenEvents.has(document.event_id) ||
      addedReadersAdmit(document.also_seen_by, viewer.holder)
    );
  }
  const folderList =
    document.folder !== null
      ? (folderLists.get(document.folder) ?? null)
      : null;
  return documentListsAdmit(document, folderList, viewer.holder);
}

/**
 * The tiers a list set by `actor` always holds (Paul's pick 3, as invites
 * keep to rank, #4546): their own tier and every tier above it, so a chair
 * can hide a file from members but never from the exec board. `*` is exempt
 * and adds none. A caller outside the tiers gets `null`: they reach nothing,
 * so they may not set a list.
 */
export function tiersAListKeeps(
  actor: Pick<ActorReach, 'rank' | 'wildcard'>,
  tiers: readonly { id: string; position: number }[],
): string[] | null {
  if (actor.wildcard) return [];
  if (actor.rank === OUTSIDE_TIERS_RANK) return null;
  return tiers
    .filter((tier) => tier.position <= actor.rank)
    .map((tier) => channelAccessEntry('tier', tier.id));
}

/**
 * The list a folder starts with when nobody picked one (#7889; Paul,
 * 2026-12-14: Documents are gated to Actives by default and access is
 * expanded from there): the chapter's Actives role (the MEMBER base role) at
 * Can view, plus the tiers a list `actor` saves keeps (`tiersAFolderKeeps`),
 * so the folder's maker and everyone above them still see it. `null` only
 * when the chapter has neither an Actives role nor a tier, which no live
 * chapter is; the database's `closed_document_list` is the same rule for the
 * folders it makes (the Minutes folder) with the chapter's top tier.
 */
export function defaultFolderList(
  activesRoleId: string | null,
  actor: Pick<ActorReach, 'rank' | 'wildcard'>,
  tiers: readonly { id: string; position: number }[],
): string[] | null {
  const entries = new Set(tiersAFolderKeeps(actor, tiers));
  if (activesRoleId !== null) {
    entries.add(channelAccessEntry('role', activesRoleId));
  }
  // `*` keeps no tier: the top tier stands in, as the migration's does, so
  // an officer with no base role isn't locked out of what the President made.
  if (actor.wildcard && tiers.length > 0) {
    const top = [...tiers].sort((a, b) => a.position - b.position)[0];
    entries.add(channelAccessEntry('tier', top.id));
  }
  return entries.size > 0 ? [...entries].sort() : null;
}

/**
 * Whether moving a file from a folder with list `current` into one with list
 * `next` can't let anyone new see it (#5220, Drive sync never widens).
 * Judged by entries alone, so it errs toward "wider": `null` (everyone) is
 * no wider than anything only when `current` is also `null`, and a list is no
 * wider when every entry it holds is also in `current`. A `role:` entry
 * whose role sits in a tier `current` names still counts as wider, which
 * holds a move a person would call safe rather than ever letting one through
 * that isn't.
 */
export function listNoWiderThan(
  next: readonly string[] | null | undefined,
  current: readonly string[] | null | undefined,
): boolean {
  if (current == null) return true;
  if (next == null) return false;
  const held = new Set(current);
  return next.every((entry) => held.has(entry));
}

// ---------------------------------------------------------------------------
// Folder levels: Can view, Can edit, Can manage (#6449 item 6, Paul's pick of
// 2026-11-28; `spec/behavior/chapter-docs.md` § Folder levels)
// ---------------------------------------------------------------------------

/** What a member may do in a folder they see, lowest first. */
export const FOLDER_LEVELS = ['view', 'edit', 'manage'] as const;
export type FolderLevel = (typeof FOLDER_LEVELS)[number];

const LEVEL_ORDER: Record<FolderLevel, number> = {
  view: 1,
  edit: 2,
  manage: 3,
};

/** Whether `level` is `least` or higher; no level (a folder not seen) never is. */
export function levelAtLeast(
  level: FolderLevel | null,
  least: FolderLevel,
): boolean {
  return level !== null && LEVEL_ORDER[level] >= LEVEL_ORDER[least];
}

/**
 * The two chapter-wide Documents permissions a member holds. They decided
 * everything before folders had levels, and keep deciding beside them until
 * the legacy screens go (Stage 5 of #6440): a level only ever adds to what
 * they allow.
 */
export interface DocumentPermissionsHeld {
  /** `chapter_docs:upload`: adds files wherever they see. */
  upload: boolean;
  /** `chapter_docs:manage`: manages every folder they see. */
  manage: boolean;
}

/**
 * The level of a member who sees the folder: `*` manages every folder, and
 * so does `chapter_docs:manage` wherever its holder sees; past those, the
 * highest level an entry they hold was given, else Can view. Seeing is
 * asked first and apart (`canSeeFolder`, and the minutes rule the service
 * adds), so a level never shows anyone a folder: a member who doesn't see
 * one has no level in it (`ChapterDocumentService.levelIn`).
 */
export function levelOfSeer(
  folder: Pick<ChapterDocumentFolderAccess, 'can_edit' | 'can_manage'>,
  holder: ChannelAccessHolder,
  held: Pick<DocumentPermissionsHeld, 'manage'>,
): FolderLevel {
  if (holder.wildcard || held.manage) return 'manage';
  const holds = (list: readonly string[]) =>
    list.some((entry) => holder.entries.has(entry));
  if (holds(folder.can_manage)) return 'manage';
  if (holds(folder.can_edit)) return 'edit';
  return 'view';
}

/**
 * Whether the member may add a file to a folder at `level`: Can edit there,
 * or `chapter_docs:upload`, which adds wherever its holder sees.
 */
export function mayAddAt(
  level: FolderLevel | null,
  held: Pick<DocumentPermissionsHeld, 'upload'>,
): boolean {
  return levelAtLeast(level, 'edit') || (level !== null && held.upload);
}

/**
 * The tiers a folder's lists keep when `actor` saves them: their own and
 * every tier above (`tiersAListKeeps`), and every tier for a caller outside
 * them, who is outranked by all of them. `*` keeps none.
 */
export function tiersAFolderKeeps(
  actor: Pick<ActorReach, 'rank' | 'wildcard'>,
  tiers: readonly { id: string; position: number }[],
): string[] {
  return (
    tiersAListKeeps(actor, tiers) ??
    tiers.map((tier) => channelAccessEntry('tier', tier.id))
  );
}

/**
 * The entries that outrank `actor`: tiers above their own, and roles in
 * those tiers (a role carrying `*` wherever it sits). Nobody lowers the level
 * one of these holds on a folder ({@link loweredOutranking}), as nobody edits
 * a role ranked above their own (`role-rank.ts`). `*` is outranked by none.
 */
export function entriesOutranking(
  actor: Pick<ActorReach, 'rank' | 'wildcard'>,
  tiers: readonly { id: string; position: number }[],
  roles: readonly {
    id: string;
    tier_id: string | null;
    permissions: readonly string[] | null;
  }[],
  positions: ReadonlyMap<string, number>,
): string[] {
  if (actor.wildcard) return [];
  // A lower number ranks higher (`role-rank.ts`).
  const above = (rank: number) => rank < actor.rank;
  return [
    ...tiers
      .filter((tier) => above(tier.position))
      .map((tier) => channelAccessEntry('tier', tier.id)),
    ...roles
      .filter((role) => above(roleRank(role, positions)))
      .map((role) => channelAccessEntry('role', role.id)),
  ];
}

/**
 * A save's lists as they are stored: an entry holds one level (Can manage
 * wins over Can edit), and while the folder is limited, everyone given a
 * level and every tier in `kept` is on `who_can_see`, since nobody edits a
 * folder they can't see and nobody hides one from those who outrank them.
 * Sorted, as `normalizeChannelAccessList` sorts.
 */
export function settledFolderAccess(
  asked: ChapterDocumentFolderAccess,
  kept: readonly string[],
): ChapterDocumentFolderAccess {
  const sorted = (entries: Iterable<string>) => [...new Set(entries)].sort();
  const manage = sorted(asked.can_manage);
  const edit = sorted(asked.can_edit).filter(
    (entry) => !manage.includes(entry),
  );
  return {
    who_can_see:
      asked.who_can_see === null
        ? null
        : sorted([...asked.who_can_see, ...edit, ...manage, ...kept]),
    can_edit: edit,
    can_manage: manage,
  };
}

/**
 * The entries among `outranking` that `after` takes Can edit or Can manage
 * from, or moves from Can manage down to Can edit: a save that names any is
 * refused. Whether they still see the folder isn't asked here: the tiers a
 * save keeps (`tiersAFolderKeeps`) already hold everyone who outranks its
 * caller on the list.
 */
export function loweredOutranking(
  before: Pick<ChapterDocumentFolderAccess, 'can_edit' | 'can_manage'>,
  after: Pick<ChapterDocumentFolderAccess, 'can_edit' | 'can_manage'>,
  outranking: readonly string[],
): string[] {
  const order = (
    lists: Pick<ChapterDocumentFolderAccess, 'can_edit' | 'can_manage'>,
    entry: string,
  ) => {
    if (lists.can_manage.includes(entry)) return LEVEL_ORDER.manage;
    if (lists.can_edit.includes(entry)) return LEVEL_ORDER.edit;
    return LEVEL_ORDER.view;
  };
  return outranking.filter(
    (entry) => order(after, entry) < order(before, entry),
  );
}
