import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type {
  FrappSupabaseClient,
  TablesInsert,
  TablesUpdate,
} from '../database.types';
import type {
  IChapterDocumentRepository,
  ChapterDocumentAccessFacts,
  ChapterDocumentFilter,
} from '#domain/repositories/chapter-document.repository.interface';
import { followsFolder } from '#domain/utils/document-access';
import type {
  ChapterDocument,
  DocumentFolderCount,
  DocumentsSummary,
  MinutesRowLists,
} from '#domain/entities/chapter-document.entity';
import { chunkIds } from '#domain/utils/chunk-ids';
import { escapeLikePattern, fetchAllById, inTextList } from '../supabase.utils';
import { SupabaseQueryError } from '../supabase-query-error';
import {
  hasSharedRead,
  readCoveredRows,
  readOnceShared,
} from '../request-reads';
import { sharedReadKeys } from '../shared-read-keys';
import { PG_UNIQUE_VIOLATION } from '#domain/constants/postgres-error-codes';

/** Rows per page for the paged reads; a request size, not the server's cap. */
const PAGE_SIZE = 1000;

/**
 * An upload or a file added by its own link: anything but a copy from the
 * connected Drive folder (`drive_file_id` set, `drive_link_status` null).
 */
const NOT_A_FOLDER_COPY = 'drive_file_id.is.null,drive_link_status.not.is.null';

/** Newest first, then by id, so files added together keep one order. */
function newestFirst(a: ChapterDocument, b: ChapterDocument): number {
  const byTime = Date.parse(b.created_at) - Date.parse(a.created_at);
  if (byTime !== 0) return byTime;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** `read_resources_summary`'s counts, from the files themselves. */
function folderCounts(
  files: readonly ChapterDocument[],
): DocumentFolderCount[] {
  const counts = new Map<string, DocumentFolderCount>();
  for (const file of files) {
    if (file.folder === null || !followsFolder(file)) continue;
    const changed = file.drive_modified_at ?? file.created_at;
    const count = counts.get(file.folder);
    if (!count) {
      counts.set(file.folder, {
        folder: file.folder,
        files: 1,
        changed_at: changed,
      });
      continue;
    }
    count.files += 1;
    if (Date.parse(changed) > Date.parse(count.changed_at)) {
      count.changed_at = changed;
    }
  }
  return [...counts.values()];
}

@Injectable()
export class SupabaseChapterDocumentRepository implements IChapterDocumentRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  async findById(
    id: string,
    chapterId: string,
  ): Promise<ChapterDocument | null> {
    const { data, error } = await this.supabase
      .from('chapter_documents')
      .select('*')
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByIds(
    ids: string[],
    chapterId: string,
  ): Promise<ChapterDocument[]> {
    if (ids.length === 0) return [];
    const { data, error } = await this.supabase
      .from('chapter_documents')
      .select('*')
      .in('id', ids)
      .eq('chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  /**
   * Every document the filter matches, read in pages (#5585): one read was
   * cut at PostgREST's 1,000-row cap with no error, so a chapter past 1,000
   * files lost its oldest ones and its folders looked empty. Paged by id, so
   * a file added or deleted mid-read can't make a page repeat or skip
   * another (`fetchAllById`), then sorted newest first. A Resources list has
   * every file already (`read_resources`, #7606).
   */
  async findByChapter(
    chapterId: string,
    filter?: ChapterDocumentFilter,
  ): Promise<ChapterDocument[]> {
    const everyFile = sharedReadKeys.everyFile(chapterId);
    const rows =
      filter?.folder === undefined &&
      !filter?.search &&
      hasSharedRead(everyFile)
        ? (
            await readOnceShared(everyFile, () => this.readFiles(chapterId))
          ).filter((row) => !filter?.filesOnly || row.meeting_id === null)
        : await this.readFiles(chapterId, filter);
    return rows.sort(newestFirst);
  }

  private readFiles(
    chapterId: string,
    filter?: ChapterDocumentFilter,
  ): Promise<ChapterDocument[]> {
    return fetchAllById((after) => {
      let query = this.supabase
        .from('chapter_documents')
        .select('*')
        .eq('chapter_id', chapterId);

      if (filter?.folder !== undefined) {
        if (filter.folder === null) {
          query = query.is('folder', null);
        } else {
          query = query.eq('folder', filter.folder);
        }
      }

      if (filter?.search) {
        query = query.ilike('title', `%${escapeLikePattern(filter.search)}%`);
      }
      if (filter?.filesOnly) query = query.is('meeting_id', null);
      if (after !== null) query = query.gt('id', after);

      return query.order('id', { ascending: true }).limit(PAGE_SIZE);
    });
  }

  /**
   * Read beside the session check (`read_resources_summary`). Without that
   * read every file is a row, which says the same with more of them.
   */
  async findSummary(
    chapterId: string,
    userId: string,
  ): Promise<DocumentsSummary> {
    const { files, counts } = await readOnceShared(
      sharedReadKeys.documentsSummary(chapterId, userId),
      async () => {
        const every = await this.readFiles(chapterId);
        return { files: every, counts: folderCounts(every) };
      },
    );
    return { files: files.sort(newestFirst), counts };
  }

  findFilePage(
    chapterId: string,
    after: string | null,
    limit: number,
  ): Promise<ChapterDocumentAccessFacts[]> {
    if (after !== null) return this.findFilePageQuery(chapterId, after, limit);
    return readOnceShared(sharedReadKeys.firstFiles(chapterId, limit), () =>
      this.findFilePageQuery(chapterId, null, limit),
    );
  }

  private async findFilePageQuery(
    chapterId: string,
    after: string | null,
    limit: number,
  ): Promise<ChapterDocumentAccessFacts[]> {
    let query = this.supabase
      .from('chapter_documents')
      .select(
        'id, folder, who_can_see, also_seen_by, uploaded_by, drive_file_id, drive_link_status, meeting_id, event_id',
      )
      .eq('chapter_id', chapterId)
      .is('meeting_id', null);
    if (after !== null) query = query.gt('id', after);
    const { data, error } = await query
      .order('id', { ascending: true })
      .limit(limit);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  /**
   * Insert, and translate a hit on `chapter_documents_storage_path_key` into
   * "here is the row that already files this object" (#3399).
   *
   * A confirm whose response was lost after it committed is retried with the
   * same `storage_path` (mobile's upload sheet keeps the bytes it sent rather
   * than uploading a second copy). The insert names no id, and the path index
   * is the only other unique key on the table, so a `23505` here means this
   * path is filed. The re-select is scoped to the chapter. A null re-select
   * means that row was deleted between the failed insert and the read, and
   * surfacing the original error is the honest answer. Whether the caller may
   * have the row is the service's call (`ChapterDocumentService.confirmUpload`),
   * which reads the path first, so this re-read serves only two confirms that
   * race past that read.
   */
  async create(
    data: TablesInsert<'chapter_documents'>,
  ): Promise<ChapterDocument> {
    const { data: created, error } = await this.supabase
      .from('chapter_documents')
      .insert(data)
      .select()
      .single();
    if (error) {
      if (
        error.code === PG_UNIQUE_VIOLATION &&
        data.storage_path &&
        data.chapter_id
      ) {
        const filed = await this.findByStoragePath(
          data.storage_path,
          data.chapter_id,
        );
        if (filed) return filed;
      }
      throw new SupabaseQueryError(error);
    }
    return created;
  }

  async findByStoragePath(
    storagePath: string,
    chapterId: string,
  ): Promise<ChapterDocument | null> {
    const { data, error } = await this.supabase
      .from('chapter_documents')
      .select('*')
      .eq('storage_path', storagePath)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async setPinnedAt(
    id: string,
    chapterId: string,
    pinnedAt: string | null,
  ): Promise<ChapterDocument | null> {
    const { data, error } = await this.supabase
      .from('chapter_documents')
      .update({ pinned_at: pinnedAt })
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async setWhoCanSee(
    id: string,
    chapterId: string,
    whoCanSee: string[] | null,
  ): Promise<ChapterDocument | null> {
    const { data, error } = await this.supabase
      .from('chapter_documents')
      .update({ who_can_see: whoCanSee })
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async setAlsoSeenBy(
    id: string,
    chapterId: string,
    alsoSeenBy: string[] | null,
  ): Promise<ChapterDocument | null> {
    const { data, error } = await this.supabase
      .from('chapter_documents')
      .update({ also_seen_by: alsoSeenBy })
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findMinutesLists(
    chapterId: string,
    meetingIds: readonly string[],
  ): Promise<MinutesRowLists[]> {
    return readCoveredRows<MinutesRowLists>(
      sharedReadKeys.filesByMeeting(chapterId),
      'meeting_id',
      meetingIds,
      () => this.findMinutesListsQuery(chapterId, meetingIds),
    );
  }

  private async findMinutesListsQuery(
    chapterId: string,
    meetingIds: readonly string[],
  ): Promise<MinutesRowLists[]> {
    const found: MinutesRowLists[] = [];
    for (const chunk of chunkIds([...new Set(meetingIds)])) {
      const { data, error } = await this.supabase
        .from('chapter_documents')
        .select('meeting_id, folder, who_can_see, also_seen_by')
        .eq('chapter_id', chapterId)
        .in('meeting_id', chunk);
      if (error) throw new SupabaseQueryError(error);
      found.push(...((data ?? []) as MinutesRowLists[]));
    }
    return found;
  }

  findOpenPastFolder(chapterId: string): Promise<ChapterDocument[]> {
    return readOnceShared(sharedReadKeys.filesOpenPastFolder(chapterId), () =>
      this.findOpenPastFolderQuery(chapterId),
    );
  }

  private findOpenPastFolderQuery(
    chapterId: string,
  ): Promise<ChapterDocument[]> {
    return fetchAllById((after, withCount) => {
      let query = this.supabase
        .from('chapter_documents')
        .select('*', withCount ? { count: 'exact' } : undefined)
        .eq('chapter_id', chapterId)
        .or('also_seen_by.not.is.null,event_id.not.is.null');
      if (after !== null) query = query.gt('id', after);
      return query.order('id', { ascending: true }).limit(PAGE_SIZE);
    });
  }

  async delete(id: string, chapterId: string): Promise<void> {
    const { error } = await this.supabase
      .from('chapter_documents')
      .delete()
      .eq('id', id)
      .eq('chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
  }

  async deleteMany(ids: readonly string[], chapterId: string): Promise<void> {
    if (ids.length === 0) return;
    const { error } = await this.supabase
      .from('chapter_documents')
      .delete()
      .in('id', [...ids])
      .eq('chapter_id', chapterId);
    if (error) throw new SupabaseQueryError(error);
  }

  async findInFolders(
    chapterId: string,
    folders: readonly string[],
  ): Promise<ChapterDocument[]> {
    if (folders.length === 0) return [];
    return readCoveredRows<ChapterDocument>(
      sharedReadKeys.filesByFolder(chapterId),
      'folder',
      folders,
      () => this.findInFoldersQuery(chapterId, [...folders]),
    );
  }

  private findInFoldersQuery(
    chapterId: string,
    names: string[],
  ): Promise<ChapterDocument[]> {
    return fetchAllById((after) => {
      let query = this.supabase
        .from('chapter_documents')
        .select('*')
        .eq('chapter_id', chapterId)
        .filter('folder', 'in', inTextList(names));
      if (after !== null) query = query.gt('id', after);
      return query.order('id', { ascending: true }).limit(PAGE_SIZE);
    });
  }

  async fileMinutes(
    chapterId: string,
    meetingId: string,
  ): Promise<string | null> {
    const { data, error } = await this.supabase.rpc('file_minutes_document', {
      p_chapter_id: chapterId,
      p_meeting_id: meetingId,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? null;
  }

  // Every chapter at once, on purpose: the sweep that calls it is the
  // backfill, and the function names each row's own chapter.
  async fileUnfiledMinutes(limit: number): Promise<number> {
    const { data, error } = await this.supabase.rpc('file_unfiled_minutes', {
      p_limit: limit,
    });
    if (error) throw new SupabaseQueryError(error);
    return data ?? 0;
  }

  // Paged (#5585): sync compares Drive's tree with these, so a list cut at
  // 1,000 rows would copy the missing ones again and leave them behind on
  // disconnect.
  async findDriveCopies(chapterId: string): Promise<ChapterDocument[]> {
    return fetchAllById((after) => {
      let query = this.supabase
        .from('chapter_documents')
        .select('*')
        .eq('chapter_id', chapterId)
        .not('drive_file_id', 'is', null)
        .is('drive_link_status', null);
      if (after !== null) query = query.gt('id', after);
      return query.order('id', { ascending: true }).limit(PAGE_SIZE);
    });
  }

  async findDriveCopiesWithList(chapterId: string): Promise<ChapterDocument[]> {
    const { data, error } = await this.supabase
      .from('chapter_documents')
      .select('*')
      .eq('chapter_id', chapterId)
      .not('drive_file_id', 'is', null)
      .is('drive_link_status', null)
      .not('who_can_see', 'is', null)
      .order('title', { ascending: true });
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findByDriveFileId(
    chapterId: string,
    driveFileId: string,
  ): Promise<ChapterDocument | null> {
    const { data, error } = await this.supabase
      .from('chapter_documents')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('drive_file_id', driveFileId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async findByTitleWords(
    chapterId: string,
    words: readonly string[],
    limit: number,
  ): Promise<ChapterDocument[]> {
    // Anything but a letter or a digit could end the filter it is put in.
    const safe = words.filter((word) => /^[\p{L}\p{N}]+$/u.test(word));
    if (safe.length === 0) return [];
    const { data, error } = await this.supabase
      .from('chapter_documents')
      .select('*')
      .eq('chapter_id', chapterId)
      .is('meeting_id', null)
      .not('folder', 'is', null)
      .or(safe.map((word) => `title.ilike.%${word}%`).join(','))
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .limit(limit);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findLastFolderOf(
    chapterId: string,
    userId: string,
  ): Promise<string | null> {
    const { data, error } = await this.supabase
      .from('chapter_documents')
      .select('folder')
      .eq('chapter_id', chapterId)
      .eq('uploaded_by', userId)
      .is('meeting_id', null)
      .not('folder', 'is', null)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data?.folder ?? null;
  }

  async findLinkedDriveFileIds(chapterId: string): Promise<Set<string>> {
    const rows = await fetchAllById((after) => {
      let query = this.supabase
        .from('chapter_documents')
        .select('id, drive_file_id')
        .eq('chapter_id', chapterId)
        .not('drive_link_status', 'is', null);
      if (after !== null) query = query.gt('id', after);
      return query.order('id', { ascending: true }).limit(PAGE_SIZE);
    });
    return new Set(
      rows
        .map((row) => row.drive_file_id)
        .filter((id): id is string => id !== null),
    );
  }

  /**
   * Renames or refiles one document (#5563). Never a Drive folder copy,
   * whose name and folder Drive owns: the filter refuses it even if a caller
   * forgets to, and the method answers `null`, as for a missing row.
   */
  async updateFiling(
    id: string,
    chapterId: string,
    patch: Pick<TablesUpdate<'chapter_documents'>, 'title' | 'folder'>,
  ): Promise<ChapterDocument | null> {
    const { data, error } = await this.supabase
      .from('chapter_documents')
      .update(patch)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .or(NOT_A_FOLDER_COPY)
      .select('*')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  /**
   * A new version's file in place of an upload's (#6055). The filters are
   * the rule, not only the service's checks: never a Drive copy or linked
   * file (Drive owns its bytes), never minutes, and only while the row
   * still files `currentPath`, so of two versions racing one wins.
   */
  async replaceFile(
    id: string,
    chapterId: string,
    currentPath: string,
    file: Pick<
      TablesUpdate<'chapter_documents'>,
      'storage_path' | 'content_type' | 'byte_size'
    >,
  ): Promise<ChapterDocument | null> {
    const { data, error } = await this.supabase
      .from('chapter_documents')
      .update(file)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .eq('storage_path', currentPath)
      .is('drive_file_id', null)
      .is('meeting_id', null)
      .select('*')
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  /** Refiles many documents into `folder` at once; never a Drive folder copy. */
  async moveMany(
    ids: string[],
    chapterId: string,
    folder: string | null,
  ): Promise<ChapterDocument[]> {
    if (ids.length === 0) return [];
    const { data, error } = await this.supabase
      .from('chapter_documents')
      .update({ folder })
      .in('id', ids)
      .eq('chapter_id', chapterId)
      .or(NOT_A_FOLDER_COPY)
      .select('*');
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async updateDriveCopy(
    id: string,
    chapterId: string,
    patch: TablesUpdate<'chapter_documents'>,
  ): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('chapter_documents')
      .update(patch)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .not('drive_file_id', 'is', null)
      .select('id');
    if (error) throw new SupabaseQueryError(error);
    return (data ?? []).length > 0;
  }
}
