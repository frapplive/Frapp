import { Inject, Injectable } from '@nestjs/common';
import { SUPABASE_CLIENT } from '../supabase.provider';
import type {
  FrappSupabaseClient,
  TablesInsert,
  TablesUpdate,
} from '../database.types';
import type { IChapterDocumentFolderRepository } from '#domain/repositories/chapter-document-folder.repository.interface';
import type {
  ChapterDocumentFolder,
  ChapterDocumentFolderAccess,
  ChapterDocumentFolderAccessResult,
  ChapterDocumentFolderInsideResult,
} from '#domain/entities/chapter-document.entity';
import { SupabaseQueryError } from '../supabase-query-error';
import { hasSharedRead, readOnceShared } from '../request-reads';
import { sharedReadKeys } from '../shared-read-keys';
import { fetchAllById, inTextList } from '../supabase.utils';
import {
  ID_CHUNK_SIZE,
  IN_FILTER_CHAR_BUDGET,
  inListCost,
} from '#domain/utils/chunk-ids';

/** Rows per page for the paged read; a request size, not the server's cap. */
const PAGE_SIZE = 1000;

/** Display order: `sort_order`, then name, then id so ties stay put. */
function displayOrder(
  a: ChapterDocumentFolder,
  b: ChapterDocumentFolder,
): number {
  return (
    a.sort_order - b.sort_order ||
    a.name.localeCompare(b.name) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
}

@Injectable()
export class SupabaseChapterDocumentFolderRepository implements IChapterDocumentFolderRepository {
  constructor(
    @Inject(SUPABASE_CLIENT)
    private readonly supabase: FrappSupabaseClient,
  ) {}

  /**
   * Every folder in the chapter, in display order. Paged (#6523): one select
   * is cut at PostgREST's 1,000-row cap with no error, and a chapter whose
   * Google Drive sync made hundreds of folders passed it, so its newest
   * folders (the highest `sort_order`) fell off the end. A member's new
   * folder never showed, a second create said it already existed, the next
   * folder's `sort_order` was worked out from a cut list, and the Drive sync
   * picked names the cut list didn't hold and hit the unique key every pass
   * (#6514). The rows were never deleted: a full read shows them again.
   * Paged by id, so a folder the sync adds or removes mid-read can't
   * make a page repeat or skip another (`fetchAllById`), then sorted.
   */
  async findByChapter(chapterId: string): Promise<ChapterDocumentFolder[]> {
    const rows = await readOnceShared(
      sharedReadKeys.documentFolders(chapterId),
      () =>
        fetchAllById((after, withCount) => {
          let query = this.supabase
            .from('chapter_document_folders')
            .select('*', withCount ? { count: 'exact' } : undefined)
            .eq('chapter_id', chapterId);
          if (after !== null) query = query.gt('id', after);
          return query.order('id', { ascending: true }).limit(PAGE_SIZE);
        }),
    );
    return rows.sort(displayOrder);
  }

  /**
   * Opening one file used to read every folder, in pages one after another:
   * three on a big Drive, half the time of the open.
   */
  async findAmong(
    chapterId: string,
    names: readonly string[],
    ids: readonly string[],
  ): Promise<ChapterDocumentFolder[]> {
    const wantedNames = [...new Set(names)];
    const wantedIds = [...new Set(ids)];
    if (
      hasSharedRead(sharedReadKeys.documentFolders(chapterId)) ||
      wantedIds.length > ID_CHUNK_SIZE ||
      inListCost(wantedNames) > IN_FILTER_CHAR_BUDGET
    ) {
      return this.findByChapter(chapterId);
    }
    const [named, held] = await Promise.all([
      wantedNames.length > 0
        ? this.findWhereIn(chapterId, 'name', inTextList(wantedNames))
        : [],
      wantedIds.length > 0
        ? this.findWhereIn(chapterId, 'id', inTextList(wantedIds))
        : [],
    ]);
    if (named.length < wantedNames.length) return this.findByChapter(chapterId);
    return [...named, ...held];
  }

  private async findWhereIn(
    chapterId: string,
    column: 'name' | 'id',
    list: string,
  ): Promise<ChapterDocumentFolder[]> {
    const { data, error } = await this.supabase
      .from('chapter_document_folders')
      .select('*')
      .eq('chapter_id', chapterId)
      .filter(column, 'in', list);
    if (error) throw new SupabaseQueryError(error);
    return data ?? [];
  }

  async findById(
    id: string,
    chapterId: string,
  ): Promise<ChapterDocumentFolder | null> {
    const { data, error } = await this.supabase
      .from('chapter_document_folders')
      .select('*')
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  findRestrictedLists(
    chapterId: string,
  ): Promise<Pick<ChapterDocumentFolder, 'name' | 'who_can_see'>[]> {
    return readOnceShared(sharedReadKeys.restrictedFolders(chapterId), () =>
      fetchAllById((after, withCount) => {
        let query = this.supabase
          .from('chapter_document_folders')
          .select(
            'id, name, who_can_see',
            withCount ? { count: 'exact' } : undefined,
          )
          .eq('chapter_id', chapterId)
          .not('who_can_see', 'is', null);
        if (after !== null) query = query.gt('id', after);
        return query.order('id', { ascending: true }).limit(PAGE_SIZE);
      }),
    );
  }

  async findByName(
    chapterId: string,
    name: string,
  ): Promise<ChapterDocumentFolder | null> {
    const { data, error } = await this.supabase
      .from('chapter_document_folders')
      .select('*')
      .eq('chapter_id', chapterId)
      .eq('name', name)
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async create(data: {
    chapter_id: string;
    name: string;
    sort_order: number;
    who_can_see?: string[] | null;
    drive_folder_id?: string | null;
  }): Promise<ChapterDocumentFolder> {
    const row: TablesInsert<'chapter_document_folders'> = data;
    const { data: created, error } = await this.supabase
      .from('chapter_document_folders')
      .insert(row)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return created;
  }

  async update(
    id: string,
    chapterId: string,
    data: TablesUpdate<'chapter_document_folders'>,
  ): Promise<ChapterDocumentFolder> {
    const { data: updated, error } = await this.supabase
      .from('chapter_document_folders')
      .update(data)
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .select()
      .single();
    if (error) throw new SupabaseQueryError(error);
    return updated;
  }

  async setPinnedAt(
    id: string,
    chapterId: string,
    pinnedAt: string | null,
  ): Promise<ChapterDocumentFolder | null> {
    const { data, error } = await this.supabase
      .from('chapter_document_folders')
      .update({ pinned_at: pinnedAt })
      .eq('id', id)
      .eq('chapter_id', chapterId)
      .select()
      .maybeSingle();
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async createSyncedInside(
    parentId: string,
    chapterId: string,
    name: string,
    sortOrder: number,
    driveFolderId: string,
  ): Promise<ChapterDocumentFolder | null> {
    const { data, error } = await this.supabase.rpc(
      'create_drive_folder_inside',
      {
        p_chapter_id: chapterId,
        p_parent_id: parentId,
        p_name: name,
        p_sort_order: sortOrder,
        p_drive_folder_id: driveFolderId,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data?.[0] ?? null;
  }

  async createInside(
    parentId: string,
    chapterId: string,
    name: string,
    sortOrder: number | null,
    nameMax: number,
  ): Promise<ChapterDocumentFolderInsideResult> {
    const { data, error } = await this.supabase.rpc(
      'create_document_folder_inside',
      {
        p_chapter_id: chapterId,
        p_parent_id: parentId,
        p_name: name,
        p_sort_order: sortOrder,
        p_name_max: nameMax,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async setAccess(
    id: string,
    chapterId: string,
    expected: ChapterDocumentFolderAccess,
    next: ChapterDocumentFolderAccess,
    insideIds: string[],
  ): Promise<ChapterDocumentFolderAccessResult> {
    const { data, error } = await this.supabase.rpc(
      'set_document_folder_access',
      {
        p_chapter_id: chapterId,
        p_folder_id: id,
        p_expected_who_can_see: expected.who_can_see,
        p_expected_can_edit: expected.can_edit,
        p_expected_can_manage: expected.can_manage,
        p_who_can_see: next.who_can_see,
        p_can_edit: next.can_edit,
        p_can_manage: next.can_manage,
        p_inside_ids: insideIds,
      },
    );
    if (error) throw new SupabaseQueryError(error);
    return data;
  }

  async rename(
    id: string,
    chapterId: string,
    name: string,
  ): Promise<ChapterDocumentFolder | null> {
    const { data, error } = await this.supabase.rpc('rename_document_folder', {
      p_chapter_id: chapterId,
      p_folder_id: id,
      p_name: name,
    });
    if (error) throw new SupabaseQueryError(error);
    return data?.[0] ?? null;
  }

  async deleteMovingDocuments(id: string, chapterId: string): Promise<boolean> {
    const { data, error } = await this.supabase.rpc('delete_document_folder', {
      p_chapter_id: chapterId,
      p_folder_id: id,
    });
    if (error) throw new SupabaseQueryError(error);
    return data === true;
  }
}
