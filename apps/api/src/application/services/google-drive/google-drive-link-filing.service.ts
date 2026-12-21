import { Inject, Injectable } from '@nestjs/common';
import {
  DOCUMENT_FOLDER_PATH_SEPARATOR,
  parseDriveFileLink,
} from '@repo/validation';
import {
  GOOGLE_DRIVE_API,
  type IGoogleDriveApi,
} from '#domain/adapters/google-drive.interface';
import {
  CHAPTER_DOCUMENT_REPOSITORY,
  type IChapterDocumentRepository,
} from '#domain/repositories/chapter-document.repository.interface';
import type { ChapterDocument } from '#domain/entities/chapter-document.entity';
import type { ChannelAccessHolder } from '#domain/utils/channel-access';
import { documentListAdmits } from '#domain/utils/document-access';
import { wordStems } from '#domain/utils/word-stems';
import {
  ChannelAccessService,
  canReadAs,
  type ChannelAccessFields,
} from '../channel-access.service';
import {
  ChapterDocumentService,
  type LeveledFolder,
} from '../chapter-document.service';
import { RbacService } from '../rbac.service';

/** Where a link was found, and what it reads as. */
export interface DriveLinkOrigin {
  link: string;
  /** The channel it was posted in. */
  channel_id?: string | null;
  /** The document it was written in. */
  document_id?: string | null;
  /** Its page's title, for finding files like it. */
  title?: string | null;
}

/**
 * Who a file filed at a place would show to, against who reads the channel
 * its link was posted in, or the document it was written in: someone more
 * (`wider`), the same people, or only some of them (`narrower`).
 */
export const DRIVE_LINK_REACHES = ['wider', 'same', 'narrower'] as const;
export type DriveLinkReach = (typeof DRIVE_LINK_REACHES)[number];

/** One place the caller may file it: a folder, or the top of Documents (null). */
interface DriveLinkPlace {
  folder_id: string | null;
  /** Null when there is no channel or document to compare with. */
  reach: DriveLinkReach | null;
}

export interface DriveLinkFiling {
  /** The document it already is, when the caller sees that one. */
  document: { id: string; title: string } | null;
  /** Everywhere the caller may add it. Empty: they can't. */
  places: DriveLinkPlace[];
  /** The folder to start on, or null when nothing fits. */
  suggested_folder_id: string | null;
  channel: {
    id: string;
    name: string;
    /**
     * The list that shows a file to the channel's readers and nobody else,
     * or null when no list a file can hold does.
     */
    who_can_see: string[] | null;
  } | null;
}

type Channel = Pick<ChannelAccessFields, 'type' | 'member_ids'> & {
  who_can_see?: string[] | null;
  who_can_post?: string[] | null;
};

const NOWHERE: DriveLinkFiling = {
  document: null,
  places: [],
  suggested_folder_id: null,
  channel: null,
};

/** Files read to find one like it, newest first. */
const SIMILAR_FILES_MAX = 200;

/** Words (`wordStems`) that say what a file is, not what it is about. */
const PLAIN_WORDS = new Set([
  'about',
  'copy',
  'docs',
  'document',
  'draft',
  'file',
  'final',
  'form',
  'from',
  'google',
  'sheet',
  'slide',
  'template',
  'that',
  'this',
  'untitled',
  'version',
  'with',
  'your',
]);

interface ChapterReader {
  user_id: string;
  channel_access: ChannelAccessHolder;
}

/** Whether someone reads where the link was found. */
type ReadsLink = (person: ChapterReader) => boolean;

/**
 * Where a Google Drive link in a Frapp Intelligence answer could be filed
 * (#8555, `spec/behavior/chapter-docs.md` § Google Drive file by link): what
 * Add to Documents opens on. Reads only; adding asks everything again
 * (`GoogleDriveLinkService.add`).
 */
@Injectable()
export class GoogleDriveLinkFilingService {
  constructor(
    @Inject(GOOGLE_DRIVE_API) private readonly drive: IGoogleDriveApi,
    @Inject(CHAPTER_DOCUMENT_REPOSITORY)
    private readonly documentRepo: IChapterDocumentRepository,
    private readonly documents: ChapterDocumentService,
    private readonly channelAccess: ChannelAccessService,
    private readonly rbac: RbacService,
  ) {}

  async filingOf(
    chapterId: string,
    userId: string,
    origin: DriveLinkOrigin,
  ): Promise<DriveLinkFiling> {
    const parsed = parseDriveFileLink(origin.link);
    if (parsed?.kind !== 'file') return NOWHERE;
    const filed = await this.documentRepo.findByDriveFileId(
      chapterId,
      parsed.fileId,
    );
    // One filed where the caller can't see it isn't said: adding it answers
    // that it is already there, as pasting the link in Documents does.
    if (filed) {
      const [seen] = await this.documents.visibleTo(chapterId, userId, [filed]);
      if (seen) {
        return { ...NOWHERE, document: { id: seen.id, title: seen.title } };
      }
    }
    if (!this.drive.isConfigured() || !this.drive.serviceAccountEmail()) {
      return NOWHERE;
    }
    const { folders, top } = await this.documents.placesToAdd(
      chapterId,
      userId,
    );
    if (folders.length === 0 && !top) return NOWHERE;

    // Only one the caller reads: its name is never said otherwise.
    const channel = origin.channel_id
      ? await this.channelAccess.readable(origin.channel_id, chapterId, userId)
      : null;
    const document = channel
      ? null
      : await this.documentOf(chapterId, userId, origin.document_id);
    const people: ChapterReader[] =
      channel || document
        ? await this.rbac.getChapterMemberAccess(chapterId, true)
        : [];
    const readsLink = channel
      ? readsChannel(channel)
      : document && (await this.readsDocument(chapterId, document, people));
    const reachOf = (list: readonly string[] | null): DriveLinkReach | null =>
      readsLink && reachAgainst(list, readsLink, people);
    const reaches = new Map(
      folders.map((folder) => [folder.id, reachOf(folder.who_can_see)]),
    );
    return {
      document: null,
      places: [
        ...(top ? [{ folder_id: null, reach: reachOf(null) }] : []),
        ...folders.map((folder) => ({
          folder_id: folder.id,
          reach: reaches.get(folder.id) ?? null,
        })),
      ],
      suggested_folder_id:
        (
          await this.suggested(
            chapterId,
            userId,
            // Never one that shows it to more people than had the link, so
            // none when there is nothing to compare with.
            folders.filter((folder) =>
              ['same', 'narrower'].includes(reaches.get(folder.id) ?? ''),
            ),
            origin,
            channel?.name ?? null,
            document,
          )
        )?.id ?? null,
      channel: channel && {
        id: channel.id,
        name: channel.name,
        who_can_see: await this.listFor(chapterId, userId, channel, people),
      },
    };
  }

  /**
   * The file a link was written in, when the caller sees it. Not one that
   * files minutes: who reads those is the meeting's to say.
   */
  private async documentOf(
    chapterId: string,
    userId: string,
    id: string | null | undefined,
  ): Promise<ChapterDocument | null> {
    const document = id
      ? await this.documentRepo.findById(id, chapterId)
      : null;
    if (!document || document.meeting_id) return null;
    const [seen] = await this.documents.visibleTo(chapterId, userId, [
      document,
    ]);
    return seen ?? null;
  }

  private async readsDocument(
    chapterId: string,
    document: ChapterDocument,
    people: readonly ChapterReader[],
  ): Promise<ReadsLink> {
    const readers = await this.documents.viewersOf(chapterId, document, people);
    return (person) => readers.has(person.user_id);
  }

  /**
   * A list for this one file that nobody outside the channel passes, or null
   * when there is none: the channel is open to everyone, is a list of people
   * rather than of roles, or the tiers the caller's lists always keep
   * (`checkedList`) hold someone who isn't in it.
   */
  private async listFor(
    chapterId: string,
    userId: string,
    channel: Channel,
    people: readonly ChapterReader[],
  ): Promise<string[] | null> {
    const own = channel.who_can_see;
    if (!own?.length || channel.type === 'PRIVATE') return null;
    if (own.some((entry) => entry.startsWith('user:'))) return null;
    const list = await this.documents.listAsKept(chapterId, userId, own);
    return list && reachAgainst(list, readsChannel(channel), people) === 'same'
      ? own
      : null;
  }

  /**
   * The folder to start on, of those no wider than where the link was: the
   * one named after its channel, or the one its document is in; else the one that holds files like it;
   * else the last one the caller added a file to.
   */
  private async suggested(
    chapterId: string,
    userId: string,
    folders: readonly LeveledFolder[],
    origin: DriveLinkOrigin,
    channel: string | null,
    document: ChapterDocument | null,
  ): Promise<LeveledFolder | null> {
    if (folders.length === 0) return null;
    const byName = new Map(folders.map((folder) => [folder.name, folder]));
    if (channel) {
      const wanted = plain(channel);
      const named = folders
        .filter((folder) => plain(leafOf(folder.name)) === wanted)
        .sort((a, b) => a.name.length - b.name.length)[0];
      if (wanted && named) return named;
    }
    const beside = byName.get(document?.folder ?? '');
    if (beside) return beside;
    const words = titleWords(origin.title ?? '');
    if (words.length > 0) {
      const like = await this.documents.visibleTo(
        chapterId,
        userId,
        await this.documentRepo.findByTitleWords(
          chapterId,
          words,
          SIMILAR_FILES_MAX,
        ),
      );
      const best = folderOfSimilar(words, like, byName);
      if (best) return best;
    }
    const last = await this.documentRepo.findLastFolderOf(chapterId, userId);
    return last === null ? null : (byName.get(last) ?? null);
  }
}

function readsChannel(channel: Channel): ReadsLink {
  const lists = {
    type: channel.type,
    member_ids: channel.member_ids,
    who_can_see: channel.who_can_see ?? null,
    who_can_post: channel.who_can_post ?? null,
  };
  return (person) => canReadAs(lists, person);
}

/** Who a file with `list` shows to, against who had the link. */
function reachAgainst(
  list: readonly string[] | null,
  readsLink: ReadsLink,
  people: readonly ChapterReader[],
): DriveLinkReach {
  let more = false;
  let fewer = false;
  for (const person of people) {
    const { channel_access: holder } = person;
    // The President passes every list, and a member without `members:view`
    // opens neither, so neither says anything about a folder.
    if (holder.wildcard || !holder.holdsMembersView) continue;
    const sees = documentListAdmits(list, holder);
    const reads = readsLink(person);
    if (sees && !reads) more = true;
    if (!sees && reads) fewer = true;
  }
  return more ? 'wider' : fewer ? 'narrower' : 'same';
}

/** A folder's own part of its name ("Flyers" in "Rush / Flyers"). */
function leafOf(name: string): string {
  return name.split(DOCUMENT_FOLDER_PATH_SEPARATOR).at(-1) ?? name;
}

/** "exec-board" and "Exec Board" alike. */
function plain(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** What a title is about: its longer words, without its file type or a year. */
export function titleWords(title: string): string[] {
  return wordStems(title.replace(/\.[a-z0-9]{2,5}$/i, ''))
    .filter(
      (word) =>
        word.length >= 4 && !/^\d+$/.test(word) && !PLAIN_WORDS.has(word),
    )
    .slice(0, 6);
}

/**
 * The folder holding the files most like it: a file counts when its title
 * shares two of the words, or the only one there is.
 */
function folderOfSimilar(
  words: readonly string[],
  files: readonly { title: string; folder: string | null }[],
  byName: ReadonlyMap<string, LeveledFolder>,
): LeveledFolder | null {
  const least = Math.min(2, words.length);
  const counts = new Map<LeveledFolder, number>();
  for (const { title, folder } of files) {
    const place = folder === null ? undefined : byName.get(folder);
    if (!place) continue;
    const has = new Set(titleWords(title));
    if (words.filter((word) => has.has(word)).length < least) continue;
    counts.set(place, (counts.get(place) ?? 0) + 1);
  }
  return (
    [...counts].sort(
      ([a, x], [b, y]) => y - x || a.name.localeCompare(b.name),
    )[0]?.[0] ?? null
  );
}
