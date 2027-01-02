import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ACTIVE_ROLE_SYSTEM_KEY,
  DOCUMENT_ACTION_RULES,
  DOCUMENT_FOLDER_NAME_MAX,
  DOCUMENT_FOLDER_PATH_SEPARATOR,
  documentActionBlock,
  isAllowedUploadMime,
  isDriveFolderCopy,
  isModuleEnabled,
  isOwnUpload,
  levelAtLeast,
  normalizeChannelAccessList,
  uploaderMay,
  type DocumentAction,
  type FolderLevel,
} from '@repo/validation';
import { CHAPTER_REPOSITORY } from '#domain/repositories/chapter.repository.interface';
import type { IChapterRepository } from '#domain/repositories/chapter.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import {
  NO_READABLE_MINUTES,
  addedReadersAdmit,
  canSeeDocument,
  canSeeFolder,
  defaultFolderList,
  documentListAdmits,
  entriesOutranking,
  eventIdsOf,
  folderListsByName,
  followsFolder,
  levelOfSeer,
  listsInPlay,
  loweredOutranking,
  mayAddAt,
  settledFolderAccess,
  tiersAFolderKeeps,
  tiersAListKeeps,
  type DocumentPermissionsHeld,
  type DocumentViewer,
  type SeenEvents,
} from '#domain/utils/document-access';
import type { ChannelAccessHolder } from '#domain/utils/channel-access';
import {
  CHAPTER_DOCUMENT_REPOSITORY,
  type ChapterDocumentFilter,
} from '#domain/repositories/chapter-document.repository.interface';
import type { IChapterDocumentRepository } from '#domain/repositories/chapter-document.repository.interface';
import {
  isForeignKeyViolation,
  isUniqueViolation,
} from '#domain/constants/postgres-error-codes';
import { CHAPTER_DOCUMENT_FOLDER_REPOSITORY } from '#domain/repositories/chapter-document-folder.repository.interface';
import type { IChapterDocumentFolderRepository } from '#domain/repositories/chapter-document-folder.repository.interface';
import {
  CHAPTER_DOCUMENT_STAR_REPOSITORY,
  type IChapterDocumentStarRepository,
} from '#domain/repositories/chapter-document-star.repository.interface';
import {
  EVENT_FILES_FOLDER,
  isDocumentFile,
  isMinutesSeriesFolder,
  type ChapterDocument,
  type ChapterDocumentFile,
  type ChapterDocumentFolder,
  type ChapterDocumentFolderAccess,
  type ChapterDocumentFolderAccessResult,
  type ChapterDocumentStarTarget,
  type ChapterDocumentStars,
} from '#domain/entities/chapter-document.entity';
import {
  STORAGE_PROVIDER,
  type IStorageProvider,
} from '#domain/adapters/storage.interface';
import { assertSafeStoragePath } from '#domain/utils/storage-path';
import { toReportableError } from '../../infrastructure/observability/reportable-error';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { FIRST_FILES_PAGE } from '../../infrastructure/supabase/first-screen-early-read';
import { SystemPermissions, WILDCARD } from '#domain/constants/permissions';
import {
  DOCUMENTS_BUCKET,
  documentObjectPaths,
  isObjectKeySegment,
  storedFilename,
} from '#domain/constants/storage';

import { ChapterDocumentTypeService } from './chapter-document-type.service';
import {
  ChannelAccessListService,
  type ChannelAccessOption,
} from './channel-access-list.service';
import { RbacService } from './rbac.service';
import { MeetingService, type PostedMinutesFacts } from './meeting.service';
import { EventService } from './event.service';
import type { EventViewer } from './event-role-targeting';
import {
  DriveFollowingService,
  type DriveFollowing,
} from './google-drive/drive-following.service';
import {
  assertUploadRequestAllowed,
  assertUploadedPathUnder,
  mintChapterUpload,
} from './chapter-upload';
import { stripUploadedPhotoMetadata } from './uploaded-photo-metadata';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
  isRefusal,
} from '#domain/errors/domain-error';
import { chunkIds } from '#domain/utils/chunk-ids';

/**
 * `hasVisible`'s pages (#7112): a small first page, since a chapter whose
 * files are open answers on it, then big ones, so a viewer a large drive
 * hides almost everything from isn't walked through it a hundred at a time.
 */
const HAS_VISIBLE_FIRST_PAGE = FIRST_FILES_PAGE;
const HAS_VISIBLE_PAGE = 1000;

export interface RequestUploadUrlInput {
  chapterId: string;
  filename: string;
  contentType: string;
  sizeBytes?: number;
}

export type RequestUploadUrlFile = Omit<RequestUploadUrlInput, 'chapterId'>;

export type ConfirmUploadResult =
  | { storage_path: string; document: ChapterDocument; error?: never }
  | { storage_path: string; error: string; document?: never };

export interface ConfirmUploadInput {
  chapter_id: string;
  title: string;
  description?: string | null;
  folder?: string | null;
  storage_path: string;
  uploaded_by: string;
  content_type?: string | null;
  byte_size?: number | null;
  document_type?: string | null;
  effective_date?: string | null;
  /**
   * The file's own who can see (#3642): omitted or `null` is the same as its
   * folder; a list narrows the folder's.
   */
  who_can_see?: string[] | null;
  /**
   * The event the file is uploaded to (#7974): filed in Event files and opened
   * by whoever the event invites, so it takes no folder and no list.
   */
  event_id?: string | null;
}

/** A member already resolved, for a check over many (`seersOf`). */
export type DocumentReader = EventViewer & {
  user_id: string;
  channel_access: ChannelAccessHolder;
};

/** What a who-can-see picker offers the caller (`GET /documents/access-options`). */
export interface DocumentAccessOptions {
  options: ChannelAccessOption[];
  /**
   * The tiers every list the caller sets keeps (their own and those above,
   * Paul's pick 3), shown fixed in the picker; `[]` for `*`, and `null` when
   * the caller ranks outside the tiers and may not set a list.
   */
  always: string[] | null;
  /**
   * The tiers a folder's lists keep when the caller saves them (#6449): as
   * `always`, and every tier for a caller outside them. `[]` for `*`.
   */
  kept_tiers: string[];
  /**
   * The tiers and roles that outrank the caller, whose level on a folder
   * they can't lower (#6449). `[]` for `*`.
   */
  outranking: string[];
}

/**
 * A folder as every folder route returns it (#6449): with the caller's own
 * level in it, and whether they may add a file there, which
 * `chapter_docs:upload` also allows wherever its holder sees.
 */
export type LeveledFolder = ChapterDocumentFolder & {
  my_level: FolderLevel;
  my_can_add: boolean;
};

/** A folder as Resources opens with it: what is in it, in place of its files. */
export type CountedFolder = LeveledFolder & {
  /** The files directly in it that the caller sees. */
  files: number;
  /** When one of them last changed, or null when it holds none. */
  changed_at: string | null;
};

/** What saving a folder's lists answers (`PUT /documents/folders/:id/access`). */
export interface FolderAccessSaved {
  folder: LeveledFolder;
  /** Folders inside it that held the same lists and took the new ones. */
  folders_inside_changed: number;
  /** Folders inside it that had lists of their own and kept them. */
  folders_inside_kept: number;
}

/**
 * A document as the list and a single read return it: a row that files a
 * meeting's minutes (#5949) carries what its row shows of them, a file
 * carries `null`.
 */
export type ListedDocument = ChapterDocument & {
  minutes: PostedMinutesFacts | null;
};

/** `findById`'s answer: a file's two signed links, `null` on a minutes row. */
export type OpenedDocument = ListedDocument & {
  downloadUrl: string | null;
  forcedDownloadUrl: string | null;
};

/**
 * A document that isn't there, or that this member can't see: one answer for
 * both, so a hidden file gives no hint it exists. The code lets a client tell
 * this refusal (a file removed since its row was drawn) from an unknown 404,
 * which its error reporter sends to Sentry (#7165).
 */
function documentNotFound(): NotFoundError {
  return new NotFoundError({
    code: 'document.not_found',
    message: 'Document not found',
  });
}

/**
 * A folder that isn't there, or that this member can't see: one answer for
 * both, as with a document, and coded so the apps leave it out of Sentry
 * like `document.not_found` (#7200).
 */
function folderNotFound(): NotFoundError {
  return new NotFoundError({
    code: 'document.folder_not_found',
    message: 'Folder not found',
  });
}
const MINUTES_ARE_THE_MEETINGS =
  "These are a meeting's minutes. Open them to change or delete them.";
const SYNCED_FOLDER_IS_DRIVES =
  'This folder comes from Google Drive. Rename or delete it in Drive, and Documents follows.';
const NOT_THIS_FOLDERS_MANAGER =
  'Only someone who can manage this folder can do that';

@Injectable()
export class ChapterDocumentService {
  private readonly logger = new Logger(ChapterDocumentService.name);

  constructor(
    @Inject(CHAPTER_DOCUMENT_REPOSITORY)
    private readonly documentRepo: IChapterDocumentRepository,
    @Inject(CHAPTER_DOCUMENT_FOLDER_REPOSITORY)
    private readonly folderRepo: IChapterDocumentFolderRepository,
    @Inject(CHAPTER_DOCUMENT_STAR_REPOSITORY)
    private readonly starRepo: IChapterDocumentStarRepository,
    @Inject(STORAGE_PROVIDER)
    private readonly storageProvider: IStorageProvider,
    private readonly typeService: ChapterDocumentTypeService,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    private readonly rbac: RbacService,
    private readonly accessLists: ChannelAccessListService,
    private readonly meetings: MeetingService,
    private readonly events: EventService,
    @Inject(CHAPTER_REPOSITORY)
    private readonly chapterRepo: IChapterRepository,
    private readonly drive: DriveFollowingService,
  ) {}

  // ---------------------------------------------------------------------------
  // Who can see (#3642 piece 1; `document-access.ts` decides)
  // ---------------------------------------------------------------------------

  /**
   * The member reading Documents: what they hold for lists, and their groups
   * when a list in play names one (`listsInPlay`).
   */
  async viewerFor(
    chapterId: string,
    userId: string,
    withGroups = true,
  ): Promise<DocumentViewer> {
    const member = await this.memberRepo.findByUserAndChapter(
      userId,
      chapterId,
    );
    return {
      userId,
      holder: await this.rbac.getChannelAccessHolder(
        chapterId,
        member,
        withGroups,
      ),
    };
  }

  /**
   * The documents in `documents` the member sees. With no list on any
   * folder or file in play, that's all the files, read without the viewer.
   * A row that files a meeting's minutes (#5949) is kept only when the
   * meeting's own rule lets the member read them, lists or no lists.
   */
  async visibleTo(
    chapterId: string,
    userId: string,
    documents: ChapterDocument[],
  ): Promise<ChapterDocument[]> {
    return (await this.seen(chapterId, userId, documents)).documents;
  }

  /**
   * The minutes rows among `documents` that `userId` may read, by the
   * meeting's own rule, and none while the chapter has Meetings off: a row
   * then opens minutes the app has put away, so it is shown to no one, as a
   * link to minutes is (`frappLinkModuleOn`). The chapter is read only when a
   * minutes row is in play.
   */
  private async readableMinutes(
    chapterId: string,
    userId: string,
    documents: readonly ChapterDocument[],
  ): Promise<Map<string, PostedMinutesFacts>> {
    const meetingIds = documents.flatMap((doc) =>
      doc.meeting_id ? [doc.meeting_id] : [],
    );
    if (meetingIds.length === 0) return new Map();
    const chapter = await this.chapterRepo.findById(chapterId);
    if (!isModuleEnabled(chapter?.enabled_modules ?? null, 'meetings')) {
      return new Map();
    }
    return this.meetings.readablePosted(chapterId, userId, meetingIds);
  }

  /**
   * The events `documents` were uploaded to that `userId` may see (#7974),
   * read only when one of them was.
   */
  private async seenEvents(
    chapterId: string,
    userId: string,
    documents: readonly Pick<ChapterDocument, 'event_id'>[],
  ): Promise<SeenEvents> {
    const ids = eventIdsOf(documents);
    if (ids.length === 0) return new Set<string>();
    const seen = new Set<string>();
    for (const chunk of chunkIds(ids)) {
      for (const event of await this.events.findVisibleByIds(
        chunk,
        chapterId,
        userId,
      )) {
        seen.add(event.id);
      }
    }
    return seen;
  }

  /**
   * `visibleTo`, with the minutes it read to decide: for each minutes row
   * kept, what its row shows.
   */
  private async seen(
    chapterId: string,
    userId: string,
    documents: ChapterDocument[],
  ): Promise<{
    documents: ChapterDocument[];
    minutes: ReadonlyMap<string, PostedMinutesFacts>;
  }> {
    if (documents.length === 0) return { documents: [], minutes: new Map() };
    const minutes = await this.readableMinutes(chapterId, userId, documents);
    // The meeting's rule first, before any shortcut below can skip it.
    const candidates = documents.filter(
      (doc) => doc.meeting_id === null || minutes.has(doc.meeting_id),
    );
    if (candidates.length === 0) return { documents: [], minutes };
    const folders = await this.folderRepo.findAmong(
      chapterId,
      candidates.flatMap((doc) => (doc.folder !== null ? [doc.folder] : [])),
      candidates.flatMap((doc) =>
        doc.drive_held_folder_id !== null ? [doc.drive_held_folder_id] : [],
      ),
    );
    const lists = folderListsByName(folders);
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    const heldIn = (doc: ChapterDocument) =>
      doc.drive_held_folder_id !== null
        ? byId.get(doc.drive_held_folder_id)
        : undefined;
    const inPlay = listsInPlay([
      ...candidates.map((doc) => doc.who_can_see),
      ...candidates.map((doc) => doc.also_seen_by),
      ...candidates.map((doc) =>
        doc.folder !== null ? lists.get(doc.folder) : null,
      ),
      ...candidates.map((doc) => heldIn(doc)?.who_can_see),
    ]);
    const fromEvents = candidates.some((doc) => doc.event_id !== null);
    if (!inPlay.any && !fromEvents) return { documents: candidates, minutes };
    const [viewer, events] = await Promise.all([
      this.viewerFor(chapterId, userId, inPlay.groups),
      this.seenEvents(chapterId, userId, candidates),
    ]);
    // A held Drive copy names the folder Drive put it in (#5220); a reader
    // who can't see that folder gets no hint it exists.
    return {
      documents: candidates
        .filter((doc) => canSeeDocument(doc, lists, viewer, minutes, events))
        .map((doc) => {
          const held = heldIn(doc);
          return held && !canSeeFolder(held, viewer)
            ? { ...doc, drive_held_folder_id: null }
            : doc;
        }),
      minutes,
    };
  }

  /**
   * The ids in `documentIds` that every one of `viewers` sees, for Ask's
   * check before an answer is posted to a channel (`AskPostService`): a file
   * one reader can't open is one the post would show them. A minutes row is
   * never in the answer: an answer can't draw on one as a document (minutes
   * are their own source, checked by `MeetingService.readableByAll`).
   */
  async visibleToAll(
    chapterId: string,
    documentIds: readonly string[],
    viewers: readonly DocumentReader[],
  ): Promise<Set<string>> {
    const ids = [...new Set(documentIds)];
    if (ids.length === 0) return new Set();
    const [documents, folders] = await Promise.all([
      this.documentRepo.findByIds(ids, chapterId),
      this.folderRepo.findByChapter(chapterId),
    ]);
    const lists = folderListsByName(folders);
    const events = await this.events.visibleToAll(
      eventIdsOf(documents),
      chapterId,
      viewers,
    );
    return new Set(
      documents
        .filter((doc) =>
          viewers.every((viewer) =>
            canSeeDocument(
              doc,
              lists,
              { userId: viewer.user_id, holder: viewer.channel_access },
              NO_READABLE_MINUTES,
              events,
            ),
          ),
        )
        .map((doc) => doc.id),
    );
  }

  /**
   * The file a member asked to send to a channel (#8187,
   * `POST /documents/{id}/send`, and its reach read): one they see, a 404
   * otherwise as a read answers. A row that files a meeting's minutes is a
   * 400: minutes are sent as minutes (`POST /meetings/{id}/send`), whose
   * card follows the meeting's own rule. Reads only: sending a file never
   * changes who may open it.
   */
  async sendableDocument(
    id: string,
    chapterId: string,
    userId: string,
  ): Promise<ChapterDocumentFile> {
    const document = await this.visibleDocument(id, chapterId, userId);
    if (!isDocumentFile(document)) {
      throw new InvalidInputError(
        'Only a file can be sent from Documents. Send minutes from their meeting.',
      );
    }
    return document;
  }

  /**
   * Of `viewers`, the user ids that see `file`, each by the rule a read of it
   * asks (`canSeeDocument`): its uploader, or its folder's list and its own,
   * or its added readers. The folder lists are read once however many
   * viewers there are, and each viewer's entries are the ones the caller
   * already resolved for the whole chapter at once
   * (`RbacService.getChapterMemberAccess`), with their groups when either
   * list names one. The per-member form of {@link visibleToAll}, for how
   * many in a channel can open a file sent there (#8187), and for who a link
   * written in the file has been shown to (`GoogleDriveLinkFilingService`).
   * Not for a row that files minutes, whose readers are the meeting's.
   */
  async seersOf(
    chapterId: string,
    file: ChapterDocument,
    viewers: readonly DocumentReader[],
  ): Promise<Set<string>> {
    if (viewers.length === 0) return new Set();
    const lists = folderListsByName(
      await this.folderRepo.findByChapter(chapterId),
    );
    const events = await this.events.visibleToEach(
      eventIdsOf([file]),
      chapterId,
      viewers,
    );
    return new Set(
      viewers
        .filter((viewer) =>
          canSeeDocument(
            file,
            lists,
            { userId: viewer.user_id, holder: viewer.channel_access },
            NO_READABLE_MINUTES,
            events.get(viewer.user_id) ?? new Set<string>(),
          ),
        )
        .map((viewer) => viewer.user_id),
    );
  }

  /**
   * Whether the member sees at least one file (`GET /documents/any`, #7112):
   * what the nav's not-set-up check and the setup checklist ask, which used
   * to read the whole list (`findByChapter`) only to count it. On a chapter
   * with an imported Drive that was thousands of rows read in serial pages,
   * every folder, and megabytes back in the bootstrap on every app open.
   *
   * It decides each file as `findByChapter` does with no folder, search or
   * minutes (`canSeeDocument`, files only), so the two never disagree on
   * "none": it walks the files in id order (narrow rows) and stops at the
   * first one the member sees. Of the folders it reads only those with a
   * list, name and list alone, and only once a page has no file that is
   * plainly open. The Drive-copy rewrite in `seen` changes what a row shows,
   * never whether it is shown, so it has no part here.
   */
  async hasVisible(chapterId: string, userId: string): Promise<boolean> {
    return (await this.firstVisibleId(chapterId, userId)) !== null;
  }

  /**
   * The title of one file the member sees, or null for none: what the setup
   * checklist's bylaws line shows once it is done (#6563).
   */
  async firstVisibleTitle(
    chapterId: string,
    userId: string,
  ): Promise<string | null> {
    const id = await this.firstVisibleId(chapterId, userId);
    if (id === null) return null;
    return (await this.documentRepo.findById(id, chapterId))?.title ?? null;
  }

  /** The first file in id order the member sees ({@link hasVisible}'s walk). */
  private async firstVisibleId(
    chapterId: string,
    userId: string,
  ): Promise<string | null> {
    // Read once, and only when a page has no file that is plainly open.
    let lists: ReadonlyMap<string, readonly string[] | null> | null = null;
    let viewer: { value: DocumentViewer; groups: boolean } | null = null;
    let after: string | null = null;
    let limit = HAS_VISIBLE_FIRST_PAGE;
    for (;;) {
      const page = await this.documentRepo.findFilePage(
        chapterId,
        after,
        limit,
      );
      // Only an empty page ends the walk: a server row cap below `limit`
      // makes every page short (`fetchAllById`).
      if (page.length === 0) return null;
      const open = page.find(
        (doc) =>
          isOwnUpload(doc, userId) ||
          (doc.folder === null &&
            doc.who_can_see === null &&
            doc.event_id === null),
      );
      if (open) return open.id;

      lists ??= folderListsByName(
        await this.folderRepo.findRestrictedLists(chapterId),
      );
      const known = lists;
      const inPlay = listsInPlay([
        ...page.map((doc) => doc.who_can_see),
        ...page.map((doc) => doc.also_seen_by),
        ...page.map((doc) =>
          doc.folder !== null ? known.get(doc.folder) : null,
        ),
      ]);
      // An event's file is its event's to open (#7974), lists or no lists.
      const free = page.find((doc) => doc.event_id === null);
      if (!inPlay.any && free) return free.id;
      const events = await this.seenEvents(chapterId, userId, page);
      if (viewer === null || (inPlay.groups && !viewer.groups)) {
        viewer = {
          value: await this.viewerFor(chapterId, userId, inPlay.groups),
          groups: inPlay.groups,
        };
      }
      const seer = viewer.value;
      const seen = page.find((doc) =>
        canSeeDocument(doc, known, seer, NO_READABLE_MINUTES, events),
      );
      if (seen) return seen.id;
      after = page[page.length - 1].id;
      limit = HAS_VISIBLE_PAGE;
    }
  }

  /**
   * The document, when the member sees it. One they can't is a 404, as one
   * never there is, so a hidden file's existence doesn't leak.
   */
  async visibleDocument(
    id: string,
    chapterId: string,
    userId: string,
  ): Promise<ChapterDocument> {
    const document = await this.documentRepo.findById(id, chapterId);
    if (!document) throw documentNotFound();
    const [visible] = await this.visibleTo(chapterId, userId, [document]);
    if (!visible) throw documentNotFound();
    return document;
  }

  /** The folder, when the member sees it; a 404 otherwise. */
  private async visibleFolder(
    id: string,
    chapterId: string,
    userId: string,
  ): Promise<ChapterDocumentFolder> {
    const folder = await this.folderRepo.findById(id, chapterId);
    if (!folder) throw folderNotFound();
    if (!(await this.seesFolder(folder, chapterId, userId))) {
      throw folderNotFound();
    }
    return folder;
  }

  /**
   * Whether the member sees `folder`: its list admits them, and, for a
   * repeating meeting's own folder (`isMinutesSeriesFolder`, #5949), they
   * see something in it. Without that second half a member the Exec
   * meetings leave out would read the series' name off its folder.
   */
  private async seesFolder(
    folder: ChapterDocumentFolder,
    chapterId: string,
    userId: string,
  ): Promise<boolean> {
    if (
      folder.who_can_see !== null &&
      !canSeeFolder(
        folder,
        await this.viewerFor(
          chapterId,
          userId,
          listsInPlay([folder.who_can_see]).groups,
        ),
      )
    ) {
      return false;
    }
    if (!isMinutesSeriesFolder(folder)) return true;
    const inside = await this.documentRepo.findInFolders(chapterId, [
      folder.name,
    ]);
    return (await this.visibleTo(chapterId, userId, inside)).length > 0;
  }

  // ---------------------------------------------------------------------------
  // Folder levels (#6449; `document-access.ts` decides). Seeing is settled
  // above and never here: a level says what someone who sees a folder may do.
  // ---------------------------------------------------------------------------

  /** The caller's two chapter-wide Documents permissions; `*` holds both. */
  private async held(
    chapterId: string,
    userId: string,
  ): Promise<DocumentPermissionsHeld> {
    const permissions = new Set(
      await this.rbac.getEffectivePermissions(chapterId, userId),
    );
    const all = permissions.has(WILDCARD);
    return {
      upload: all || permissions.has(SystemPermissions.CHAPTER_DOCS_UPLOAD),
      manage: all || permissions.has(SystemPermissions.CHAPTER_DOCS_MANAGE),
    };
  }

  /** The member's level in `folder`, or `null` when they don't see it. */
  private async levelIn(
    folder: ChapterDocumentFolder,
    chapterId: string,
    userId: string,
    held: DocumentPermissionsHeld,
    /** The caller already proved the member sees it (`visibleFolder`). */
    seen = false,
  ): Promise<FolderLevel | null> {
    if (!seen && !(await this.seesFolder(folder, chapterId, userId))) {
      return null;
    }
    if (held.manage) return 'manage';
    if (folder.can_edit.length === 0 && folder.can_manage.length === 0) {
      return 'view';
    }
    // Levels name tiers and roles only, so the holder needs no groups.
    const { holder } = await this.viewerFor(chapterId, userId, false);
    return levelOfSeer(folder, holder, held);
  }

  /** `folder` with the caller's level in it, for a route's answer. */
  private async leveled(
    folder: ChapterDocumentFolder,
    chapterId: string,
    userId: string,
    held: DocumentPermissionsHeld,
    /** Its lists are the ones the caller was just shown to see it by. */
    seen = false,
  ): Promise<LeveledFolder> {
    // Someone who just saved themselves off a folder's lists reads as Can
    // view on the answer, and no folder at all on the next read.
    const level =
      (await this.levelIn(folder, chapterId, userId, held, seen)) ?? 'view';
    return { ...folder, my_level: level, my_can_add: mayAddAt(level, held) };
  }

  /** The folder with the caller's level, when it is at least `least`. */
  private async folderAtLevel(
    id: string,
    chapterId: string,
    userId: string,
    least: FolderLevel,
  ): Promise<{ folder: ChapterDocumentFolder; held: DocumentPermissionsHeld }> {
    const folder = await this.visibleFolder(id, chapterId, userId);
    const held = await this.held(chapterId, userId);
    if (
      !levelAtLeast(
        await this.levelIn(folder, chapterId, userId, held, true),
        least,
      )
    ) {
      throw new NotAllowedError(NOT_THIS_FOLDERS_MANAGER);
    }
    return { folder, held };
  }

  /**
   * The caller's level over each of `documents`, all of which they see: the
   * level they hold in its folder. A file at the top level has no folder to
   * hold a level in, so only `chapter_docs:manage` reaches past Can view
   * there, as it does for an uploader's own file in a folder they can't see.
   */
  private async levelsOver(
    documents: readonly ChapterDocument[],
    chapterId: string,
    userId: string,
    held: DocumentPermissionsHeld,
  ): Promise<(document: ChapterDocument) => FolderLevel> {
    const [byLists, addedOnly] = await Promise.all([
      this.levelsByFolder(documents, chapterId, userId, held),
      this.seenOnlyThroughAddedReaders(documents, chapterId, userId),
    ]);
    // A file the member sees only because its added readers name them
    // (#7890) is theirs to open, not to run: Can view, whatever they hold,
    // as its folder is when shown only to find it.
    return (document) =>
      addedOnly.has(document.id) ? 'view' : byLists(document);
  }

  /**
   * The ids among `documents` the member sees only through their added
   * readers: their folder's list and their own leave the member out. Read
   * only when one of them adds readers.
   */
  private async seenOnlyThroughAddedReaders(
    documents: readonly ChapterDocument[],
    chapterId: string,
    userId: string,
  ): Promise<Set<string>> {
    const widened = documents.filter((doc) => doc.also_seen_by !== null);
    if (widened.length === 0) return new Set();
    const [folders, viewer, events] = await Promise.all([
      this.folderRepo.findByChapter(chapterId),
      this.viewerFor(chapterId, userId),
      this.seenEvents(chapterId, userId, widened),
    ]);
    const lists = folderListsByName(folders);
    return new Set(
      widened
        .filter((doc) =>
          // An event's file has its event's invite for a list (#7974).
          doc.event_id !== null
            ? !viewer.holder.wildcard && !events.has(doc.event_id)
            : !(
                documentListAdmits(
                  doc.folder !== null ? (lists.get(doc.folder) ?? null) : null,
                  viewer.holder,
                ) && documentListAdmits(doc.who_can_see, viewer.holder)
              ),
        )
        .map((doc) => doc.id),
    );
  }

  private async levelsByFolder(
    documents: readonly ChapterDocument[],
    chapterId: string,
    userId: string,
    held: DocumentPermissionsHeld,
  ): Promise<(document: ChapterDocument) => FolderLevel> {
    if (held.manage) return () => 'manage';
    const names = new Set(
      documents.flatMap((doc) => (doc.folder !== null ? [doc.folder] : [])),
    );
    // One read for the folders in play, and one holder for all of them.
    const [only] = names;
    const folders =
      names.size === 0
        ? []
        : names.size === 1
          ? [await this.folderRepo.findByName(chapterId, only)]
          : (await this.folderRepo.findByChapter(chapterId)).filter((folder) =>
              names.has(folder.name),
            );
    // Only a folder that gives a level can raise anyone past Can view.
    const giving = folders.filter(
      (folder): folder is ChapterDocumentFolder =>
        folder !== null &&
        folder.can_edit.length + folder.can_manage.length > 0,
    );
    if (giving.length === 0) return () => 'view';
    // The documents are ones the caller sees, so a repeating meeting's
    // folder among these is one they see something in (`seesFolder`'s second
    // half); the folder's own list is all that is left to ask.
    const viewer = await this.viewerFor(
      chapterId,
      userId,
      listsInPlay(giving.map((folder) => folder.who_can_see)).groups,
    );
    const levels = new Map<string, FolderLevel>(
      giving.map((folder) => [
        folder.name,
        canSeeFolder(folder, viewer)
          ? levelOfSeer(folder, viewer.holder, held)
          : 'view',
      ]),
    );
    return (document) =>
      (document.folder !== null && levels.get(document.folder)) || 'view';
  }

  /**
   * Whether the caller may add a file anywhere: `chapter_docs:upload`, or
   * Can edit in some folder. A signed upload link is minted before its file
   * has a folder, so this is all minting one can ask; filing it asks the
   * folder (`assertMayAddTo`).
   */
  private async mayAddSomewhere(
    chapterId: string,
    userId: string,
    held?: DocumentPermissionsHeld,
  ): Promise<boolean> {
    if ((held ?? (await this.held(chapterId, userId))).upload) return true;
    return (await this.listFolders(chapterId, userId)).some(
      (folder) => folder.my_can_add,
    );
  }

  /**
   * Everywhere the caller may add a file (`assertMayAddTo`): the folders, and
   * whether the top of Documents is one of the places. What a picker offers
   * before anyone presses Add (`GoogleDriveLinkFilingService`).
   */
  async placesToAdd(
    chapterId: string,
    userId: string,
  ): Promise<{ folders: LeveledFolder[]; top: boolean }> {
    const [folders, held] = await Promise.all([
      this.listFolders(chapterId, userId),
      this.held(chapterId, userId),
    ]);
    return {
      folders: folders.filter((folder) => folder.my_can_add),
      top: held.upload,
    };
  }

  /**
   * What adding a file to `folder` takes: `chapter_docs:upload` (which adds
   * wherever its holder sees, the top level and a folder not made yet
   * included; `checkedFiling` asks the seeing), or Can edit in a folder the
   * chapter has.
   */
  private async assertMayAddTo(
    chapterId: string,
    userId: string,
    folder: string | null,
    held: DocumentPermissionsHeld,
    /** One batch's answers by folder, so 25 files into one folder ask once. */
    asked?: Map<string | null, Promise<void>>,
  ): Promise<void> {
    if (held.upload) return;
    if (asked) {
      const known =
        asked.get(folder) ??
        this.assertMayAddTo(chapterId, userId, folder, held);
      asked.set(folder, known);
      return known;
    }
    const existing =
      folder !== null
        ? await this.folderRepo.findByName(chapterId, folder)
        : null;
    if (!existing) {
      throw new NotAllowedError(
        'Only someone who can upload files can add one at the top level or to a new folder',
      );
    }
    if (
      !levelAtLeast(
        await this.levelIn(existing, chapterId, userId, held),
        'edit',
      )
    ) {
      throw new NotAllowedError("You can't file into that folder");
    }
  }

  /**
   * `assertMayAddTo` for another service that files a document (a Google
   * Drive file added by its link): the same rule as an upload's.
   */
  async assertMayAdd(
    chapterId: string,
    userId: string,
    folder: string | null,
  ): Promise<void> {
    await this.assertMayAddTo(
      chapterId,
      userId,
      folder,
      await this.held(chapterId, userId),
    );
  }

  /**
   * Refuses lists that take Can edit or Can manage from a tier or role that
   * outranks the caller, or move one down a level (`loweredOutranking`).
   */
  private assertLowersNoOneAbove(
    context: Awaited<ReturnType<RbacService['getRankContext']>>,
    before: Pick<ChapterDocumentFolderAccess, 'can_edit' | 'can_manage'>,
    after: Pick<ChapterDocumentFolderAccess, 'can_edit' | 'can_manage'>,
  ): void {
    const lowered = loweredOutranking(
      before,
      after,
      entriesOutranking(
        context.reach,
        context.tiers,
        context.roles,
        context.positions,
      ),
    );
    if (lowered.length > 0) {
      throw new NotAllowedError(
        "You can't lower what a tier or role that outranks you can do in this folder",
      );
    }
  }

  /**
   * What the caller's who-can-see picker offers, and the tiers it keeps, for
   * anyone who sets a list: an uploader (a file's list is theirs), whoever
   * edits or manages a folder, and `chapter_docs:manage` wherever it is held.
   */
  async accessOptions(
    chapterId: string,
    userId: string,
  ): Promise<DocumentAccessOptions> {
    // `chapter_docs:manage` alone reads it too, as it did when the route
    // asked for either permission: it sets a new top-level folder's list and
    // a Drive connection's with no folder in sight.
    const held = await this.held(chapterId, userId);
    if (
      !held.manage &&
      !(await this.mayAddSomewhere(chapterId, userId, held))
    ) {
      throw new NotAllowedError(
        "You can't set who sees a file until you can add one",
      );
    }
    const [options, context] = await Promise.all([
      this.accessLists.listOptions(chapterId),
      this.rbac.getRankContext(chapterId, userId),
    ]);
    return {
      options,
      always: tiersAListKeeps(context.reach, context.tiers),
      kept_tiers: tiersAFolderKeeps(context.reach, context.tiers),
      outranking: entriesOutranking(
        context.reach,
        context.tiers,
        context.roles,
        context.positions,
      ),
    };
  }

  /**
   * Saves who can see, edit and manage a folder
   * (`PUT /documents/folders/:id/access`), for someone who can manage it.
   *
   * - An entry holds one level, and on a limited folder everyone given a
   *   level is on the list of who sees it (`settledFolderAccess`).
   * - The lists keep the caller's tier and every tier above (every tier, for
   *   a caller outside them), and never lower what a tier or role that
   *   outranks the caller can do here.
   * - Can edit and Can manage go to tiers and roles only: groups are being
   *   removed (Paul, 2026-11-30), so nothing new reads one.
   * - With `inside`, the folders inside it that the caller sees and that
   *   held the same lists take the new ones; one given lists of its own
   *   keeps them, and is counted. One hidden from the caller (a repeating
   *   meeting's folder none of whose minutes they may read) is neither.
   *
   * The write is one transaction that lands only on the lists read here
   * (`set_document_folder_access`): what the caller may save was decided
   * from them, so a save over lists that moved meanwhile is a 409.
   */
  async setFolderAccess(
    id: string,
    chapterId: string,
    userId: string,
    asked: ChapterDocumentFolderAccess & { inside?: boolean },
  ): Promise<FolderAccessSaved> {
    const { folder, held } = await this.folderAtLevel(
      id,
      chapterId,
      userId,
      'manage',
    );
    const lower = (list: readonly string[]) =>
      list.map((entry) => entry.toLowerCase());
    const levels = [...lower(asked.can_edit), ...lower(asked.can_manage)];
    if (levels.some((entry) => entry.startsWith('group:'))) {
      throw new InvalidInputError(
        'Can edit and Can manage go to a tier or a role',
      );
    }
    const context = await this.rbac.getRankContext(chapterId, userId);
    const next = settledFolderAccess(
      {
        who_can_see: asked.who_can_see && lower(asked.who_can_see),
        can_edit: lower(asked.can_edit),
        can_manage: lower(asked.can_manage),
      },
      tiersAFolderKeeps(context.reach, context.tiers),
    );
    // Every entry is checked as a channel's is: this chapter's, and no class
    // year or major. An empty list of who sees it is refused there too.
    const named = next.who_can_see ?? [...next.can_edit, ...next.can_manage];
    if (next.who_can_see !== null || named.length > 0) {
      await this.accessLists.normalize(chapterId, { who_can_see: named });
    }
    this.assertLowersNoOneAbove(context, folder, next);

    const inside =
      asked.inside === true
        ? (await this.listFolders(chapterId, userId))
            .filter(
              (other) =>
                other.id !== folder.id &&
                other.name.startsWith(
                  `${folder.name}${DOCUMENT_FOLDER_PATH_SEPARATOR}`,
                ),
            )
            .map((other) => other.id)
        : [];
    const saved = this.savedFolder(
      await this.folderRepo.setAccess(id, chapterId, folder, next, inside),
    );
    return {
      folder: await this.leveled(saved.folder, chapterId, userId, held),
      folders_inside_changed: saved.inside_changed,
      folders_inside_kept: saved.inside_kept,
    };
  }

  /**
   * A list a write sends, as stored: `undefined` leaves it alone, `null` is
   * everyone (or, on a file, the same as its folder). A list is checked as a
   * channel's is (every entry this chapter's, no class year, not empty) and
   * keeps the caller's tier and every tier above (Paul's pick 3), so nobody
   * hides a file from those who outrank them, or from themselves.
   */
  async checkedList(
    chapterId: string,
    userId: string,
    list: string[] | null | undefined,
  ): Promise<string[] | null | undefined> {
    if (list === undefined || list === null) return list;
    const kept = await this.listAsKept(chapterId, userId, list);
    if (kept === null) {
      throw new NotAllowedError(
        "You can't limit who sees a file until you hold a role in one of the chapter's tiers",
      );
    }
    return kept;
  }

  /**
   * `list` as it would be stored for the caller, with the tiers it always
   * keeps (`checkedList`), or `null` when they rank outside the tiers and may
   * not set one.
   */
  async listAsKept(
    chapterId: string,
    userId: string,
    list: readonly string[],
  ): Promise<string[] | null> {
    const [{ who_can_see: checked }, context] = await Promise.all([
      this.accessLists.normalize(chapterId, { who_can_see: [...list] }),
      this.rbac.getRankContext(chapterId, userId),
    ]);
    const kept = tiersAListKeeps(context.reach, context.tiers);
    return kept && normalizeChannelAccessList([...(checked ?? []), ...kept]);
  }

  /**
   * Sets who can see one file (`PUT /documents/:id/access`): its uploader, or
   * someone who can manage its folder, among those who see it.
   */
  async setDocumentAccess(
    id: string,
    chapterId: string,
    userId: string,
    whoCanSee: string[] | null,
  ): Promise<ChapterDocument> {
    const document = await this.visibleDocument(id, chapterId, userId);
    // Minutes are read by those their meeting invites whom their folder
    // lets in (#7889); a set reaches more of them through its added readers
    // (`also_seen_by`), never through a list of its own. Clearing one a
    // deleted folder left on the row is still allowed.
    const block = documentActionBlock('access', document);
    if (block === 'minutes' && whoCanSee !== null) {
      throw new ConflictError(
        'Minutes are read by those the meeting invites whom their folder lets in. Add readers to these minutes, or change the folder.',
      );
    }
    // An event's file is opened by whoever the event invites (#7974).
    if (block === 'event' && whoCanSee !== null) {
      throw new ConflictError(
        'This file was added to an event, so whoever the event invites can open it. Add readers to the file, or change who the event invites.',
      );
    }
    // Google Drive can't close one file to people who open its folder.
    if (
      whoCanSee !== null &&
      isDriveFolderCopy(document) &&
      (await this.drive.follows(chapterId))
    ) {
      throw new ConflictError(
        'In Google Drive, everyone who opens the folder opens this file too. Change who sees the folder, or move the file in Drive.',
      );
    }
    await this.assertOwnOrLevel(
      [document],
      chapterId,
      userId,
      'access',
      'change who sees it',
    );
    const list = (await this.checkedList(chapterId, userId, whoCanSee)) ?? null;
    const updated = await this.documentRepo.setWhoCanSee(id, chapterId, list);
    if (!updated) throw documentNotFound();
    return updated;
  }

  /**
   * Renames or refiles one document (`PATCH /documents/:id`, #5563): its
   * uploader, or a member who manages documents, among those who see it, as
   * for who sees it (`setDocumentAccess`). A copy from the connected Drive
   * folder is Drive's to rename and move: the next pass would undo either.
   * A file added by its link keeps Drive's name (the next copy brings it
   * back) but can be moved. What a move takes is `checkedMove`.
   */
  async updateDocument(
    id: string,
    chapterId: string,
    userId: string,
    change: {
      title?: string;
      folder?: string | null;
      also_seen_by?: string[] | null;
    },
  ): Promise<ChapterDocument> {
    if (
      change.title === undefined &&
      change.folder === undefined &&
      change.also_seen_by === undefined
    ) {
      throw new InvalidInputError('Send a new title, folder or readers');
    }
    const document = await this.visibleDocument(id, chapterId, userId);
    // Every check runs before anything is written, so a refused request
    // changes nothing: the readers are checked here and saved last.
    const readers =
      change.also_seen_by !== undefined
        ? await this.checkedAddedReaders(
            document,
            chapterId,
            userId,
            change.also_seen_by,
          )
        : undefined;
    const saveReaders = async (): Promise<ChapterDocument> => {
      if (readers === undefined) return document;
      const updated = await this.documentRepo.setAlsoSeenBy(
        document.id,
        chapterId,
        readers,
      );
      if (!updated) throw documentNotFound();
      return updated;
    };
    if (change.title === undefined && change.folder === undefined) {
      return saveReaders();
    }
    const mover = await this.assertMayRefile([document], chapterId, userId);

    const patch: { title?: string; folder?: string | null } = {};
    if (change.title !== undefined) {
      const title = change.title.trim();
      if (title === '') {
        throw new InvalidInputError('A file needs a name');
      }
      // Against the stored name trimmed: a linked file's name can keep a
      // space Drive had before its extension, and sending it back unchanged
      // isn't a rename.
      if (title !== document.title.trim()) {
        const block = documentActionBlock('rename', document);
        if (block === 'minutes') {
          throw new ConflictError(
            "Minutes take their meeting's name. Rename the meeting, and Documents follows.",
          );
        }
        if (block === 'drive') {
          throw new ConflictError(
            'This file keeps its name from Google Drive. Rename it in Drive, and Documents follows.',
          );
        }
        patch.title = title;
      }
    }
    if (change.folder !== undefined) {
      const folder = normalizeFolderName(change.folder);
      if (folder !== document.folder) {
        await this.checkedMove([document], chapterId, userId, folder, mover);
        patch.folder = folder;
      }
    }
    const current = await saveReaders();
    if (Object.keys(patch).length === 0) return current;

    const updated = await this.documentRepo.updateFiling(id, chapterId, patch);
    if (!updated) throw documentNotFound();
    return updated;
  }

  /**
   * Checks the readers a file adds past its folder's list and its own
   * (`also_seen_by`, #7890; Paul, 2026-12-02: a single file can carry more
   * access than its folder), for whoever may set its list (its uploader, or
   * someone who manages its folder). Each entry is checked as a list's is;
   * none (`null` or empty) adds nobody. On a meeting's minutes the invite
   * still caps who reads, so this only lets in more of those it invites.
   */
  private async checkedAddedReaders(
    document: ChapterDocument,
    chapterId: string,
    userId: string,
    list: string[] | null,
  ): Promise<string[] | null> {
    await this.assertOwnOrLevel(
      [document],
      chapterId,
      userId,
      'readers',
      'add readers to it',
    );
    let next: string[] | null = null;
    if (list !== null && list.length > 0) {
      const { who_can_see: checked } = await this.accessLists.normalize(
        chapterId,
        { who_can_see: list },
      );
      next = normalizeChannelAccessList(checked ?? []);
      if (next !== null && next.length === 0) next = null;
    }
    return next;
  }

  /**
   * Refiles many documents into one folder (`POST /documents/move`, #5563).
   * Every one must be a file the caller sees and may refile
   * (`updateDocument`'s rules), or none moves. A file deleted while the move
   * runs is left out of the answer.
   */
  async moveDocuments(
    ids: string[],
    chapterId: string,
    userId: string,
    folder: string | null,
  ): Promise<ChapterDocument[]> {
    const unique = [...new Set(ids)];
    const documents = await this.visibleTo(
      chapterId,
      userId,
      await this.documentRepo.findByIds(unique, chapterId),
    );
    if (documents.length !== unique.length) {
      throw documentNotFound();
    }
    const mover = await this.assertMayRefile(documents, chapterId, userId);
    const target = normalizeFolderName(folder);
    await this.checkedMove(documents, chapterId, userId, target, mover);
    return this.documentRepo.moveMany(unique, chapterId, target);
  }

  /**
   * What moving `documents` into `target` takes, past who may refile them:
   * - Seeing each folder they leave. An uploader sees their own file even in
   *   a folder whose list they were later left off, and taking it out would
   *   open it to more people than that list.
   * - Seeing `target` (`checkedFiling`).
   * - For someone moving a file only because they can edit its folder (not
   *   its uploader, and without `chapter_docs:manage`): what adding a file
   *   to `target` takes (`assertMayAddTo`), since the move adds one there.
   * - For a folder the chapter doesn't have yet, leave to make one: upload or
   *   manage, as an upload or `POST /documents/folders` needs. Someone who
   *   uploaded a file and has since lost upload keeps refiling it among the
   *   chapter's folders, but makes no new ones.
   */
  private async checkedMove(
    documents: ChapterDocument[],
    chapterId: string,
    userId: string,
    target: string | null,
    mover: { held: DocumentPermissionsHeld; ownsAll: boolean },
  ): Promise<void> {
    // An event's file is opened by the event's invite wherever it is filed
    // (#7974), so taking it out of a folder opens it to nobody new.
    const leaving = new Set(
      documents
        .filter((doc) => doc.event_id === null)
        .map((doc) => doc.folder)
        .filter((name): name is string => name !== null && name !== target),
    );
    for (const name of leaving) {
      const folder = await this.folderRepo.findByName(chapterId, name);
      if (folder && !(await this.seesFolder(folder, chapterId, userId))) {
        throw new NotAllowedError(
          "You can't move a file out of a folder you can't see",
        );
      }
    }
    await this.checkedFiling(chapterId, userId, target, undefined);
    if (!mover.ownsAll && !mover.held.manage) {
      await this.assertMayAddTo(chapterId, userId, target, mover.held);
    }
    if (target === null) return;
    if (
      !(await this.folderRepo.findByName(chapterId, target)) &&
      !mover.held.upload &&
      !mover.held.manage
    ) {
      throw new NotAllowedError(
        'Only someone who can upload files can make a new folder',
      );
    }
    await this.ensureFolder(target, chapterId, userId);
  }

  /**
   * Refiling is for a file's uploader or someone who can edit its folder,
   * and never for a copy from the connected Drive folder. Answers what the
   * move's own checks need of the caller (`checkedMove`).
   */
  private async assertMayRefile(
    documents: ChapterDocument[],
    chapterId: string,
    userId: string,
  ): Promise<{ held: DocumentPermissionsHeld; ownsAll: boolean }> {
    if (documents.some((doc) => documentActionBlock('move', doc) !== null)) {
      throw new ConflictError(
        "This file comes from the chapter's Google Drive folder. Rename or move it in Google Drive, and Documents follows.",
      );
    }
    const held = await this.assertOwnOrLevel(
      documents,
      chapterId,
      userId,
      'move',
      'rename or move it',
    );
    return {
      held,
      ownsAll: documents.every((doc) => isOwnUpload(doc, userId)),
    };
  }

  /**
   * Who may change a file (#6449), by the rule its menu offers the action by
   * (`DOCUMENT_ACTION_RULES`): its uploader where the action is theirs, or
   * someone whose level in its folder reaches it. `chapter_docs:manage` is
   * Can manage wherever its holder sees (`levelsOver`).
   */
  private async assertOwnOrLevel(
    documents: ChapterDocument[],
    chapterId: string,
    userId: string,
    action: DocumentAction,
    doing: string,
  ): Promise<DocumentPermissionsHeld> {
    const held = await this.held(chapterId, userId);
    const own = (doc: ChapterDocument) =>
      uploaderMay(action, doc, { userId, uploads: held.upload });
    if (documents.every(own)) return held;
    const levelOf = await this.levelsOver(documents, chapterId, userId, held);
    const { level, uploader } = DOCUMENT_ACTION_RULES[action];
    if (
      !documents.every((doc) => own(doc) || levelAtLeast(levelOf(doc), level))
    ) {
      throw new NotAllowedError(
        `Only ${uploader ? 'whoever uploaded a file, or ' : ''}someone who can ${level} its folder${uploader ? ',' : ''} can ${doing}`,
      );
    }
    return held;
  }

  /**
   * Moves a held Drive copy into the folder Drive put it in (#5220): sync
   * left it where it was because more people may see that folder. Only for
   * a member who manages documents (the route's permission) and sees both
   * the copy and that folder. The next sync finds it where Drive has it.
   */
  async openUpDriveCopy(
    id: string,
    chapterId: string,
    userId: string,
  ): Promise<ChapterDocument> {
    const document = await this.visibleDocument(id, chapterId, userId);
    if (document.drive_held_folder_id === null) {
      throw new ConflictError('This file is already where Google Drive has it');
    }
    const folder = await this.visibleFolder(
      document.drive_held_folder_id,
      chapterId,
      userId,
    );
    await this.documentRepo.updateDriveCopy(id, chapterId, {
      folder: folder.name,
      drive_held_folder_id: null,
    });
    const moved = await this.documentRepo.findById(id, chapterId);
    if (!moved) throw documentNotFound();
    return moved;
  }

  /**
   * A signed upload link, for a member who may add a file somewhere
   * (`mayAddSomewhere`); filing it asks the folder.
   */
  async requestUploadUrl(
    input: RequestUploadUrlInput,
    userId: string,
    /** The event the file is for, when it is uploaded to one (#7974). */
    eventId?: string,
  ) {
    if (eventId !== undefined) {
      await this.assertMayAttachTo(eventId, input.chapterId, userId);
    } else {
      await this.assertMayAddSomewhere(input.chapterId, userId);
    }
    return this.mintUpload(input);
  }

  /**
   * Whether `userId` may upload a file to `eventId` (#7974): whoever can
   * change the event's attachments, which needs no Documents permission. A
   * 404 for an event they can't see, as its own read answers.
   */
  private async assertMayAttachTo(
    eventId: string,
    chapterId: string,
    userId: string,
  ): Promise<void> {
    await this.events.findById(eventId, chapterId, userId);
    await this.events.assertMayUpdate(eventId, chapterId, userId, {
      attachments: [],
    });
  }

  /** Refuses a member who may add a file nowhere (`mayAddSomewhere`). */
  async assertMayAddSomewhere(
    chapterId: string,
    userId: string,
  ): Promise<void> {
    if (!(await this.mayAddSomewhere(chapterId, userId))) {
      throw new NotAllowedError(
        "You can't add files to this chapter's documents",
      );
    }
  }

  private async mintUpload(input: RequestUploadUrlInput) {
    assertUploadRequestAllowed('document', input);
    const { signedUrl, storagePath, uploadId } = await mintChapterUpload(
      this.storageProvider,
      DOCUMENTS_BUCKET,
      `chapters/${input.chapterId}/documents/`,
      input,
    );
    return { signedUrl, storagePath, documentId: uploadId };
  }

  /**
   * Signed upload links for several files at once (a folder import, #2242),
   * each checked as {@link requestUploadUrl} checks one. One refused file
   * refuses the call, naming which, since the client checked them all first.
   */
  async requestUploadUrls(
    chapterId: string,
    files: RequestUploadUrlFile[],
    userId: string,
  ) {
    await this.assertMayAddSomewhere(chapterId, userId);
    const tickets: Awaited<ReturnType<typeof this.mintUpload>>[] = [];
    for (const [index, file] of files.entries()) {
      try {
        tickets.push(await this.mintUpload({ chapterId, ...file }));
      } catch (error) {
        if (error instanceof InvalidInputError) {
          throw new InvalidInputError(
            `File ${index + 1} (${file.filename}): ${error.message}`,
          );
        }
        throw error;
      }
    }
    return tickets;
  }

  /**
   * Files several uploads at once (a folder import, #2242), each as
   * {@link confirmUpload} files one. A refusal of one (a bad type, a full
   * type list, a path outside the chapter) is reported against it and the
   * rest still file, since their bytes are already in storage. Anything else
   * fails the call. Confirming is idempotent per stored object, and the web
   * import keeps each file's storage path across retries, so retrying a
   * failed call files what wasn't filed and answers the rest with the
   * documents already filed.
   */
  async confirmUploads(
    inputs: ConfirmUploadInput[],
  ): Promise<ConfirmUploadResult[]> {
    const results: ConfirmUploadResult[] = [];
    // One import is one member's, so what they hold is read once for it.
    const held = new Map<string, Promise<DocumentPermissionsHeld>>();
    const heldBy = (input: ConfirmUploadInput) => {
      const key = `${input.chapter_id}:${input.uploaded_by}`;
      const known =
        held.get(key) ?? this.held(input.chapter_id, input.uploaded_by);
      held.set(key, known);
      return known;
    };
    const mayAdd = new Map<string | null, Promise<void>>();
    for (const input of inputs) {
      try {
        results.push({
          storage_path: input.storage_path,
          document: await this.confirmUpload(input, {
            held: await heldBy(input),
            mayAdd,
          }),
        });
      } catch (error) {
        if (!isRefusal(error) || error.getStatus() >= 500) {
          throw error;
        }
        results.push({
          storage_path: input.storage_path,
          error: error.message,
        });
      }
    }
    return results;
  }

  async confirmUpload(
    input: ConfirmUploadInput,
    /** What a batch already read for its one member (`confirmUploads`). */
    batch?: {
      held: DocumentPermissionsHeld;
      mayAdd: Map<string | null, Promise<void>>;
    },
  ): Promise<ChapterDocument> {
    assertMintedDocumentPath(input.chapter_id, input.storage_path);
    assertDocumentContentType(input.content_type);

    const eventId = input.event_id ?? null;
    if (
      eventId !== null &&
      (input.folder != null || input.who_can_see != null)
    ) {
      throw new InvalidInputError(
        "An event's file goes in Event files, and whoever the event invites can open it",
      );
    }
    const folder =
      eventId !== null ? EVENT_FILES_FOLDER : normalizeFolderName(input.folder);
    // First, as the route's permission was until folders had levels (#6449).
    if (eventId !== null) {
      await this.assertMayAttachTo(
        eventId,
        input.chapter_id,
        input.uploaded_by,
      );
    } else {
      await this.assertMayAddTo(
        input.chapter_id,
        input.uploaded_by,
        folder,
        batch?.held ?? (await this.held(input.chapter_id, input.uploaded_by)),
        batch?.mayAdd,
      );
    }

    // Idempotent on the stored object (#3399): confirming a path that is
    // already filed answers with that row, unchanged, instead of filing it
    // twice. Two rows on one object would break delete, which removes the
    // object. This read comes before the folder is registered, so a replay or
    // a refusal answered here leaves no folder behind. Two confirms racing
    // past it meet the unique index instead, and `create` hands the loser the
    // winner's row; the loser has registered its folder by then, which at
    // worst leaves one empty folder in the uploader's own chapter.
    const filed = await this.documentRepo.findByStoragePath(
      input.storage_path,
      input.chapter_id,
    );
    if (filed) return this.filedFor(filed, input.uploaded_by);

    // An event's file is filed in a folder its uploader need not see.
    const whoCanSee =
      eventId !== null
        ? null
        : await this.checkedFiling(
            input.chapter_id,
            input.uploaded_by,
            folder,
            input.who_can_see,
          );

    // Uploading into a folder that was never explicitly created is still
    // allowed — it is how every folder came into being before folders were
    // first-class. Register it so it shows up in the folder list and can be
    // renamed, reordered, and deleted like any other.
    // The type is stored in the chapter's own spelling, and a type the
    // chapter doesn't have yet joins its list, as a new folder does
    // (`spec/behavior/chapter-docs.md` § Document types). Resolved before the
    // folder, so a refusal (a full list) leaves no folder behind.
    const documentType = await this.typeService.resolveForUpload(
      input.chapter_id,
      input.document_type,
    );

    if (eventId !== null) {
      await this.ensureEventFilesFolder(input.chapter_id, input.uploaded_by);
    } else if (folder !== null) {
      await this.ensureFolder(folder, input.chapter_id, input.uploaded_by);
    }

    // Last before the row, once nothing above can refuse: a photo is filed
    // without the place it was taken (#6470).
    await stripUploadedPhotoMetadata(
      this.storageProvider,
      DOCUMENTS_BUCKET,
      input.storage_path,
    );
    const document = await this.documentRepo.create({
      chapter_id: input.chapter_id,
      title: input.title,
      description: input.description ?? null,
      folder,
      storage_path: input.storage_path,
      uploaded_by: input.uploaded_by,
      content_type: input.content_type ?? null,
      byte_size: input.byte_size ?? null,
      document_type: documentType,
      effective_date: input.effective_date ?? null,
      who_can_see: whoCanSee,
      event_id: eventId,
    });
    return this.filedFor(document, input.uploaded_by);
  }

  /**
   * A filed row goes back only to the member who filed it. Every member who
   * can read the library sees a document's `storage_path`, so a confirm from
   * anyone else is not a retry of their own upload.
   */
  private filedFor(
    document: ChapterDocument,
    uploadedBy: string,
  ): ChapterDocument {
    if (document.uploaded_by !== uploadedBy) {
      throw new ConflictError('That upload has already been filed');
    }
    return document;
  }

  // ---------------------------------------------------------------------------
  // A new version of an uploaded file (#6055 part 3)
  // ---------------------------------------------------------------------------

  /**
   * A signed upload link for a new version of one file
   * (`POST /documents/:id/version-upload-url`): checked as any upload is
   * (type, size), for a file the caller may give a new version
   * ({@link replaceableDocument}). Nothing changes until
   * {@link replaceFile} confirms it.
   */
  async requestVersionUploadUrl(
    id: string,
    chapterId: string,
    userId: string,
    file: RequestUploadUrlFile,
  ) {
    await this.replaceableDocument(id, chapterId, userId);
    return this.mintUpload({ chapterId, ...file });
  }

  /**
   * Puts a new version's stored file in place of the old one
   * (`PUT /documents/:id/file`). The row keeps its id, title, folder, who can
   * see it, pin, stars, links and uploader; only the file and what describes
   * it (type, size) change. The new path wakes Ask's index on its own: the
   * `chapter_documents` corpus trigger re-reads a row whose `storage_path`
   * changes, as it does when the Drive sync copies a file again in place.
   *
   * No history: the earlier file is deleted once the row points at the new
   * one, as the Drive sync does with a replaced copy. Idempotent: sending the
   * path the row already has (a retry whose answer was lost) answers with the
   * row unchanged.
   */
  async replaceFile(
    id: string,
    chapterId: string,
    userId: string,
    input: { storage_path: string; content_type: string; byte_size?: number },
  ): Promise<ChapterDocument> {
    const document = await this.replaceableDocument(id, chapterId, userId);
    if (input.storage_path === document.storage_path) return document;
    assertMintedDocumentPath(chapterId, input.storage_path);
    assertDocumentContentType(input.content_type);
    // The bytes must be there before the row moves onto them and the old
    // file goes: a path that was minted but never uploaded to would leave
    // the document pointing at nothing, with its earlier file deleted.
    await assertUploadedPathUnder(
      this.storageProvider,
      DOCUMENTS_BUCKET,
      `chapters/${chapterId}/documents/`,
      input.storage_path,
      {
        field: 'storage_path',
        outsidePrefix:
          'storage_path must be within the chapter documents folder',
        missing:
          "We couldn't find the new version's file. Upload it again, then save it.",
      },
    );
    // A path another row files is that row's object: taking it here would
    // leave two rows on one object, and deleting either would empty both.
    if (
      await this.documentRepo.findByStoragePath(input.storage_path, chapterId)
    ) {
      throw new ConflictError('That upload has already been filed');
    }

    // After the checks above, so a refused claim never rewrites another
    // row's object (#6470).
    await stripUploadedPhotoMetadata(
      this.storageProvider,
      DOCUMENTS_BUCKET,
      input.storage_path,
    );
    const replaced = await this.documentRepo.replaceFile(
      id,
      chapterId,
      document.storage_path,
      {
        storage_path: input.storage_path,
        content_type: input.content_type,
        byte_size: input.byte_size ?? null,
      },
    );
    if (!replaced) {
      // Deleted meanwhile, or another new version landed first: the old
      // file is no longer this call's to remove.
      if (!(await this.documentRepo.findById(id, chapterId))) {
        throw documentNotFound();
      }
      throw new ConflictError(
        'Someone else uploaded a new version first. Reopen the file and try again.',
      );
    }
    await this.storageProvider
      .deleteFiles(DOCUMENTS_BUCKET, documentObjectPaths(document.storage_path))
      .catch((error: unknown) =>
        this.logger.warn(
          `Could not remove a replaced document's old file: ${toReportableError(error).message}`,
        ),
      );
    return replaced;
  }

  /**
   * A file the caller may give a new version: one they see, that is an
   * upload (not a meeting's minutes, and not a file from Google Drive, which
   * is changed in Drive and comes back with the next sync), and that they
   * can edit the folder of (#6449), or uploaded and still hold
   * `chapter_docs:upload`: storing a new file is an upload, so an uploader
   * who has since lost upload keeps their file but gives it no new one.
   */
  private async replaceableDocument(
    id: string,
    chapterId: string,
    userId: string,
  ): Promise<ChapterDocumentFile> {
    const document = await this.visibleDocument(id, chapterId, userId);
    // Asked before what the file is, as the routes' permission was.
    await this.assertOwnOrLevel(
      [document],
      chapterId,
      userId,
      'new-version',
      'upload a new version',
    );
    if (!isDocumentFile(document)) {
      throw new ConflictError(MINUTES_ARE_THE_MEETINGS);
    }
    if (documentActionBlock('new-version', document) !== null) {
      throw new ConflictError(
        'This file comes from Google Drive. Change it in Google Drive, and Documents follows.',
      );
    }
    return document;
  }

  /**
   * The chapter's documents the member sees. Rows that file a meeting's
   * minutes (#5949) come only when `minutes` is asked for, so a client from
   * before they existed (a shipped phone build) never gets a row with no
   * file. Each carries what its row shows, and reads its meeting's name as
   * the minutes hold it now.
   */
  async findByChapter(
    chapterId: string,
    userId: string,
    filter?: Pick<ChapterDocumentFilter, 'folder' | 'search'>,
    options: { minutes?: boolean } = {},
  ): Promise<ListedDocument[]> {
    const { documents, minutes } = await this.seen(
      chapterId,
      userId,
      await this.documentRepo.findByChapter(chapterId, {
        ...filter,
        filesOnly: !options.minutes,
      }),
    );
    return documents.map((doc) => listed(doc, minutes));
  }

  /**
   * The document with two signed links to its file, both good for an hour.
   *
   * - `downloadUrl` serves the file inline: a browser shows a PDF or image
   *   in place. The web viewer reads the file through it (PDF.js fetches it,
   *   an `<img>` draws it, and neither runs it as a page). On the phone only
   *   Ask's document chips still open it in the in-app browser (#5175).
   * - `forcedDownloadUrl` carries `Content-Disposition: attachment` under the
   *   stored filename, so following it saves the file. The web Download
   *   control uses it; before it, Download opened a PDF in a tab.
   *
   * The web viewer reads the inline link without loading the file as a page
   * (pdf.js parses it, an `<img>` draws it). The phone's Documents screen
   * downloads `forcedDownloadUrl` and hands the file to the share sheet
   * instead of opening either link (#4409). Backwork,
   * which has no viewer, signs only a forced download (#3867).
   */
  async findById(
    id: string,
    chapterId: string,
    userId: string,
  ): Promise<OpenedDocument> {
    const found = await this.documentRepo.findById(id, chapterId);
    if (!found) throw documentNotFound();
    const { documents, minutes } = await this.seen(chapterId, userId, [found]);
    const [document] = documents;
    if (!document) throw documentNotFound();
    // A meeting's minutes have no file to sign: the row opens the minutes.
    if (!isDocumentFile(document)) {
      return {
        ...listed(document, minutes),
        downloadUrl: null,
        forcedDownloadUrl: null,
      };
    }

    const { inline: downloadUrl, attachment: forcedDownloadUrl } =
      await this.storageProvider.getSignedInlineAndAttachmentUrls(
        DOCUMENTS_BUCKET,
        document.storage_path,
        storedFilename(document.storage_path),
      );

    return { ...document, minutes: null, downloadUrl, forcedDownloadUrl };
  }

  async delete(id: string, chapterId: string, userId: string): Promise<void> {
    const document = await this.visibleDocument(id, chapterId, userId);
    // Deleting is for someone who can edit the file's folder (#6449; until
    // then `chapter_docs:manage`, which is that wherever its holder sees).
    // Never the uploader's own: it wasn't before. Asked first, so someone who
    // may not delete isn't told where else to do it.
    await this.assertOwnOrLevel(
      [document],
      chapterId,
      userId,
      'delete',
      'delete it',
    );
    // Drive owns a folder copy: deleting it here would only bring it back on
    // the next sync (`spec/behavior/chapter-docs.md` § Google Drive folder).
    // A file added by its own link is the chapter's to drop: deleting it
    // unlinks it (its link row goes with it), and Drive is untouched.
    if (documentActionBlock('delete', document) === 'drive') {
      throw new ConflictError(
        "This file comes from the chapter's Google Drive folder. Remove it in Google Drive.",
      );
    }
    // Minutes are deleted as minutes (`meetings:delete`), and their row goes
    // with them; deleting the row alone would only bring it back.
    if (!isDocumentFile(document)) {
      throw new ConflictError(MINUTES_ARE_THE_MEETINGS);
    }

    // The row goes first, then its file (#3526). The other order, on a row
    // delete that fails after the file is gone, leaves the file listed with
    // every download pointing at nothing. This order leaves at worst an
    // unlisted object, which stays in the bucket until an orphan sweep for
    // documents exists (#1428).
    await this.documentRepo.delete(id, chapterId);
    try {
      await this.storageProvider.deleteFiles(
        DOCUMENTS_BUCKET,
        documentObjectPaths(document.storage_path),
      );
    } catch (error) {
      // Reported, not only logged: the row is gone, so nothing in the app
      // can retry, and an officer may have deleted it to take the file down.
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'document-file-delete',
        message: `Document delete ${id}: couldn't delete ${document.storage_path}`,
        error,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Folders
  // ---------------------------------------------------------------------------

  /** The chapter's folders the member sees, each with their level in it. */
  async listFolders(
    chapterId: string,
    userId: string,
  ): Promise<LeveledFolder[]> {
    return (await this.leveledFolders(chapterId, userId)).folders;
  }

  /**
   * What Resources opens with (#7680): the folders the member sees, each with
   * how many files it holds for them, and the rows the page names. A folder's
   * own files are `findByChapter`'s, read when it is opened.
   */
  async summary(
    chapterId: string,
    userId: string,
  ): Promise<
    { folders: CountedFolder[]; documents: ListedDocument[] } & DriveFollowing
  > {
    const [{ files, counts }, { folders, findOnly }, following] =
      await Promise.all([
        this.documentRepo.findSummary(chapterId, userId),
        this.leveledFolders(chapterId, userId),
        this.drive.forMember(chapterId, userId),
      ]);
    const { documents, minutes } = await this.seen(chapterId, userId, files);
    const byFolder = new Map(counts.map((count) => [count.folder, count]));
    const rows = new Map<string, ChapterDocument[]>();
    for (const doc of documents) {
      if (doc.folder === null) continue;
      const inFolder = rows.get(doc.folder);
      if (inFolder) inFolder.push(doc);
      else rows.set(doc.folder, [doc]);
    }
    return {
      folders: folders.map((folder) => {
        // A folder shown only to find a file in it keeps what else it holds
        // to itself, its number included.
        const hidden = findOnly.has(folder.name);
        const counted = hidden ? undefined : byFolder.get(folder.name);
        const own = (rows.get(folder.name) ?? []).filter(
          (doc) => hidden || !followsFolder(doc),
        );
        return {
          ...folder,
          files: (counted?.files ?? 0) + own.length,
          changed_at: latest([
            ...(counted ? [counted.changed_at] : []),
            ...own.map((doc) => doc.drive_modified_at ?? doc.created_at),
          ]),
        };
      }),
      documents: documents.map((doc) => listed(doc, minutes)),
      ...following,
    };
  }

  /** `listFolders`, with the ones shown only to find a file in them. */
  private async leveledFolders(
    chapterId: string,
    userId: string,
  ): Promise<{ folders: LeveledFolder[]; findOnly: ReadonlySet<string> }> {
    const [{ folders: seen, findOnly }, held] = await Promise.all([
      this.foldersSeen(chapterId, userId),
      this.held(chapterId, userId),
    ]);
    // A holder is read only when some list could raise them past Can view:
    // not for `chapter_docs:manage`, and not while no folder gives a level,
    // which is every chapter until an officer sets one.
    const holder =
      !held.manage &&
      seen.some(
        (folder) => folder.can_edit.length > 0 || folder.can_manage.length > 0,
      )
        ? (await this.viewerFor(chapterId, userId, false)).holder
        : null;
    const folders = seen.map((folder): LeveledFolder => {
      // Shown only through a file's added readers (#7890): there to find
      // that file, so Can view and nothing added to it.
      if (findOnly.has(folder.name)) {
        return { ...folder, my_level: 'view', my_can_add: false };
      }
      const level = held.manage
        ? 'manage'
        : holder
          ? levelOfSeer(folder, holder, held)
          : 'view';
      return { ...folder, my_level: level, my_can_add: mayAddAt(level, held) };
    });
    return { folders, findOnly };
  }

  /**
   * The names among `hidden` (folders whose list leaves the member out) that
   * hold a file the member opens through its added readers (#7890) or as one
   * uploaded to an event they can see (#7974).
   */
  private async widenedFolders(
    chapterId: string,
    viewer: DocumentViewer,
    hidden: readonly ChapterDocumentFolder[],
  ): Promise<Set<string>> {
    if (hidden.length === 0) return new Set();
    const names = new Set(hidden.map((folder) => folder.name));
    // Only a file whose added readers name the member opens its folder this
    // way, though: an uploader's own pass doesn't.
    const inHidden = (
      await this.documentRepo.findOpenPastFolder(chapterId)
    ).filter(
      (doc) =>
        doc.folder !== null &&
        names.has(doc.folder) &&
        (doc.event_id !== null ||
          addedReadersAdmit(doc.also_seen_by, viewer.holder)),
    );
    if (inHidden.length === 0) return new Set();
    return new Set(
      (await this.visibleTo(chapterId, viewer.userId, inHidden)).flatMap(
        (doc) => (doc.folder !== null ? [doc.folder] : []),
      ),
    );
  }

  private async foldersSeen(
    chapterId: string,
    userId: string,
  ): Promise<{
    folders: ChapterDocumentFolder[];
    /** Shown only through a file's added readers (#7890), by name. */
    findOnly: ReadonlySet<string>;
  }> {
    const all = await this.folderRepo.findByChapter(chapterId);
    const inPlay = listsInPlay(all.map((folder) => folder.who_can_see));
    const viewer = inPlay.any
      ? await this.viewerFor(chapterId, userId, inPlay.groups)
      : null;
    let folders = viewer
      ? all.filter((folder) => canSeeFolder(folder, viewer))
      : all;
    let findOnly: ReadonlySet<string> = new Set();
    // A folder whose list leaves the member out still shows when it holds a
    // file they open through its added readers (#7890), so the file can be
    // found; `listFolders` gives them Can view there and nothing to add.
    if (viewer && folders.length < all.length) {
      const widened = await this.widenedFolders(
        chapterId,
        viewer,
        all.filter((folder) => !canSeeFolder(folder, viewer)),
      );
      if (widened.size > 0) {
        folders = all.filter(
          (folder) => canSeeFolder(folder, viewer) || widened.has(folder.name),
        );
        findOnly = widened;
      }
    }
    // A repeating meeting's own folder shows only to a member who sees
    // something in it (`seesFolder`), in one read for all of them.
    const series = folders.filter(isMinutesSeriesFolder);
    if (series.length === 0) return { folders, findOnly };
    const shown = new Set(
      (
        await this.visibleTo(
          chapterId,
          userId,
          await this.documentRepo.findInFolders(
            chapterId,
            series.map((folder) => folder.name),
          ),
        )
      ).map((doc) => doc.folder),
    );
    return {
      folders: folders.filter(
        (folder) => !isMinutesSeriesFolder(folder) || shown.has(folder.name),
      ),
      findOnly,
    };
  }

  /**
   * Makes a folder. At the top level it is `chapter_docs:manage`'s, with the
   * list the caller sends. Inside another (`insideFolderId`, #6449) it is for
   * anyone who may add a file there, is named under it the way the apps draw
   * the tree ("Rush / Flyers"), and starts with that folder's three lists, so
   * it is never wider than the folder it sits in and follows it when its
   * lists are next saved for the folders inside. Not inside a folder from
   * Google Drive, whose folders are Drive's to make.
   */
  async createFolder(
    chapterId: string,
    name: string,
    sortOrder: number | undefined,
    userId: string,
    whoCanSee?: string[] | null,
    insideFolderId?: string,
  ): Promise<LeveledFolder> {
    const ownName = normalizeFolderName(name);
    if (ownName === null) {
      throw new InvalidInputError('Folder name must not be empty');
    }
    const held = await this.held(chapterId, userId);
    // The chapter's folder order is `chapter_docs:manage`'s to set.
    const order = held.manage ? sortOrder : undefined;

    let folderName = ownName;
    let make: () => Promise<ChapterDocumentFolder>;
    if (insideFolderId !== undefined) {
      const parent = await this.visibleFolder(
        insideFolderId,
        chapterId,
        userId,
      );
      if (
        !mayAddAt(await this.levelIn(parent, chapterId, userId, held), held)
      ) {
        throw new NotAllowedError("You can't add a folder to that folder");
      }
      if (parent.drive_folder_id !== null) {
        throw new ConflictError(
          'This folder comes from Google Drive. Add folders to it in Drive, and Documents follows.',
        );
      }
      if (whoCanSee !== undefined) {
        throw new InvalidInputError(
          'A folder made inside another starts with its list. Change it once the folder is made.',
        );
      }
      const tooLong = (parentName: string) =>
        new InvalidInputError(
          `That name is too long inside "${parentName}". Use a shorter one.`,
        );
      folderName = `${parent.name}${DOCUMENT_FOLDER_PATH_SEPARATOR}${ownName}`;
      // Characters, as the DTOs' `@MaxLength` and the database's
      // `char_length` count them, not UTF-16 units: an emoji is one.
      if ([...folderName].length > DOCUMENT_FOLDER_NAME_MAX) {
        throw tooLong(parent.name);
      }
      // The parent's lists and name are read again where the folder is
      // written (`create_document_folder_inside`), so one narrowed since the
      // read above can't leave the new folder wider than it.
      make = async () => {
        const made = await this.folderRepo.createInside(
          parent.id,
          chapterId,
          ownName,
          order ?? null,
          DOCUMENT_FOLDER_NAME_MAX,
        );
        if (made.status === 'missing') {
          throw folderNotFound();
        }
        if (made.status === 'too_long') throw tooLong(made.parent_name);
        return made.folder;
      };
    } else {
      if (!held.manage) {
        throw new NotAllowedError(
          'Only someone who manages documents can make a folder at the top level',
        );
      }
      // Left out, a folder starts closed (#7889): Actives and the caller's
      // tier and above. `null` sent on purpose opens it to everyone.
      const list =
        whoCanSee === undefined
          ? await this.defaultListFor(chapterId, userId)
          : ((await this.checkedList(chapterId, userId, whoCanSee)) ?? null);
      make = async () =>
        this.folderRepo.create({
          chapter_id: chapterId,
          name: folderName,
          sort_order: order ?? (await this.nextSortOrder(chapterId)),
          who_can_see: list,
        });
    }

    const existing = await this.folderRepo.findByName(chapterId, folderName);
    if (existing) {
      throw new ConflictError(`A folder named "${folderName}" already exists`);
    }

    try {
      return await this.leveled(await make(), chapterId, userId, held, true);
    } catch (error) {
      // The check above is advisory — the unique index is the real arbiter, and
      // a concurrent create slips between the two. Report the race as the
      // conflict it is rather than a 500.
      if (isUniqueViolation(error)) {
        throw new ConflictError(
          `A folder named "${folderName}" already exists`,
        );
      }
      throw error;
    }
  }

  /**
   * Renames or reorders a folder, or sets who sees it (the legacy screens'
   * save; the three lists together are `setFolderAccess`). For someone who
   * can manage the folder, except its place in the chapter's order, which is
   * `chapter_docs:manage`'s. A list of who sees it that drops an entry takes
   * that entry's level with it, so the save goes the way `setFolderAccess`
   * does: nobody takes a level from a tier or role that outranks them, and
   * it lands only on the lists read here (409 otherwise).
   */
  async updateFolder(
    id: string,
    chapterId: string,
    userId: string,
    changes: {
      name?: string;
      sort_order?: number;
      who_can_see?: string[] | null;
    },
  ): Promise<LeveledFolder> {
    const { folder, held } = await this.folderAtLevel(
      id,
      chapterId,
      userId,
      'manage',
    );
    if (changes.sort_order !== undefined && !held.manage) {
      throw new NotAllowedError(
        'Only someone who manages documents can reorder folders',
      );
    }

    const rename =
      changes.name !== undefined
        ? normalizeFolderName(changes.name)
        : undefined;
    if (rename === null) {
      throw new InvalidInputError('Folder name must not be empty');
    }

    const isRename = rename !== undefined && rename !== folder.name;
    // A synced folder's name follows Drive's (#5220): the next sync would put
    // it back, so the rename belongs in Drive.
    if (isRename && folder.drive_folder_id !== null) {
      throw new ConflictError(SYNCED_FOLDER_IS_DRIVES);
    }

    if (isRename) {
      const conflict = await this.folderRepo.findByName(chapterId, rename);
      if (conflict) {
        throw new ConflictError(`A folder named "${rename}" already exists`);
      }
    }

    const whoCanSee = await this.checkedList(
      chapterId,
      userId,
      changes.who_can_see,
    );
    let lists: ChapterDocumentFolderAccess | undefined;
    if (whoCanSee !== undefined) {
      const stays = (list: readonly string[]) =>
        whoCanSee === null
          ? [...list]
          : list.filter((entry) => whoCanSee.includes(entry));
      lists = {
        who_can_see: whoCanSee,
        can_edit: stays(folder.can_edit),
        can_manage: stays(folder.can_manage),
      };
      if (folder.can_edit.length + folder.can_manage.length > 0) {
        this.assertLowersNoOneAbove(
          await this.rbac.getRankContext(chapterId, userId),
          folder,
          lists,
        );
      }
    }

    // The lists first: theirs is the write that refuses when the folder
    // moved since the read above (409), and it must refuse before anything
    // else lands, so a 409 never leaves the folder renamed. Saving the same
    // lists again is a no-op, so a retry of a PATCH whose rename then lost a
    // race re-applies only the rename.
    let current = folder;
    if (lists) {
      current = this.savedFolder(
        await this.folderRepo.setAccess(id, chapterId, folder, lists, []),
      ).folder;
    }

    // A rename re-files the documents and renames the row in one transaction
    // (`rename_document_folder`): done as two writes, a failure or a lost
    // race between them left the files under a name no folder claims, which
    // for a restricted folder opens them to the chapter.
    if (isRename) {
      try {
        const renamed = await this.folderRepo.rename(id, chapterId, rename);
        if (!renamed) throw folderNotFound();
        current = renamed;
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictError(`A folder named "${rename}" already exists`);
        }
        throw error;
      }
    }

    // A PATCH that changes nothing is a no-op, not an error. Every field of
    // UpdateDocumentFolderDto is optional, so `{}` is a valid body — and an
    // empty PostgREST update matches no row, failing `.single()` with PGRST116
    // and surfacing as a 500.
    if (changes.sort_order !== undefined) {
      current = await this.folderRepo.update(id, chapterId, {
        sort_order: changes.sort_order,
      });
    }
    // A list they just saved may be one they are no longer on.
    return this.leveled(current, chapterId, userId, held, lists === undefined);
  }

  /** A list save's row, or the 404 or 409 it answered instead. */
  private savedFolder(
    saved: ChapterDocumentFolderAccessResult,
  ): Extract<ChapterDocumentFolderAccessResult, { status: 'saved' }> {
    if (saved.status === 'missing') {
      throw folderNotFound();
    }
    if (saved.status === 'stale') {
      throw new ConflictError(
        "This folder's list changed while you were editing it. Reload and try again.",
      );
    }
    return saved;
  }

  async deleteFolder(
    id: string,
    chapterId: string,
    userId: string,
  ): Promise<void> {
    const { folder } = await this.folderAtLevel(
      id,
      chapterId,
      userId,
      'manage',
    );
    // The next sync would only make it again (#5220).
    if (folder.drive_folder_id !== null) {
      throw new ConflictError(SYNCED_FOLDER_IS_DRIVES);
    }

    // Spec: deleting a folder moves its documents to the root level — no
    // cascading delete of files — and a restricted folder's list goes with
    // them (#3642), all in one transaction (`delete_document_folder`), so no
    // failure part-way strands them under a deleted name or opens them.
    if (!(await this.folderRepo.deleteMovingDocuments(id, chapterId))) {
      throw folderNotFound();
    }
  }

  // ---------------------------------------------------------------------------
  // Pins (chapter-wide) and stars (each member's own), #3934
  // ---------------------------------------------------------------------------

  /**
   * Pins or unpins a folder for the whole chapter, for someone who can manage
   * it (#6449; until then `chapter_docs:manage`, which is that wherever its
   * holder sees). Pinning a pinned folder keeps its first pin time, so a
   * repeated tap is a no-op. A folder deleted between the read and the write
   * is a 404, as one never there is.
   */
  async setFolderPinned(
    id: string,
    chapterId: string,
    userId: string,
    pinned: boolean,
  ): Promise<LeveledFolder> {
    const { folder, held } = await this.folderAtLevel(
      id,
      chapterId,
      userId,
      'manage',
    );
    let current = folder;
    if ((folder.pinned_at !== null) !== pinned) {
      const updated = await this.folderRepo.setPinnedAt(
        id,
        chapterId,
        pinned ? new Date().toISOString() : null,
      );
      if (!updated) {
        throw folderNotFound();
      }
      current = updated;
    }
    return this.leveled(current, chapterId, userId, held, true);
  }

  /**
   * Pins or unpins a document for the whole chapter, for someone who can
   * manage its folder. Not its uploader's own: a pin leads everyone's page.
   */
  async setDocumentPinned(
    id: string,
    chapterId: string,
    userId: string,
    pinned: boolean,
  ): Promise<ChapterDocument> {
    const document = await this.visibleDocument(id, chapterId, userId);
    await this.assertOwnOrLevel(
      [document],
      chapterId,
      userId,
      'pin',
      pinned ? 'pin it' : 'unpin it',
    );
    if ((document.pinned_at !== null) === pinned) return document;
    const updated = await this.documentRepo.setPinnedAt(
      id,
      chapterId,
      pinned ? new Date().toISOString() : null,
    );
    if (!updated) {
      throw documentNotFound();
    }
    return updated;
  }

  /** The caller's own stars in their active chapter. */
  async listStars(
    userId: string,
    chapterId: string,
  ): Promise<ChapterDocumentStars> {
    const stars = await this.starRepo.findByUser(userId, chapterId);
    const result: ChapterDocumentStars = { folder_ids: [], document_ids: [] };
    for (const star of stars) {
      if (star.folder_id) result.folder_ids.push(star.folder_id);
      if (star.document_id) result.document_ids.push(star.document_id);
    }
    if (result.folder_ids.length === 0 && result.document_ids.length === 0) {
      return result;
    }
    // A star on something the member can no longer see (its folder or its
    // own list changed since) is left out, as every read leaves it out.
    const [folders, documents] = await Promise.all([
      this.listFolders(chapterId, userId),
      result.document_ids.length > 0
        ? this.documentRepo
            .findByIds(result.document_ids, chapterId)
            .then((docs) => this.visibleTo(chapterId, userId, docs))
        : Promise.resolve([]),
    ]);
    const seenFolders = new Set(folders.map((folder) => folder.id));
    const seenDocuments = new Set(documents.map((doc) => doc.id));
    return {
      folder_ids: result.folder_ids.filter((id) => seenFolders.has(id)),
      document_ids: result.document_ids.filter((id) => seenDocuments.has(id)),
    };
  }

  /**
   * Stars or unstars a folder for the caller alone. Starring reads the folder
   * through the chapter-scoped lookup first, which is what keeps a star from
   * naming another chapter's folder. Unstarring needs no read: it deletes
   * only the caller's own row in this chapter, and a missing one is a no-op.
   */
  async setFolderStarred(
    userId: string,
    chapterId: string,
    folderId: string,
    starred: boolean,
  ): Promise<void> {
    if (!starred) {
      await this.starRepo.remove(userId, chapterId, { folder_id: folderId });
      return;
    }
    await this.visibleFolder(folderId, chapterId, userId);
    await this.addStar(userId, chapterId, { folder_id: folderId }, 'Folder');
  }

  /** Stars or unstars a document for the caller alone, as folders star. */
  async setDocumentStarred(
    userId: string,
    chapterId: string,
    documentId: string,
    starred: boolean,
  ): Promise<void> {
    if (!starred) {
      await this.starRepo.remove(userId, chapterId, {
        document_id: documentId,
      });
      return;
    }
    await this.visibleDocument(documentId, chapterId, userId);
    await this.addStar(
      userId,
      chapterId,
      { document_id: documentId },
      'Document',
    );
  }

  /**
   * The insert behind both stars. The target was read in this chapter just
   * before, but an officer can delete it in between; the star's foreign key
   * then refuses the row, which is the same answer as a target never there.
   */
  private async addStar(
    userId: string,
    chapterId: string,
    target: ChapterDocumentStarTarget,
    noun: 'Folder' | 'Document',
  ): Promise<void> {
    try {
      await this.starRepo.add(userId, chapterId, target);
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw noun === 'Document' ? documentNotFound() : folderNotFound();
      }
      throw error;
    }
  }

  /**
   * What filing a new document checks (an upload, or a Drive file added by
   * link, #5434): that the member sees `folder` (filing into a folder they
   * can't see would hand them a way to add to it unseen; a folder that
   * doesn't exist yet is made open by `ensureFolder`), and their list,
   * as stored.
   */
  async checkedFiling(
    chapterId: string,
    userId: string,
    folder: string | null,
    whoCanSee: string[] | null | undefined,
  ): Promise<string[] | null> {
    if (folder !== null) {
      const existing = await this.folderRepo.findByName(chapterId, folder);
      if (existing && !(await this.seesFolder(existing, chapterId, userId))) {
        throw new NotAllowedError("You can't file into that folder");
      }
    }
    return (await this.checkedList(chapterId, userId, whoCanSee)) ?? null;
  }

  /**
   * The chapter's folder named `name`, made if it is missing. One named
   * under a folder the chapter has ("Rush / Bids" where there is a "Rush",
   * the rule the apps draw the tree by) starts with that folder's three
   * lists (#6449), as a folder made inside it does, so it is never wider
   * than the folder it is drawn in and follows it when its lists are next
   * saved for the folders inside. Any other starts closed to Actives and
   * `actorId`'s tier and above (#7889), as a new top-level folder does.
   */
  async ensureFolder(
    name: string,
    chapterId: string,
    actorId: string,
    /** The list a new top-level folder starts with, in place of the default. */
    startsWith?: string[],
  ): Promise<ChapterDocumentFolder> {
    const existing = await this.folderRepo.findByName(chapterId, name);
    if (existing) return existing;

    const all = await this.folderRepo.findByChapter(chapterId);
    const above = all
      .filter((folder) =>
        name.startsWith(`${folder.name}${DOCUMENT_FOLDER_PATH_SEPARATOR}`),
      )
      .sort((a, b) => b.name.length - a.name.length)[0];
    try {
      return await this.folderRepo.create({
        chapter_id: chapterId,
        name,
        sort_order:
          all.length === 0
            ? 0
            : Math.max(...all.map((folder) => folder.sort_order)) + 1,
        ...(above
          ? {
              who_can_see: above.who_can_see,
              can_edit: above.can_edit,
              can_manage: above.can_manage,
            }
          : {
              who_can_see:
                startsWith ?? (await this.defaultListFor(chapterId, actorId)),
            }),
      });
    } catch (error) {
      // Two uploads naming the same new folder at once both read "absent" and
      // both insert; one loses the unique index. The loser's folder now exists,
      // which is all this method promised — failing the *upload* over it would
      // be gratuitous.
      if (isUniqueViolation(error)) {
        const raced = await this.folderRepo.findByName(chapterId, name);
        if (raced) return raced;
      }
      throw error;
    }
  }

  /**
   * The folder files uploaded to an event are filed in (#7974), made on first
   * use and open to the top tier alone: a member the list leaves out finds
   * the folder once it holds a file of an event they can see
   * (`widenedFolders`), so it never shows anyone an empty one. A folder of
   * that name the chapter already has is used as it is, since its list is no
   * part of who opens an event's file.
   */
  private async ensureEventFilesFolder(
    chapterId: string,
    actorId: string,
  ): Promise<ChapterDocumentFolder> {
    const { tiers } = await this.rbac.getRankContext(chapterId, actorId);
    return this.ensureFolder(
      EVENT_FILES_FOLDER,
      chapterId,
      actorId,
      defaultFolderList(null, { rank: 0, wildcard: true }, tiers) ?? undefined,
    );
  }

  /**
   * The list a folder `actorId` makes starts with when nobody picked one
   * (#7889; Paul, 2026-12-14: Documents are gated to Actives by default and
   * access is expanded from there), `defaultFolderList`'s rule. Drive
   * connect and folder imports use it too.
   */
  async defaultListFor(
    chapterId: string,
    actorId: string,
  ): Promise<string[] | null> {
    const context = await this.rbac.getRankContext(chapterId, actorId);
    const actives = context.roles.find(
      (role) => role.system_key === ACTIVE_ROLE_SYSTEM_KEY,
    );
    return defaultFolderList(actives?.id ?? null, context.reach, context.tiers);
  }

  private async nextSortOrder(chapterId: string): Promise<number> {
    const folders = await this.folderRepo.findByChapter(chapterId);
    if (folders.length === 0) return 0;
    return Math.max(...folders.map((f) => f.sort_order)) + 1;
  }
}

/**
 * A seen row as the list returns it: a minutes row with what it shows, under
 * its meeting's name as the minutes hold it now.
 */
function listed(
  document: ChapterDocument,
  minutes: ReadonlyMap<string, PostedMinutesFacts>,
): ListedDocument {
  const facts =
    document.meeting_id !== null
      ? (minutes.get(document.meeting_id) ?? null)
      : null;
  return facts
    ? { ...document, title: facts.event_name, minutes: facts }
    : { ...document, minutes: null };
}

/** The latest of `times`, or null for none. */
function latest(times: readonly string[]): string | null {
  return times.reduce<string | null>(
    (last, time) =>
      last === null || Date.parse(time) > Date.parse(last) ? time : last,
    null,
  );
}

/**
 * Trims a folder name and collapses "no folder" to `null`.
 *
 * Without the trim, `"Governance"` and `" Governance"` are different folders
 * that render identically, and the unique constraint cannot tell them apart.
 */
export function normalizeFolderName(
  folder: string | null | undefined,
): string | null {
  if (folder === null || folder === undefined) return null;
  const trimmed = folder.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * A stored path a confirm may file: one `requestUploadUrl` minted in the
 * chapter's documents folder. A prefix check alone lets relative segments
 * through, and this value is persisted and later signed for download (see
 * the equivalent guard in `BackworkService.confirmUpload`).
 *
 * The rest must be the `{documentId}/{filename}` that `requestUploadUrl`
 * mints. The traversal guard lets `?`, `#`, `%` and a trailing space
 * through, and a suffixed or percent-encoded spelling of a filed path names
 * the same object while comparing unequal to it, so it would get past the
 * filed-row read and the unique index and file that object a second time.
 */
function assertMintedDocumentPath(chapterId: string, storagePath: string) {
  const prefix = `chapters/${chapterId}/documents/`;
  if (!storagePath.startsWith(prefix)) {
    throw new InvalidInputError(
      'storage_path must be within the chapter documents folder',
    );
  }
  assertSafeStoragePath(
    storagePath,
    'storage_path must not contain relative path segments',
  );
  const segments = storagePath.slice(prefix.length).split('/');
  if (segments.length !== 2 || !segments.every(isObjectKeySegment)) {
    throw new InvalidInputError(
      'storage_path must be a path the upload URL route minted',
    );
  }
}

/**
 * The upload URL route checks the declared type before minting, but that
 * check is not carried into the confirm: the two are separate requests with
 * no shared state. Without it here, a caller could file a real upload under
 * an arbitrary `content_type`, which the viewer and the AI corpus read.
 */
function assertDocumentContentType(contentType: string | null | undefined) {
  if (contentType != null && !isAllowedUploadMime('document', contentType)) {
    throw new InvalidInputError(`Content type "${contentType}" is not allowed`);
  }
}
