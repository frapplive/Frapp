import { DOCUMENT_FOLDER_NAME_MAX } from '@repo/validation';
import { googleDriveApi } from '#test/helpers/google-drive-api.stub';
import { documentObjectPaths } from '#domain/constants/storage';
import {
  GOOGLE_DRIVE_FOLDER_MIME,
  GoogleDriveApiError,
  type GoogleDriveItem,
  type IGoogleDriveApi,
} from '#domain/adapters/google-drive.interface';
import type { IStorageProvider } from '#domain/adapters/storage.interface';
import type { IChapterDocumentRepository } from '#domain/repositories/chapter-document.repository.interface';
import type { IChapterDocumentFolderRepository } from '#domain/repositories/chapter-document-folder.repository.interface';
import type { IChapterDriveRepository } from '#domain/repositories/chapter-drive.repository.interface';
import type {
  ChapterDocument,
  ChapterDocumentFolder,
} from '#domain/entities/chapter-document.entity';
import type { ChapterDriveConnection } from '#domain/entities/chapter-drive-connection.entity';
import {
  DRIVE_COPY_TIME_MS,
  DRIVE_LEASE_MS,
  DRIVE_REFUSALS_MAX,
  GoogleDriveSyncService,
  folderPath,
} from './google-drive-sync.service';
import { planFile } from './google-drive-tree';
import {
  CLEAN_PHOTO,
  GEOTAGGED_PHOTO,
} from '#test/helpers/geotagged-photo.fixture';

const NOW = new Date('2026-11-16T15:00:00.000Z');
const ROOT = 'root-folder-id';

const item = (over: Partial<GoogleDriveItem>): GoogleDriveItem => ({
  id: 'f1',
  name: 'Bylaws.pdf',
  mimeType: 'application/pdf',
  modifiedTime: '2026-11-15T00:00:00.000Z',
  size: 1000,
  webViewLink: 'https://drive.google.com/file/d/f1/view',
  ...over,
});

const folder = (id: string, name: string): GoogleDriveItem =>
  item({ id, name, mimeType: GOOGLE_DRIVE_FOLDER_MIME, size: null });

const connection = (
  over: Partial<ChapterDriveConnection> = {},
): ChapterDriveConnection => ({
  id: 'conn-1',
  chapter_id: 'ch-1',
  folder_id: ROOT,
  folder_name: 'Chapter files',
  connected_by: 'user-1',
  status: 'active',
  sync_due_at: NOW.toISOString(),
  sync_lease_until: null,
  sync_lease_token: 'claim-1',
  last_synced_at: null,
  last_error: null,
  synced_count: 0,
  skipped_count: 0,
  folders_left_out: 0,
  folders_elsewhere: 0,
  created_at: NOW.toISOString(),
  who_can_see: null,
  ...over,
});

const copy = (over: Partial<ChapterDocument>): ChapterDocument => ({
  id: 'doc-1',
  chapter_id: 'ch-1',
  title: 'Bylaws',
  description: null,
  folder: null,
  storage_path: 'chapters/ch-1/documents/old/Bylaws.pdf',
  uploaded_by: 'user-1',
  created_at: NOW.toISOString(),
  content_type: 'application/pdf',
  byte_size: 1000,
  document_type: null,
  effective_date: null,
  pinned_at: null,
  drive_file_id: 'f1',
  // As PostgREST hands a timestamptz back, not as Drive wrote it.
  drive_modified_at: '2026-11-15T00:00:00+00:00',
  drive_url: 'https://drive.google.com/file/d/f1/view',
  drive_held_folder_id: null,
  drive_link_status: null,
  drive_synced_at: null,
  also_seen_by: null,
  who_can_see: null,
  meeting_id: null,
  event_id: null,
  ...over,
});

const frappFolder = (
  over: Partial<ChapterDocumentFolder>,
): ChapterDocumentFolder => ({
  id: 'fold-x',
  chapter_id: 'ch-1',
  name: 'Folder',
  sort_order: 0,
  created_at: NOW.toISOString(),
  pinned_at: null,
  who_can_see: null,
  can_edit: [],
  can_manage: [],
  drive_folder_id: null,
  drive_parent_id: null,
  minutes_series_key: null,
  ...over,
});

describe('GoogleDriveSyncService', () => {
  let drive: jest.Mocked<IGoogleDriveApi>;
  let connections: jest.Mocked<IChapterDriveRepository>;
  let documents: jest.Mocked<IChapterDocumentRepository>;
  let storage: jest.Mocked<IStorageProvider>;
  let folders: jest.Mocked<IChapterDocumentFolderRepository>;
  /** The chapter's folders, as the fake folder repository holds them. */
  let folderRows: ChapterDocumentFolder[];
  const byName = (name: string) => folderRows.find((row) => row.name === name);
  let service: GoogleDriveSyncService;
  let tree: Record<string, GoogleDriveItem[]>;
  /** The time the service reads, and how long it waited between tries. */
  let clock: number;
  let waits: number[];

  beforeEach(() => {
    tree = { [ROOT]: [] };
    drive = googleDriveApi({
      serviceAccountEmail: jest
        .fn()
        .mockReturnValue('frapp@x.iam.gserviceaccount.com'),
      proofCode: jest.fn().mockReturnValue('frapp-k3x9qm2p'),
      getItem: jest.fn().mockResolvedValue(folder(ROOT, 'Chapter files')),
      listChildren: jest.fn((id: string) => Promise.resolve(tree[id] ?? [])),
      download: jest.fn().mockResolvedValue(new Uint8Array([1, 2, 3])),
      exportAs: jest.fn().mockResolvedValue(new Uint8Array([4, 5])),
    });
    connections = {
      findLive: jest.fn(),
      findAny: jest.fn(),
      folderTakenElsewhere: jest.fn(),
      foldersConnectedElsewhere: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      markDue: jest.fn(),
      restoreAccess: jest.fn().mockResolvedValue(true),
      disconnect: jest.fn(),
      claim: jest.fn(),
      renewLease: jest.fn().mockResolvedValue(true),
      finishSync: jest.fn().mockResolvedValue(undefined),
      releaseLease: jest.fn().mockResolvedValue(undefined),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    documents = {
      findById: jest.fn(),
      findByIds: jest.fn(),
      findByChapter: jest.fn(),
      findSummary: jest.fn(),
      findByStoragePath: jest.fn(),
      create: jest.fn().mockResolvedValue({}),
      delete: jest.fn().mockResolvedValue(undefined),
      deleteMany: jest.fn().mockResolvedValue(undefined),
      findDriveCopies: jest.fn().mockResolvedValue([]),
      findDriveCopiesWithList: jest.fn().mockResolvedValue([]),
      findLinkedDriveFileIds: jest.fn().mockResolvedValue(new Set()),
      findByTitleWords: jest.fn(),
      findLastFolderOf: jest.fn(),
      findByDriveFileId: jest.fn().mockResolvedValue(null),
      updateDriveCopy: jest.fn().mockResolvedValue(undefined),
      setPinnedAt: jest.fn(),
      setWhoCanSee: jest.fn(),
      setAlsoSeenBy: jest.fn(),
      findMinutesLists: jest.fn().mockResolvedValue([]),
      findOpenPastFolder: jest.fn().mockResolvedValue([]),
      updateFiling: jest.fn(),
      replaceFile: jest.fn(),
      moveMany: jest.fn(),
      findInFolders: jest.fn().mockResolvedValue([]),
      findFilePage: jest.fn().mockResolvedValue([]),
      fileMinutes: jest.fn(),
      fileUnfiledMinutes: jest.fn(),
    };
    storage = {
      uploadFile: jest.fn().mockResolvedValue(undefined),
      deleteFile: jest.fn().mockResolvedValue(undefined),
      deleteFiles: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<IStorageProvider>;
    folderRows = [];
    let made = 0;
    const make = (over: Partial<ChapterDocumentFolder> & { name: string }) => {
      if (byName(over.name)) {
        return Promise.reject(
          Object.assign(new Error('dup'), { code: '23505' }),
        );
      }
      made += 1;
      const row = frappFolder({ id: `fold-${made}`, ...over });
      folderRows.push(row);
      return Promise.resolve({ ...row });
    };
    folders = {
      findByChapter: jest.fn((_chapter: string) =>
        Promise.resolve(folderRows.map((row) => ({ ...row }))),
      ),
      findById: jest.fn(),
      findByName: jest.fn(),
      findAmong: jest.fn(),
      findRestrictedLists: jest.fn().mockResolvedValue([]),
      create: jest.fn((data) => make(data)),
      // The parent's lists as its row holds them now, as the database reads
      // them.
      createSyncedInside: jest.fn(
        (parentId, _chapter, name, sort_order, drive_folder_id) => {
          const parent = folderRows.find((row) => row.id === parentId);
          if (!parent) return Promise.resolve(null);
          const { who_can_see, can_edit, can_manage } = parent;
          return make({
            name,
            sort_order,
            drive_folder_id,
            drive_parent_id: parent.drive_folder_id,
            who_can_see,
            can_edit,
            can_manage,
          });
        },
      ),
      update: jest.fn((id: string, _chapter: string, data) => {
        const row = folderRows.find((r) => r.id === id)!;
        Object.assign(row, data);
        return Promise.resolve({ ...row });
      }),
      rename: jest.fn((id: string, _chapter: string, name: string) => {
        const row = folderRows.find((r) => r.id === id);
        if (!row) return Promise.resolve(null);
        row.name = name;
        return Promise.resolve({ ...row });
      }),
      deleteMovingDocuments: jest.fn((id: string, _chapter: string) => {
        folderRows = folderRows.filter((row) => row.id !== id);
        return Promise.resolve(true);
      }),
      setPinnedAt: jest.fn(),
      setAccess: jest.fn(),
      createInside: jest.fn(),
    };
    service = new GoogleDriveSyncService(
      drive,
      connections,
      documents,
      folders,
      storage,
    );
    clock = NOW.getTime();
    waits = [];
    Object.assign(service, {
      clock: () => clock,
      wait: (ms: number) => {
        waits.push(ms);
        return Promise.resolve();
      },
    });
  });

  it('files a new PDF in a folder named for the connected one, open to the chapter', async () => {
    tree[ROOT] = [item({})];

    await expect(service.process(connection(), NOW)).resolves.toBe('synced');

    expect(drive.download).toHaveBeenCalledWith('f1', 25 * 1024 * 1024);
    const [bucket, path, , contentType] = storage.uploadFile.mock.calls[0];
    expect(bucket).toBe('documents');
    expect(path).toMatch(
      /^chapters\/ch-1\/documents\/[0-9a-f-]{36}\/Bylaws\.pdf$/,
    );
    expect(contentType).toBe('application/pdf');
    expect(documents.create).toHaveBeenCalledWith(
      expect.objectContaining({
        chapter_id: 'ch-1',
        title: 'Bylaws',
        folder: 'Chapter files',
        uploaded_by: 'user-1',
        drive_file_id: 'f1',
        drive_modified_at: '2026-11-15T00:00:00.000Z',
        byte_size: 3,
      }),
    );
    expect(connections.finishSync).toHaveBeenCalledWith(
      'conn-1',
      'claim-1',
      expect.objectContaining({
        status: 'active',
        synced_count: 1,
        skipped_count: 0,
        last_error: null,
      }),
    );
  });

  it('files a Drive photo without its location, sized as stored (#6470)', async () => {
    tree[ROOT] = [
      item({
        name: 'Party.jpg',
        mimeType: 'image/jpeg',
        size: GEOTAGGED_PHOTO.byteLength,
      }),
    ];
    drive.download.mockResolvedValue(GEOTAGGED_PHOTO);

    await service.process(connection(), NOW);

    expect(storage.uploadFile).toHaveBeenCalledWith(
      'documents',
      expect.stringMatching(/\/Party\.jpg$/),
      CLEAN_PHOTO,
      'image/jpeg',
    );
    expect(documents.create).toHaveBeenCalledWith(
      expect.objectContaining({ byte_size: CLEAN_PHOTO.byteLength }),
    );
    expect(storage.uploadFile.mock.invocationCallOrder[0]).toBeLessThan(
      documents.create.mock.invocationCallOrder[0],
    );
  });

  it('replaces a changed Drive photo without its location (#6470)', async () => {
    tree[ROOT] = [
      item({
        name: 'Party.jpg',
        mimeType: 'image/jpeg',
        size: GEOTAGGED_PHOTO.byteLength,
        modifiedTime: '2026-11-16T00:00:00.000Z',
      }),
    ];
    documents.findDriveCopies.mockResolvedValue([
      copy({
        title: 'Party',
        storage_path: 'chapters/ch-1/documents/old/Party.jpg',
        content_type: 'image/jpeg',
      }),
    ]);
    drive.download.mockResolvedValue(GEOTAGGED_PHOTO);

    await service.process(connection(), NOW);

    expect(storage.uploadFile).toHaveBeenCalledWith(
      'documents',
      expect.stringMatching(/\/Party\.jpg$/),
      CLEAN_PHOTO,
      'image/jpeg',
    );
    expect(documents.updateDriveCopy).toHaveBeenCalledWith(
      'doc-1',
      'ch-1',
      expect.objectContaining({ byte_size: CLEAN_PHOTO.byteLength }),
    );
  });

  it('exports a Google Doc as PDF and a Sheet as Excel, filing subfolders as folders', async () => {
    tree[ROOT] = [folder('sub', 'Rush')];
    tree.sub = [
      folder('deep', 'Flyers'),
      item({
        id: 'doc',
        name: 'Plan',
        mimeType: 'application/vnd.google-apps.document',
        size: null,
      }),
    ];
    tree.deep = [
      item({
        id: 'sheet',
        name: 'Budget',
        mimeType: 'application/vnd.google-apps.spreadsheet',
        size: null,
      }),
    ];

    await service.process(connection(), NOW);

    expect(drive.exportAs).toHaveBeenCalledWith(
      'doc',
      'application/pdf',
      expect.any(Number),
    );
    expect(drive.exportAs).toHaveBeenCalledWith(
      'sheet',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      expect.any(Number),
    );
    expect(documents.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Plan',
        folder: 'Chapter files / Rush',
      }),
    );
    expect(documents.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Budget',
        folder: 'Chapter files / Rush / Flyers',
      }),
    );
    expect(folderRows.map((row) => [row.name, row.drive_folder_id])).toEqual([
      ['Chapter files', ROOT],
      ['Chapter files / Rush', 'sub'],
      ['Chapter files / Rush / Flyers', 'deep'],
    ]);
  });

  describe('where a folder sits in Drive (#6598)', () => {
    const places = () =>
      Object.fromEntries(
        folderRows.map((row) => [row.drive_folder_id, row.drive_parent_id]),
      );

    beforeEach(() => {
      tree[ROOT] = [folder('fin', 'Finance'), folder('exec', 'Exec')];
      tree['fin'] = [folder('old', '2025')];
    });

    it('is kept for each new folder, and the connected one has none', async () => {
      await service.process(connection(), NOW);

      expect(places()).toEqual({
        [ROOT]: null,
        fin: ROOT,
        exec: ROOT,
        old: 'fin',
      });
    });

    it('is put right when the folder moved in Drive, with its list kept', async () => {
      await service.process(connection(), NOW);
      const moved = folderRows.find((row) => row.drive_folder_id === 'old')!;
      moved.who_can_see = ['role:treasurer'];
      tree['fin'] = [];
      tree['exec'] = [folder('old', '2025')];

      await service.process(connection(), NOW);

      expect(places()).toMatchObject({ fin: ROOT, old: 'exec' });
      expect(
        folderRows.find((row) => row.drive_folder_id === 'old'),
      ).toMatchObject({
        id: moved.id,
        name: 'Chapter files / Exec / 2025',
        who_can_see: ['role:treasurer'],
      });
    });

    it('is filled in for folders synced before Frapp kept it, and not written again', async () => {
      await service.process(connection(), NOW);
      for (const row of folderRows) row.drive_parent_id = null;

      await service.process(connection(), NOW);

      expect(places()).toMatchObject({ [ROOT]: null, fin: ROOT, old: 'fin' });
      folders.update.mockClear();
      await service.process(connection(), NOW);
      expect(folders.update).not.toHaveBeenCalled();
    });
  });

  // #5185: a folder this chapter's tree holds that another chapter
  // connected first is that chapter's, and is never read into this one.
  it('never reads in a folder another chapter connected first', async () => {
    connections.foldersConnectedElsewhere.mockResolvedValue([
      {
        folder_id: 'theirs',
        created_at: new Date(NOW.getTime() - 1000).toISOString(),
      },
    ]);
    tree[ROOT] = [folder('theirs', 'Their files'), folder('ours', 'Rush')];
    tree.theirs = [item({ id: 'secret', name: 'Minutes.pdf' })];

    await service.process(connection(), NOW);

    expect(connections.foldersConnectedElsewhere).toHaveBeenCalledWith(
      connection().chapter_id,
    );
    expect(drive.listChildren).not.toHaveBeenCalledWith('theirs');
    expect(folderRows.map((row) => row.drive_folder_id)).not.toContain(
      'theirs',
    );
    expect(connections.finishSync).toHaveBeenCalledWith(
      'conn-1',
      'claim-1',
      expect.objectContaining({ folders_elsewhere: 1, folders_left_out: 0 }),
    );
  });

  it('counts a folder another chapter connected later, moved in here since', async () => {
    connections.foldersConnectedElsewhere.mockResolvedValue([
      {
        folder_id: 'moved',
        created_at: new Date(NOW.getTime() + 1000).toISOString(),
      },
      {
        folder_id: 'outside',
        created_at: new Date(NOW.getTime() + 1000).toISOString(),
      },
    ]);
    tree[ROOT] = [folder('moved', 'Their files'), folder('ours', 'Rush')];

    await service.process(connection(), NOW);

    expect(drive.listChildren).toHaveBeenCalledWith('moved');
    expect(connections.finishSync).toHaveBeenCalledWith(
      'conn-1',
      'claim-1',
      expect.objectContaining({ folders_elsewhere: 1 }),
    );
  });

  it('leaves out unsupported types and oversized files', async () => {
    tree[ROOT] = [
      item({ id: 'form', mimeType: 'application/vnd.google-apps.form' }),
      item({ id: 'zip', name: 'x.zip', mimeType: 'application/zip' }),
      item({ id: 'big', size: 26 * 1024 * 1024 }),
    ];

    await service.process(connection(), NOW);

    expect(documents.create).not.toHaveBeenCalled();
    expect(connections.finishSync).toHaveBeenCalledWith(
      'conn-1',
      'claim-1',
      expect.objectContaining({
        synced_count: 0,
        skipped_count: 3,
        folders_left_out: 0,
      }),
    );
  });

  it('leaves a file the chapter added by its own link to the link (#5434)', async () => {
    tree[ROOT] = [item({ id: 'linked' }), item({ id: 'fresh', name: 'b.pdf' })];
    documents.findLinkedDriveFileIds.mockResolvedValue(new Set(['linked']));

    await service.process(connection(), NOW);

    expect(documents.create).toHaveBeenCalledTimes(1);
    expect(documents.create).toHaveBeenCalledWith(
      expect.objectContaining({ drive_file_id: 'fresh' }),
    );
    expect(connections.finishSync).toHaveBeenCalledWith(
      'conn-1',
      'claim-1',
      expect.objectContaining({ synced_count: 1, skipped_count: 0 }),
    );
  });

  it('brings in a file five folders down, in a folder named by its path (#5331)', async () => {
    // Shawn's chapter drive: folders inside folders inside folders.
    tree[ROOT] = [folder('a', 'Rush')];
    tree.a = [folder('b', '2025')];
    tree.b = [folder('c', 'Events')];
    tree.c = [folder('d', 'Flyers')];
    tree.d = [item({ id: 'deep-file', name: 'Bid day.pdf' })];

    await expect(service.process(connection(), NOW)).resolves.toBe('synced');

    expect(documents.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Bid day',
        folder: 'Chapter files / Rush / 2025 / Events / Flyers',
      }),
    );
    expect(connections.finishSync).toHaveBeenCalledWith(
      'conn-1',
      'claim-1',
      expect.objectContaining({ synced_count: 1, folders_left_out: 0 }),
    );
  });

  it('brings in every folder and file, however many and however deep', async () => {
    // Past what a pass used to stop at: 10 levels, 1,000 folders, 5,000 files.
    tree[ROOT] = [
      folder('l1', 'Level 1'),
      ...Array.from({ length: 2400 }, (_, i) => folder(`s${i}`, `Sub ${i}`)),
    ];
    for (let i = 0; i < 2400; i += 1) {
      tree[`s${i}`] = [0, 1, 2].map((n) =>
        item({ id: `s${i}-f${n}`, name: `File ${n}.pdf` }),
      );
    }
    for (let level = 1; level < 30; level += 1) {
      tree[`l${level}`] = [folder(`l${level + 1}`, `Level ${level + 1}`)];
    }
    tree.l30 = [item({ id: 'bottom', name: 'Bottom.pdf' })];

    await expect(service.process(connection(), NOW)).resolves.toBe('synced');

    expect(folderRows).toHaveLength(1 + 2400 + 30);
    expect(documents.create).toHaveBeenCalledWith(
      expect.objectContaining({
        drive_file_id: 'bottom',
        folder: [
          'Chapter files',
          ...Array.from({ length: 30 }, (_, i) => `Level ${i + 1}`),
        ].join(' / '),
      }),
    );
    expect(connections.finishSync).toHaveBeenLastCalledWith(
      'conn-1',
      'claim-1',
      expect.objectContaining({
        synced_count: 2400 * 3 + 1,
        skipped_count: 0,
        folders_left_out: 0,
      }),
    );
  });

  it('reads several folders at once, but never more than eight', async () => {
    tree[ROOT] = Array.from({ length: 40 }, (_, i) =>
      folder(`s${i}`, `Sub ${i}`),
    );
    let open = 0;
    let most = 0;
    drive.listChildren.mockImplementation(async (id: string) => {
      open += 1;
      most = Math.max(most, open);
      await new Promise((resolve) => setImmediate(resolve));
      open -= 1;
      return tree[id] ?? [];
    });

    await service.process(connection(), NOW);

    expect(most).toBe(8);
  });

  it('reads a folder once when it turns up again below itself', async () => {
    tree[ROOT] = [folder('a', 'A')];
    tree.a = [folder('b', 'B'), item({})];
    tree.b = [folder('a', 'A'), folder(ROOT, 'Chapter files'), item({})];

    await expect(service.process(connection(), NOW)).resolves.toBe('synced');

    expect(drive.listChildren).toHaveBeenCalledTimes(3);
    expect(documents.create).toHaveBeenCalledTimes(1);
  });

  it('copies for its copy time, counted from the first copy, and is due again at once behind whoever waits', async () => {
    tree[ROOT] = [
      folder('a', 'A'),
      ...['one', 'two', 'three'].map((id) => item({ id, name: `${id}.pdf` })),
    ];
    drive.listChildren.mockImplementation((id: string) => {
      // Reading the tree alone takes longer than the copy time.
      clock += DRIVE_COPY_TIME_MS;
      return Promise.resolve(tree[id] ?? []);
    });
    drive.download.mockImplementation(() => {
      clock += DRIVE_COPY_TIME_MS / 2;
      return Promise.resolve(new Uint8Array([1]));
    });

    await expect(service.process(connection(), NOW)).resolves.toBe('more');

    expect(drive.download).toHaveBeenCalledTimes(2);
    expect(connections.finishSync).toHaveBeenCalledWith(
      'conn-1',
      'claim-1',
      expect.objectContaining({
        synced_count: 2,
        last_synced_at: NOW.toISOString(),
        sync_due_at: new Date(
          NOW.getTime() + 3 * DRIVE_COPY_TIME_MS,
        ).toISOString(),
      }),
    );
  });

  it('renames and refiles an unchanged copy without downloading it again', async () => {
    tree[ROOT] = [folder('sub', 'Minutes')];
    tree.sub = [item({ name: 'Bylaws 2026.pdf' })];
    documents.findDriveCopies.mockResolvedValue([copy({})]);

    await service.process(connection(), NOW);

    expect(drive.download).not.toHaveBeenCalled();
    expect(documents.updateDriveCopy).toHaveBeenCalledWith('doc-1', 'ch-1', {
      title: 'Bylaws 2026',
      folder: 'Chapter files / Minutes',
      drive_held_folder_id: null,
      drive_url: 'https://drive.google.com/file/d/f1/view',
    });
  });

  it('leaves an unchanged copy alone, whichever way the time is written', async () => {
    tree[ROOT] = [item({})];
    folderRows = [
      frappFolder({ id: 'top', name: 'Chapter files', drive_folder_id: ROOT }),
    ];
    documents.findDriveCopies.mockResolvedValue([
      copy({ folder: 'Chapter files' }),
    ]);

    await service.process(connection(), NOW);

    expect(drive.download).not.toHaveBeenCalled();
    expect(documents.updateDriveCopy).not.toHaveBeenCalled();
    expect(storage.uploadFile).not.toHaveBeenCalled();
  });

  it('keeps copies it could not reach when the tree is read only in part', async () => {
    tree[ROOT] = [folder('gone', 'Old minutes')];
    drive.listChildren.mockImplementation((id: string) =>
      id === 'gone'
        ? Promise.reject(new GoogleDriveApiError('not_found', 404, 'notFound'))
        : Promise.resolve(tree[id] ?? []),
    );
    folderRows = [
      frappFolder({ id: 'old', name: 'Old minutes', drive_folder_id: 'gone' }),
    ];
    documents.findDriveCopies.mockResolvedValue([
      copy({ folder: 'Old minutes' }),
    ]);

    await expect(service.process(connection(), NOW)).resolves.toBe('synced');

    expect(documents.deleteMany).not.toHaveBeenCalled();
    expect(folders.deleteMovingDocuments).not.toHaveBeenCalled();
    expect(connections.finishSync).toHaveBeenCalledWith(
      'conn-1',
      'claim-1',
      expect.objectContaining({ status: 'active', folders_left_out: 1 }),
    );
  });

  it('replaces a changed copy in place, keeping its row, and drops the old file', async () => {
    tree[ROOT] = [item({ modifiedTime: '2026-11-16T00:00:00.000Z' })];
    documents.findDriveCopies.mockResolvedValue([copy({})]);

    await service.process(connection(), NOW);

    expect(documents.create).not.toHaveBeenCalled();
    expect(documents.updateDriveCopy).toHaveBeenCalledWith(
      'doc-1',
      'ch-1',
      expect.objectContaining({
        drive_modified_at: '2026-11-16T00:00:00.000Z',
        byte_size: 3,
      }),
    );
    expect(storage.deleteFiles).toHaveBeenCalledWith(
      'documents',
      documentObjectPaths('chapters/ch-1/documents/old/Bylaws.pdf'),
    );
  });

  it('removes copies of files that left the folder', async () => {
    documents.findDriveCopies.mockResolvedValue([copy({})]);

    await service.process(connection(), NOW);

    expect(documents.deleteMany).toHaveBeenCalledWith(['doc-1'], 'ch-1');
    expect(storage.deleteFiles).toHaveBeenCalledWith(
      'documents',
      documentObjectPaths('chapters/ch-1/documents/old/Bylaws.pdf'),
    );
  });

  const refused = () =>
    new GoogleDriveApiError('forbidden', 403, 'cannotDownloadFile');

  it('tries only so many refused files a pass, without asking for another pass at once', async () => {
    tree[ROOT] = Array.from({ length: DRIVE_REFUSALS_MAX + 2 }, (_, i) =>
      item({ id: `bad${i}`, name: `A ${i}.pdf` }),
    );
    drive.download.mockRejectedValue(refused());

    await expect(service.process(connection(), NOW)).resolves.toBe('synced');

    expect(drive.download).toHaveBeenCalledTimes(DRIVE_REFUSALS_MAX);
    expect(connections.finishSync).toHaveBeenCalledWith(
      'conn-1',
      'claim-1',
      expect.objectContaining({ skipped_count: DRIVE_REFUSALS_MAX + 2 }),
    );
  });

  it('goes on at once after its refused files while there are readable ones to bring in', async () => {
    tree[ROOT] = Array.from({ length: DRIVE_REFUSALS_MAX * 2 }, (_, i) =>
      item({ id: `f${i}`, name: `A ${i}.pdf` }),
    );
    let asked = 0;
    drive.download.mockImplementation(() => {
      asked += 1;
      return asked === 1
        ? Promise.resolve(new Uint8Array([1]))
        : Promise.reject(refused());
    });

    await expect(service.process(connection(), NOW)).resolves.toBe('more');
  });

  it('leaves one file Google keeps failing on for the next pass, and brings in the rest', async () => {
    tree[ROOT] = [
      item({ id: 'broken', modifiedTime: '2026-11-16T00:00:00.000Z' }),
      ...Array.from({ length: 5 }, (_, i) => item({ id: `ok${i}` })),
    ];
    documents.findDriveCopies.mockResolvedValue([
      copy({ id: 'kept', drive_file_id: 'broken', folder: 'Chapter files' }),
    ]);
    drive.download.mockImplementation((id: string) =>
      id === 'broken'
        ? Promise.reject(new GoogleDriveApiError('failed', 500, 'backendError'))
        : Promise.resolve(new Uint8Array([1])),
    );

    await expect(service.process(connection(), NOW)).resolves.toBe('synced');

    expect(documents.create).toHaveBeenCalledTimes(5);
    expect(documents.deleteMany).not.toHaveBeenCalled();
    expect(connections.finishSync).toHaveBeenCalledWith(
      'conn-1',
      'claim-1',
      expect.objectContaining({ synced_count: 6, skipped_count: 0 }),
    );
  });

  it('asks for each file once when Google fails on one after another, rather than waiting on every one', async () => {
    tree[ROOT] = Array.from({ length: 9 }, (_, i) => item({ id: `f${i}` }));
    drive.download.mockRejectedValue(
      new GoogleDriveApiError('failed', 503, 'backendError'),
    );

    await expect(service.process(connection(), NOW)).resolves.toBe('synced');

    expect(new Set(drive.download.mock.calls.map(([id]) => id)).size).toBe(9);
    // Three with every wait, then six with none.
    expect(drive.download).toHaveBeenCalledTimes(3 * 6 + 6);
    expect(connections.finishSync).toHaveBeenCalledWith(
      'conn-1',
      'claim-1',
      expect.objectContaining({
        last_error: 'backendError',
        synced_count: 0,
        skipped_count: 9,
      }),
    );
  });

  it('still finishes, and removes what left Drive, when the only files left to copy are ones Google fails on', async () => {
    tree[ROOT] = [
      item({ id: 'in' }),
      ...Array.from({ length: 5 }, (_, i) => item({ id: `broken${i}` })),
    ];
    folderRows = [
      frappFolder({ id: 'top', name: 'Chapter files', drive_folder_id: ROOT }),
      frappFolder({
        id: 'gone',
        name: 'Chapter files / Old',
        drive_folder_id: 'left',
      }),
    ];
    documents.findDriveCopies.mockResolvedValue([
      copy({ id: 'doc-in', drive_file_id: 'in', folder: 'Chapter files' }),
      copy({ id: 'doc-gone', drive_file_id: 'left-too' }),
    ]);
    drive.download.mockRejectedValue(
      new GoogleDriveApiError('failed', 500, 'backendError'),
    );

    await expect(service.process(connection(), NOW)).resolves.toBe('synced');

    expect(documents.deleteMany).toHaveBeenCalledWith(['doc-gone'], 'ch-1');
    expect(folders.deleteMovingDocuments).toHaveBeenCalledWith('gone', 'ch-1');
    expect(connections.finishSync).toHaveBeenCalledWith(
      'conn-1',
      'claim-1',
      expect.objectContaining({
        last_synced_at: NOW.toISOString(),
        synced_count: 1,
        skipped_count: 5,
      }),
    );
  });

  it('skips a file Google refuses or that grew past the limit, and drops its stale copy', async () => {
    tree[ROOT] = [item({ modifiedTime: '2026-11-16T00:00:00.000Z' })];
    documents.findDriveCopies.mockResolvedValue([copy({})]);
    drive.download.mockRejectedValue(
      new GoogleDriveApiError('too_large', null, 'over_limit'),
    );

    await service.process(connection(), NOW);

    expect(documents.deleteMany).toHaveBeenCalledWith(['doc-1'], 'ch-1');
    expect(connections.finishSync).toHaveBeenCalledWith(
      'conn-1',
      'claim-1',
      expect.objectContaining({ synced_count: 0, skipped_count: 1 }),
    );
  });

  it('marks the folder no_access when it is no longer shared, keeping copies', async () => {
    drive.getItem.mockRejectedValue(
      new GoogleDriveApiError('not_found', 404, 'notFound'),
    );
    documents.findDriveCopies.mockResolvedValue([copy({})]);

    await expect(service.process(connection(), NOW)).resolves.toBe('no_access');

    expect(connections.finishSync).toHaveBeenCalledWith('conn-1', 'claim-1', {
      status: 'no_access',
      last_error: 'no_access',
    });
    expect(documents.deleteMany).not.toHaveBeenCalled();
  });

  it('tries a call Google slowed down or dropped again before it gives up on the pass', async () => {
    tree[ROOT] = [item({})];
    drive.getItem.mockRejectedValueOnce(
      new GoogleDriveApiError('failed', null, 'timeout'),
    );
    drive.listChildren
      .mockRejectedValueOnce(
        new GoogleDriveApiError('rate_limited', 403, 'userRateLimitExceeded'),
      )
      .mockRejectedValueOnce(
        new GoogleDriveApiError('failed', 503, 'backendError'),
      );
    drive.download.mockRejectedValueOnce(
      new GoogleDriveApiError('failed', null, 'network'),
    );

    await expect(service.process(connection(), NOW)).resolves.toBe('synced');

    expect(documents.create).toHaveBeenCalledTimes(1);
    // Longer before each further try of the same call.
    expect(waits.map((ms) => Math.floor(Math.log2(ms / 1000)))).toEqual([
      0, 0, 1, 0,
    ]);
  });

  it('does not try again what Google will answer the same way', async () => {
    drive.listChildren.mockRejectedValue(
      new GoogleDriveApiError('failed', 400, 'invalid'),
    );

    await expect(service.process(connection(), NOW)).rejects.toThrow('invalid');

    expect(drive.listChildren).toHaveBeenCalledTimes(1);
  });

  it('backs off five minutes on a rate limit that stays', async () => {
    drive.listChildren.mockRejectedValue(
      new GoogleDriveApiError('rate_limited', 429, 'rateLimitExceeded'),
    );

    await expect(service.process(connection(), NOW)).resolves.toBe(
      'rate_limited',
    );
    expect(connections.finishSync).toHaveBeenCalledWith('conn-1', 'claim-1', {
      last_error: 'rate_limited',
      sync_due_at: '2026-11-16T15:05:00.000Z',
    });
    expect(drive.listChildren).toHaveBeenCalledTimes(6);
  });

  it('tries again in five minutes and rethrows when something else breaks', async () => {
    documents.findDriveCopies.mockRejectedValue(new Error('db down'));

    await expect(service.process(connection(), NOW)).rejects.toThrow('db down');
    expect(connections.finishSync).toHaveBeenCalledWith('conn-1', 'claim-1', {
      last_error: 'failed',
      sync_due_at: '2026-11-16T15:05:00.000Z',
    });
  });

  it('releases a disconnecting row whose cleanup broke, for the next tick', async () => {
    documents.findDriveCopies.mockRejectedValue(new Error('db down'));

    await expect(
      service.process(connection({ status: 'disconnecting' }), NOW),
    ).rejects.toThrow('db down');
    expect(connections.releaseLease).toHaveBeenCalledWith('conn-1', 'claim-1');
    expect(connections.delete).not.toHaveBeenCalled();
  });

  it('removes every copy and synced folder, then the connection, once disconnected', async () => {
    folderRows = [
      frappFolder({ id: 'top', name: 'Chapter files', drive_folder_id: ROOT }),
      frappFolder({ id: 'mine', name: 'Rush' }),
    ];
    documents.findDriveCopies.mockResolvedValue([
      copy({}),
      copy({ id: 'doc-2', storage_path: 'p2', drive_file_id: 'f2' }),
    ]);

    await expect(
      service.process(connection({ status: 'disconnecting' }), NOW),
    ).resolves.toBe('disconnected');

    expect(drive.getItem).not.toHaveBeenCalled();
    expect(documents.deleteMany).toHaveBeenCalledWith(
      ['doc-1', 'doc-2'],
      'ch-1',
    );
    expect(storage.deleteFiles).toHaveBeenCalledWith('documents', [
      ...documentObjectPaths('chapters/ch-1/documents/old/Bylaws.pdf'),
      ...documentObjectPaths('p2'),
    ]);
    expect(folders.deleteMovingDocuments).toHaveBeenCalledTimes(1);
    expect(folders.deleteMovingDocuments).toHaveBeenCalledWith('top', 'ch-1');
    expect(connections.delete).toHaveBeenCalledWith('conn-1');
  });

  it('removes copies a hundred at a time, each batch’s files after its rows', async () => {
    documents.findDriveCopies.mockResolvedValue(
      Array.from({ length: 250 }, (_, i) =>
        copy({ id: `doc-${i}`, drive_file_id: `f${i}`, storage_path: `p${i}` }),
      ),
    );

    await service.process(connection(), NOW);

    expect(
      documents.deleteMany.mock.calls.map(([ids]) => [ids.length, ids[0]]),
    ).toEqual([
      [100, 'doc-0'],
      [100, 'doc-100'],
      [50, 'doc-200'],
    ]);
    const rows = documents.deleteMany.mock.invocationCallOrder;
    const files = storage.deleteFiles.mock.invocationCallOrder;
    expect(rows[0]).toBeLessThan(files[0]);
    expect(files[0]).toBeLessThan(rows[1]);
  });

  describe('its lease', () => {
    /** A call that stays open until the test lets it go; `after` go through. */
    const hold = (mocked: unknown, after = 0) => {
      const call = mocked as jest.Mock;
      const answer = call.getMockImplementation() as (
        ...args: unknown[]
      ) => unknown;
      let finish = () => {};
      let started = () => {};
      const open = new Promise<void>((resolve) => {
        started = resolve;
      });
      let calls = 0;
      call.mockImplementation((...args: unknown[]) => {
        calls += 1;
        if (calls <= after) return answer(...args);
        return new Promise((resolve) => {
          finish = () => resolve(answer(...args));
          started();
        });
      });
      return { open, finish: () => finish() };
    };

    beforeEach(() => {
      jest.useFakeTimers({ now: NOW });
      Object.assign(service, { clock: () => Date.now() });
      tree[ROOT] = [item({ id: 'one' }), item({ id: 'two', name: 'Two.pdf' })];
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it('is renewed every minute for as long as the pass runs', async () => {
      const download = hold(drive.download);
      const pass = service.process(connection(), NOW);
      await download.open;
      await jest.advanceTimersByTimeAsync(20 * 60 * 1000);

      expect(connections.renewLease).toHaveBeenCalledTimes(20);
      expect(connections.renewLease).toHaveBeenLastCalledWith(
        'conn-1',
        'claim-1',
        new Date(NOW.getTime() + 20 * 60 * 1000 + DRIVE_LEASE_MS),
        { synced_count: 0 },
      );

      await service.onModuleDestroy();
      download.finish();
      await expect(pass).resolves.toBe('stopped');
      await jest.advanceTimersByTimeAsync(20 * 60 * 1000);
      expect(connections.renewLease).toHaveBeenCalledTimes(20);
    });

    it('says with each renewal, and when given back, how many files are in', async () => {
      const second = hold(drive.download, 1);
      const pass = service.process(connection(), NOW);
      await second.open;
      await jest.advanceTimersByTimeAsync(60 * 1000);

      expect(connections.renewLease).toHaveBeenCalledWith(
        'conn-1',
        'claim-1',
        expect.any(Date),
        { synced_count: 1 },
      );

      await service.onModuleDestroy();
      expect(connections.finishSync).toHaveBeenCalledWith(
        'conn-1',
        'claim-1',
        expect.objectContaining({ synced_count: 1 }),
      );
      second.finish();
      await expect(pass).resolves.toBe('stopped');
    });

    it('is kept by a cleanup though the connection is disconnecting', async () => {
      documents.findDriveCopies.mockResolvedValue([copy({})]);
      const removal = hold(documents.deleteMany);
      const pass = service.process(
        connection({ status: 'disconnecting' }),
        NOW,
      );
      await removal.open;
      await jest.advanceTimersByTimeAsync(60 * 1000);

      expect(connections.renewLease).toHaveBeenCalledWith(
        'conn-1',
        'claim-1',
        expect.any(Date),
        null,
      );
      removal.finish();
      await expect(pass).resolves.toBe('disconnected');
    });

    // A renewal is refused once an officer disconnects, or once another
    // server has the connection: whatever the pass is in the middle of is its
    // last, and the connection is let go for whoever is next.
    it.each<[string, () => unknown]>([
      [
        'reading the folders',
        () => {
          tree[ROOT] = [folder('a', 'A')];
          return drive.listChildren;
        },
      ],
      [
        'making folders',
        () => {
          tree[ROOT] = [folder('a', 'A'), folder('b', 'B')];
          return folders.createSyncedInside;
        },
      ],
      [
        'refiling copies',
        () => {
          documents.findDriveCopies.mockResolvedValue([
            copy({ id: 'c1', drive_file_id: 'one' }),
            copy({ id: 'c2', drive_file_id: 'two' }),
          ]);
          return documents.updateDriveCopy;
        },
      ],
      [
        'removing copies',
        () => {
          documents.findDriveCopies.mockResolvedValue(
            Array.from({ length: 150 }, (_, i) =>
              copy({ id: `c${i}`, drive_file_id: `gone${i}` }),
            ),
          );
          return documents.deleteMany;
        },
      ],
      ['copying', () => documents.create],
      [
        'removing folders',
        () => {
          tree[ROOT] = [];
          folderRows = ['x', 'y'].map((id) =>
            frappFolder({ id, name: id, drive_folder_id: `gone-${id}` }),
          );
          return folders.deleteMovingDocuments;
        },
      ],
    ])('once lost stops a pass that is %s', async (_, prepare) => {
      const call = prepare();
      const held = hold(call);
      connections.renewLease.mockResolvedValue(false);
      const pass = service.process(connection(), NOW);
      await held.open;
      const before = drive.download.mock.calls.length;
      await jest.advanceTimersByTimeAsync(60 * 1000);
      held.finish();

      await expect(pass).resolves.toBe('stopped');
      expect(call).toHaveBeenCalledTimes(1);
      expect(drive.download).toHaveBeenCalledTimes(before);
      expect(connections.finishSync).not.toHaveBeenCalled();
      expect(connections.releaseLease).toHaveBeenCalledWith(
        'conn-1',
        'claim-1',
      );
    });

    it('once lost stops the pass, with nothing more filed or written', async () => {
      const download = hold(drive.download);
      connections.renewLease.mockResolvedValue(false);
      const pass = service.process(connection(), NOW);
      await download.open;
      await jest.advanceTimersByTimeAsync(60 * 1000);
      download.finish();

      await expect(pass).resolves.toBe('stopped');
      expect(storage.uploadFile).not.toHaveBeenCalled();
      expect(documents.create).not.toHaveBeenCalled();
      expect(connections.finishSync).not.toHaveBeenCalled();
    });

    it('is given back when the server stops, so the next one goes on at once', async () => {
      const download = hold(drive.download);
      const pass = service.process(connection(), NOW);
      await download.open;
      await jest.advanceTimersByTimeAsync(30 * 1000);

      await service.onModuleDestroy();

      expect(connections.finishSync).toHaveBeenCalledTimes(1);
      expect(connections.finishSync).toHaveBeenCalledWith('conn-1', 'claim-1', {
        synced_count: 0,
        sync_due_at: new Date(NOW.getTime() + 30 * 1000).toISOString(),
      });
      download.finish();
      await expect(pass).resolves.toBe('stopped');
      expect(documents.create).not.toHaveBeenCalled();
      expect(connections.finishSync).toHaveBeenCalledTimes(1);
    });

    it('is given back when it was claimed as the server began to stop', async () => {
      await service.onModuleDestroy();

      await expect(service.process(connection(), NOW)).resolves.toBe('stopped');

      expect(drive.getItem).not.toHaveBeenCalled();
      expect(connections.finishSync).toHaveBeenCalledWith('conn-1', 'claim-1', {
        sync_due_at: NOW.toISOString(),
      });
    });
  });

  // #5220: who can see a copy survives what happens to it in Drive.
  describe('who can see', () => {
    const EXEC = ['tier:exec'];

    it('starts the top folder with the connection list and each new subfolder with its parent list', async () => {
      tree[ROOT] = [folder('sub', 'Exec')];
      tree.sub = [folder('deep', 'Budget')];

      await service.process(connection({ who_can_see: EXEC }), NOW);

      expect(folderRows.map((row) => [row.name, row.who_can_see])).toEqual([
        ['Chapter files', EXEC],
        ['Chapter files / Exec', EXEC],
        ['Chapter files / Exec / Budget', EXEC],
      ]);
    });

    it('starts a new subfolder with its parent folder list, not the connection list', async () => {
      tree[ROOT] = [folder('sub', 'Exec')];
      tree.sub = [folder('deep', 'Minutes')];
      folderRows = [
        frappFolder({
          id: 'top',
          name: 'Chapter files',
          drive_folder_id: ROOT,
        }),
        frappFolder({
          id: 'exec',
          name: 'Chapter files / Exec',
          drive_folder_id: 'sub',
          who_can_see: EXEC,
          // #6449: and with its levels, so whoever edits or manages a
          // folder does the same in one Drive adds under it.
          can_edit: ['role:r-scribe'],
          can_manage: ['role:r-vp'],
        }),
      ];

      await service.process(connection(), NOW);

      expect(byName('Chapter files / Exec / Minutes')).toMatchObject({
        who_can_see: EXEC,
        can_edit: ['role:r-scribe'],
        can_manage: ['role:r-vp'],
      });
    });

    it('starts a subfolder with its parent list as it is by then, when an officer closed it during the pass', async () => {
      tree[ROOT] = [folder('sub', 'Exec'), folder('other', 'Rush')];
      tree.sub = [folder('deep', 'Bids')];
      const make = folders.createSyncedInside.getMockImplementation()!;
      folders.createSyncedInside.mockImplementation(async (...args) => {
        const row = await make(...args);
        const exec = byName('Chapter files / Exec');
        if (exec) exec.who_can_see = EXEC;
        return row;
      });

      await service.process(connection(), NOW);

      expect(byName('Chapter files / Exec / Bids')?.who_can_see).toEqual(EXEC);
      expect(byName('Chapter files / Rush')?.who_can_see).toBeNull();
    });

    it('renames the same folder when Drive renames it, keeping its list', async () => {
      tree[ROOT] = [folder('sub', 'Exec Board')];
      tree.sub = [item({})];
      folderRows = [
        frappFolder({
          id: 'top',
          name: 'Chapter files',
          drive_folder_id: ROOT,
        }),
        frappFolder({
          id: 'exec',
          name: 'Chapter files / Exec',
          drive_folder_id: 'sub',
          who_can_see: EXEC,
        }),
      ];
      // The rename re-files the copy in the database; the pass reads it after.
      documents.findDriveCopies.mockImplementation(() =>
        Promise.resolve([
          copy({
            folder: byName('Chapter files / Exec Board')
              ? 'Chapter files / Exec Board'
              : 'Chapter files / Exec',
          }),
        ]),
      );

      await service.process(connection(), NOW);

      expect(folders.rename).toHaveBeenCalledWith(
        'exec',
        'ch-1',
        'Chapter files / Exec Board',
      );
      expect(folders.create).not.toHaveBeenCalled();
      expect(byName('Chapter files / Exec Board')?.who_can_see).toEqual(EXEC);
      expect(documents.updateDriveCopy).not.toHaveBeenCalled();
    });

    it('keeps a synced folder under its old name when a rename races for a taken name', async () => {
      tree[ROOT] = [folder('sub', 'Exec Board'), item({})];
      folderRows = [
        frappFolder({
          id: 'top',
          name: 'Chapter files',
          drive_folder_id: ROOT,
        }),
        frappFolder({
          id: 'exec',
          name: 'Chapter files / Exec',
          drive_folder_id: 'sub',
          who_can_see: EXEC,
        }),
      ];
      folders.rename.mockRejectedValueOnce({ code: '23505' });

      await expect(service.process(connection(), NOW)).resolves.toBe('synced');

      expect(byName('Chapter files / Exec')?.who_can_see).toEqual(EXEC);
      expect(documents.create).toHaveBeenCalledWith(
        expect.objectContaining({ folder: 'Chapter files' }),
      );
    });

    it('numbers a synced folder whose name another folder already has', async () => {
      folderRows = [frappFolder({ id: 'mine', name: 'Chapter files' })];
      tree[ROOT] = [item({})];

      await service.process(connection(), NOW);

      expect(documents.create).toHaveBeenCalledWith(
        expect.objectContaining({ folder: 'Chapter files (2)' }),
      );
      expect(byName('Chapter files')?.drive_folder_id).toBeNull();
    });

    it('holds a copy Drive moved into a folder more people may see, and says where Drive put it', async () => {
      tree[ROOT] = [folder('sub', 'Exec'), item({})];
      folderRows = [
        frappFolder({
          id: 'top',
          name: 'Chapter files',
          drive_folder_id: ROOT,
        }),
        frappFolder({
          id: 'exec',
          name: 'Chapter files / Exec',
          drive_folder_id: 'sub',
          who_can_see: EXEC,
        }),
      ];
      documents.findDriveCopies.mockResolvedValue([
        copy({ folder: 'Chapter files / Exec' }),
      ]);

      await service.process(connection(), NOW);

      expect(documents.updateDriveCopy).toHaveBeenCalledWith('doc-1', 'ch-1', {
        title: 'Bylaws',
        folder: 'Chapter files / Exec',
        drive_held_folder_id: 'top',
        drive_url: 'https://drive.google.com/file/d/f1/view',
      });
    });

    it('moves a copy Drive moved into a folder no more people see, and lets go of a hold once Drive agrees', async () => {
      tree[ROOT] = [folder('sub', 'Exec')];
      tree.sub = [item({}), item({ id: 'f2', name: 'Dues.pdf' })];
      folderRows = [
        frappFolder({
          id: 'top',
          name: 'Chapter files',
          drive_folder_id: ROOT,
        }),
        frappFolder({
          id: 'exec',
          name: 'Chapter files / Exec',
          drive_folder_id: 'sub',
          who_can_see: EXEC,
        }),
      ];
      documents.findDriveCopies.mockResolvedValue([
        copy({ folder: 'Chapter files' }),
        copy({
          id: 'doc-2',
          drive_file_id: 'f2',
          title: 'Dues',
          folder: 'Chapter files / Exec',
          drive_held_folder_id: 'top',
        }),
      ]);

      await service.process(connection(), NOW);

      expect(documents.updateDriveCopy).toHaveBeenCalledWith(
        'doc-1',
        'ch-1',
        expect.objectContaining({
          folder: 'Chapter files / Exec',
          drive_held_folder_id: null,
        }),
      );
      expect(documents.updateDriveCopy).toHaveBeenCalledWith(
        'doc-2',
        'ch-1',
        expect.objectContaining({
          folder: 'Chapter files / Exec',
          drive_held_folder_id: null,
        }),
      );
    });

    it('holds a changed copy too, when its new place is wider', async () => {
      tree[ROOT] = [
        folder('sub', 'Exec'),
        item({ modifiedTime: '2026-11-16T00:00:00.000Z' }),
      ];
      folderRows = [
        frappFolder({
          id: 'top',
          name: 'Chapter files',
          drive_folder_id: ROOT,
        }),
        frappFolder({
          id: 'exec',
          name: 'Chapter files / Exec',
          drive_folder_id: 'sub',
          who_can_see: EXEC,
        }),
      ];
      documents.findDriveCopies.mockResolvedValue([
        copy({ folder: 'Chapter files / Exec' }),
      ]);

      await service.process(connection(), NOW);

      expect(documents.updateDriveCopy).toHaveBeenCalledWith(
        'doc-1',
        'ch-1',
        expect.objectContaining({
          folder: 'Chapter files / Exec',
          drive_held_folder_id: 'top',
        }),
      );
    });

    it('deletes a synced folder Drive no longer has, once a full read shows it gone', async () => {
      tree[ROOT] = [];
      folderRows = [
        frappFolder({
          id: 'top',
          name: 'Chapter files',
          drive_folder_id: ROOT,
        }),
        frappFolder({
          id: 'old',
          name: 'Chapter files / Old',
          drive_folder_id: 'old-id',
        }),
        frappFolder({ id: 'mine', name: 'Rush' }),
      ];

      await service.process(connection(), NOW);

      expect(folders.deleteMovingDocuments).toHaveBeenCalledTimes(1);
      expect(folders.deleteMovingDocuments).toHaveBeenCalledWith('old', 'ch-1');
    });

    it('keeps a synced folder it did not see when the read was only in part', async () => {
      tree[ROOT] = [folder('bad', 'Unreadable')];
      drive.listChildren.mockImplementation((id: string) =>
        id === 'bad'
          ? Promise.reject(
              new GoogleDriveApiError('not_found', 404, 'notFound'),
            )
          : Promise.resolve(tree[id] ?? []),
      );
      folderRows = [
        frappFolder({
          id: 'top',
          name: 'Chapter files',
          drive_folder_id: ROOT,
        }),
        frappFolder({
          id: 'old',
          name: 'Chapter files / Old',
          drive_folder_id: 'old-id',
          who_can_see: EXEC,
        }),
      ];

      await service.process(connection(), NOW);

      expect(folders.deleteMovingDocuments).not.toHaveBeenCalled();
      // And none is made for the one Google wouldn't open: it would look
      // empty.
      expect(folderRows.map((row) => row.id)).toEqual(['top', 'old']);
    });
  });

  it('refuses a connection whose id now names a file', async () => {
    drive.getItem.mockResolvedValue(item({ id: ROOT }));

    await expect(service.process(connection(), NOW)).resolves.toBe('no_access');
  });
});

describe('folderPath', () => {
  /** Short of the longest a folder's name may be, for a " (2)". */
  const SHORTENED = DOCUMENT_FOLDER_NAME_MAX - 5;

  it('joins its parent and its own name when that fits', () => {
    expect(
      folderPath('Chapter files / Rush', ['Chapter files', 'Rush', 'Flyers']),
    ).toBe('Chapter files / Rush / Flyers');
    expect(folderPath(null, ['Chapter files'])).toBe('Chapter files');
    // A parent numbered for a clash keeps its number below it.
    expect(folderPath('Rush (2)', ['Rush', 'Flyers'])).toBe(
      'Rush (2) / Flyers',
    );
  });

  it('names a real chapter drive’s deep folder whole', () => {
    // 27 letters a level, ten levels: what 100 characters used to cut to "…".
    const path = Array.from(
      { length: 10 },
      (_, i) => `Recruitment week planning ${i}`,
    );
    expect(folderPath(path.slice(0, -1).join(' / '), path)).toBe(
      path.join(' / '),
    );
  });

  it('keeps the first folder and the last ones that fit when a path is too long', () => {
    const long = (letter: string) => letter.repeat(195);
    const path = [
      'Town chapter files',
      long('A'),
      long('B'),
      long('C'),
      'Flyers and posters',
    ];
    const name = folderPath(path.slice(0, 4).join(' / '), path);

    expect(name.length).toBeLessThanOrEqual(SHORTENED);
    expect(name).toBe(
      `Town chapter files / … / ${long('B')} / ${long('C')} / Flyers and posters`,
    );
    // A child of a shortened folder shortens the same way, with one "…".
    const child = folderPath(name, [...path, long('D')]);
    expect(child.length).toBeLessThanOrEqual(SHORTENED);
    expect(child.startsWith('Town chapter files / … / ')).toBe(true);
    expect(child.endsWith(` / ${long('D')}`)).toBe(true);
    expect(child.match(/…/g)).toHaveLength(1);
  });

  it('shortens a long first folder rather than drop it, and never doubles the "…"', () => {
    const root = 'A'.repeat(200);
    const names = ['B', 'C'].map((letter) => letter.repeat(200));
    expect(folderPath(null, [root])).toBe(root);
    const child = folderPath(root, [root, names[0]]);
    expect(child).toBe(`${root} / ${names[0]}`);
    // Everything fits once the first folder's own name gives way.
    const grandchild = folderPath(child, [root, ...names]);
    expect(grandchild).toBe(`${'A'.repeat(40)} / ${names.join(' / ')}`);
    const next = folderPath(grandchild, [root, ...names, 'D'.repeat(200)]);
    expect(next).toBe(
      `${'A'.repeat(40)} / … / ${names[1]} / ${'D'.repeat(200)}`,
    );
  });

  it('never splits a Drive name that holds " / "', () => {
    const path = [
      'Chapter files',
      'X'.repeat(200),
      'Y'.repeat(200),
      'Z'.repeat(180),
      'Fall / Spring rush',
    ];
    expect(folderPath(path.slice(0, -1).join(' / '), path)).toBe(
      ['Chapter files', '…', path[2], path[3], path[4]].join(' / '),
    );
  });
});

describe('planFile', () => {
  it('keeps a stored file’s name as its filename and drops the extension from its title', () => {
    expect(
      planFile(
        item({
          name: '  Rush   Plan.docx ',
          mimeType:
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
        ROOT,
      ),
    ).toMatchObject({ title: 'Rush Plan', filename: 'Rush Plan.docx' });
  });

  it('exports Slides as PDF', () => {
    expect(
      planFile(
        item({
          name: 'Deck',
          mimeType: 'application/vnd.google-apps.presentation',
          size: null,
        }),
        'rush',
      ),
    ).toMatchObject({
      filename: 'Deck.pdf',
      contentType: 'application/pdf',
      exportMime: 'application/pdf',
      folderDriveId: 'rush',
    });
  });

  it('leaves out shortcuts and nameless files', () => {
    expect(
      planFile(
        item({ mimeType: 'application/vnd.google-apps.shortcut' }),
        ROOT,
      ),
    ).toBeNull();
    expect(planFile(item({ name: '   ' }), ROOT)).toBeNull();
  });
});
