import { SupabaseChapterDocumentFolderRepository } from './supabase-chapter-document-folder.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for `chapter_document_folders` (backs `use-documents`).
 *
 * Folder names are chapter-chosen and collide constantly, which makes
 * `findByName` the method worth pinning: without its chapter predicate it
 * resolves whichever chapter's "Bylaws" folder PostgREST returns first. The
 * argument order is `(chapterId, name)` — chapter-first, same as
 * `professorRepo.findByName`.
 */

const FOLDER_A = '0a000000-0000-4000-8000-0000000000b0';
const FOLDER_B = '0b000000-0000-4000-8000-0000000000b0';

const seed = () => ({
  chapter_document_folders: [
    inA({
      id: FOLDER_A,
      name: 'Bylaws',
      sort_order: 1,
      created_at: '2026-01-01T00:00:00.000Z',
    }),
    inB({
      id: FOLDER_B,
      name: 'Bylaws',
      sort_order: 1,
      created_at: '2026-01-01T00:00:00.000Z',
    }),
  ],
});

describe('SupabaseChapterDocumentFolderRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseChapterDocumentFolderRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      tables: seed(),
      rpc: {
        rename_document_folder: { data: [] },
        delete_document_folder: { data: false },
        set_document_folder_access: { data: { status: 'missing' } },
        create_document_folder_inside: { data: { status: 'missing' } },
      },
    });
    repo = new SupabaseChapterDocumentFolderRepository(harness.client);
  });

  describe('findAmong', () => {
    it("answers one file's folder in one read, in the caller's chapter", async () => {
      const found = await harness.expectTenantScoped(CHAPTER_A, () =>
        repo.findAmong(CHAPTER_A, ['Bylaws', 'Bylaws'], []),
      );
      expect(found.map((folder) => folder.id)).toEqual([FOLDER_A]);
      expect(harness.ops).toHaveLength(1);
    });

    it('finds a folder by its id, once it is named too', async () => {
      const byId = await repo.findAmong(CHAPTER_A, [], [FOLDER_A]);
      expect(byId.map((folder) => folder.id)).toEqual([FOLDER_A]);
      const both = await repo.findAmong(CHAPTER_A, ['Bylaws'], [FOLDER_A]);
      expect(new Set(both.map((folder) => folder.id))).toEqual(
        new Set([FOLDER_A]),
      );
    });

    it('never answers for a folder of another chapter by its id', async () => {
      await expect(repo.findAmong(CHAPTER_A, [], [FOLDER_B])).resolves.toEqual(
        [],
      );
    });

    it('reads every folder when a name comes back with none, which would read as open', async () => {
      const found = await repo.findAmong(CHAPTER_A, ['Gone'], []);
      expect(found.map((folder) => folder.id)).toEqual([FOLDER_A]);
    });

    it('reads every folder when the names outgrow one request', async () => {
      const names = Array.from(
        { length: 200 },
        (_, at) => `Semester ${at} minutes and forms`,
      );
      const found = await repo.findAmong(CHAPTER_A, names, []);
      expect(found.map((folder) => folder.id)).toEqual([FOLDER_A]);
    });
  });

  // #3642 piece 1: both move documents by folder name in one transaction, in
  // SQL (`20261116185618`, exercised in `scripts/pglite`); here, that each
  // names its chapter.
  it('rename and deleteMovingDocuments name the chapter they are given', async () => {
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.rename(FOLDER_B, CHAPTER_B, 'Governing documents'),
    );
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.deleteMovingDocuments(FOLDER_B, CHAPTER_B),
    );
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'rename_document_folder',
        args: {
          p_chapter_id: CHAPTER_B,
          p_folder_id: FOLDER_B,
          p_name: 'Governing documents',
        },
      },
      {
        fn: 'delete_document_folder',
        args: { p_chapter_id: CHAPTER_B, p_folder_id: FOLDER_B },
      },
    ]);
  });

  // #6449: the three lists are saved in SQL under the folder's lock
  // (`20261202161540`, exercised in `scripts/pglite`); here, that the save
  // names its chapter and hands over the lists it read beside the new ones.
  it('setAccess names the chapter it is given, with the expected and the new lists', async () => {
    const result = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.setAccess(
        FOLDER_B,
        CHAPTER_B,
        { who_can_see: null, can_edit: [], can_manage: [] },
        {
          who_can_see: ['role:r1', 'tier:t1'],
          can_edit: ['role:r1'],
          can_manage: ['tier:t1'],
        },
        [FOLDER_A],
      ),
    );
    expect(result).toEqual({ status: 'missing' });
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'set_document_folder_access',
        args: {
          p_chapter_id: CHAPTER_B,
          p_folder_id: FOLDER_B,
          p_expected_who_can_see: null,
          p_expected_can_edit: [],
          p_expected_can_manage: [],
          p_who_can_see: ['role:r1', 'tier:t1'],
          p_can_edit: ['role:r1'],
          p_can_manage: ['tier:t1'],
          // Named as given: the function takes only those inside the folder.
          p_inside_ids: [FOLDER_A],
        },
      },
    ]);
  });

  it('createInside names the chapter it is given, and the parent it goes under', async () => {
    const result = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.createInside(FOLDER_B, CHAPTER_B, 'Amendments', null, 100),
    );
    expect(result).toEqual({ status: 'missing' });
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'create_document_folder_inside',
        args: {
          p_chapter_id: CHAPTER_B,
          p_parent_id: FOLDER_B,
          p_name: 'Amendments',
          p_sort_order: null,
          p_name_max: 100,
        },
      },
    ]);
  });

  it('createSyncedInside names the chapter it is given, and is null when the parent is gone', async () => {
    const made = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.createSyncedInside(
        FOLDER_B,
        CHAPTER_B,
        'Bylaws / 2026',
        7,
        'drive-id',
      ),
    );
    expect(made).toBeNull();
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'create_drive_folder_inside',
        args: {
          p_chapter_id: CHAPTER_B,
          p_parent_id: FOLDER_B,
          p_name: 'Bylaws / 2026',
          p_sort_order: 7,
          p_drive_folder_id: 'drive-id',
        },
      },
    ]);
  });

  it('findByChapter returns only the caller chapter folders', async () => {
    const folders = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByChapter(CHAPTER_B),
    );

    expect(folders.map((f) => f.id)).toEqual([FOLDER_B]);
  });

  it('findByName does not resolve the same folder name in another chapter', async () => {
    const folder = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByName(CHAPTER_B, 'Bylaws'),
    );

    expect(folder?.id).toBe(FOLDER_B);
  });

  it('findRestrictedLists reads only the caller chapter folders that have a list (#7112)', async () => {
    harness = createTenantHarness({
      tables: {
        chapter_document_folders: [
          ...seed().chapter_document_folders.map((row) => ({
            ...row,
            who_can_see: ['role:exec'],
          })),
          inA({
            id: '0a000000-0000-4000-8000-0000000000b1',
            name: 'Open',
            sort_order: 2,
            who_can_see: null,
            created_at: '2026-01-01T00:00:00.000Z',
          }),
          inB({
            id: '0b000000-0000-4000-8000-0000000000b1',
            name: 'Open',
            sort_order: 2,
            who_can_see: null,
            created_at: '2026-01-01T00:00:00.000Z',
          }),
        ],
      },
    });
    repo = new SupabaseChapterDocumentFolderRepository(harness.client);

    const lists = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findRestrictedLists(CHAPTER_B),
    );

    expect(lists).toEqual([
      expect.objectContaining({ name: 'Bylaws', who_can_see: ['role:exec'] }),
    ]);
  });

  it('update leaves another chapter folder untouched', async () => {
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.update(FOLDER_B, CHAPTER_B, { name: 'Governing documents' }),
    );

    const rows = harness.rows('chapter_document_folders');
    expect(rows.find((f) => f.chapter_id === CHAPTER_A)?.name).toBe('Bylaws');
  });

  it('setPinnedAt pins in the caller chapter and never reaches another (#3934)', async () => {
    const pinned = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.setPinnedAt(FOLDER_B, CHAPTER_B, '2026-11-11T00:00:00.000Z'),
    );
    expect(pinned?.id).toBe(FOLDER_B);

    const missed = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.setPinnedAt(FOLDER_A, CHAPTER_B, '2026-11-11T00:00:00.000Z'),
    );
    expect(missed).toBeNull();
    expect(
      harness.rows('chapter_document_folders').find((f) => f.id === FOLDER_A)
        ?.pinned_at,
    ).toBeUndefined();
  });
});

/**
 * #6523: one select is cut at PostgREST's row cap with no error. A chapter
 * whose Drive sync made 1,005 folders lost its five newest (highest
 * `sort_order`), so a folder a member had just made never showed. Here the
 * cap is 2, so seven folders take four pages.
 */
describe('SupabaseChapterDocumentFolderRepository.findByChapter — past the row cap', () => {
  const folderId = (chapter: 'a' | 'b', n: number) =>
    `0${chapter}000000-0000-4000-8000-00000000c${String(n).padStart(3, '0')}`;
  const folder = (
    chapter: 'a' | 'b',
    n: number,
    sortOrder: number,
    name: string,
  ) =>
    (chapter === 'a' ? inA : inB)({
      id: folderId(chapter, n),
      name,
      sort_order: sortOrder,
      created_at: '2026-12-01T00:00:00.000Z',
    });

  it('reads every folder in display order, in the caller chapter only', async () => {
    const harness = createTenantHarness({
      tables: {
        // The same folders in both chapters, so every read must name its own.
        chapter_document_folders: (['a', 'b'] as const).flatMap((chapter) => [
          // Ids run against display order, so a read that kept the first
          // page by id, or by sort_order, both fail.
          folder(chapter, 1, 1000, 'Cabinet Minutes'),
          folder(chapter, 2, 1000, 'Chapter Minutes'),
          folder(chapter, 3, 2, 'Bylaws'),
          folder(chapter, 4, 0, 'Minutes'),
          folder(chapter, 5, 1, 'Rush'),
          folder(chapter, 6, 999, 'Tau Nu / Exams'),
          folder(chapter, 7, 1, 'Budget'),
        ]),
      },
      maxRows: 2,
    });
    const repo = new SupabaseChapterDocumentFolderRepository(harness.client);

    const folders = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findByChapter(CHAPTER_A),
    );

    expect(folders.every((f) => f.chapter_id === CHAPTER_A)).toBe(true);
    expect(folders.map((f) => f.name)).toEqual([
      'Minutes',
      'Budget',
      'Rush',
      'Bylaws',
      'Tau Nu / Exams',
      'Cabinet Minutes',
      'Chapter Minutes',
    ]);
  });
});
