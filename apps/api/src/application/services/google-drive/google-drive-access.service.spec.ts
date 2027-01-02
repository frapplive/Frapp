import {
  GoogleDriveApiError,
  type GoogleDriveAccessEntry,
  type GoogleDriveFolderAccess,
  type GoogleDriveRole,
  type IGoogleDriveApi,
} from '#domain/adapters/google-drive.interface';
import type { ChapterDocument } from '#domain/entities/chapter-document.entity';
import type { ChapterDriveConnection } from '#domain/entities/chapter-drive-connection.entity';
import type {
  ChapterDriveAccess,
  ChapterDriveAccessAccount,
  ChapterDriveAccessFolder,
} from '#domain/entities/chapter-drive-access.entity';
import {
  ConflictError,
  DomainError,
  NotAllowedError,
  NotFoundError,
  UnavailableError,
} from '#domain/errors/domain-error';
import type { IChapterDocumentRepository } from '#domain/repositories/chapter-document.repository.interface';
import type { IChapterDriveAccessRepository } from '#domain/repositories/chapter-drive-access.repository.interface';
import type { IChapterDriveRepository } from '#domain/repositories/chapter-drive.repository.interface';
import type { DriveReviewSeer } from '#domain/utils/drive-access-review';
import {
  createAuditLogServiceMock,
  type AuditLogServiceMock,
} from '#test/helpers/audit-log.mock';
import { googleDriveApi } from '#test/helpers/google-drive-api.stub';
import type { GoogleDriveAccessSweepService } from '../../workers/google-drive-access-sweep.service';
import type { ChapterAuditLogService } from '../chapter-audit-log.service';
import type {
  DriveAccessInputs,
  GoogleDriveAccessInputsService,
} from './google-drive-access-inputs.service';
import { GoogleDriveAccessService } from './google-drive-access.service';

const NOW = new Date('2027-01-02T12:00:00.000Z');
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const ago = (ms: number) => new Date(NOW.getTime() - ms).toISOString();

const ROW: ChapterDriveAccess = {
  chapter_id: 'ch-1',
  folder_id: 'top',
  state: 'review',
  requested_by: 'pres',
  revision: 3,
  due_at: null,
  check_due_at: ago(-20 * HOUR),
  read_since: ago(5 * MINUTE),
  lease_until: null,
  lease_token: null,
  folders_total: 2,
  folders_left: 0,
  checked_at: ago(5 * MINUTE),
  problem: null,
  problem_folder_id: null,
  problem_since: null,
  created_at: ago(5 * MINUTE),
};
const CONNECTION = {
  id: 'conn-1',
  chapter_id: 'ch-1',
  folder_id: 'top',
  status: 'active',
  last_synced_at: ago(HOUR),
  folders_left_out: 0,
  folders_elsewhere: 0,
} as ChapterDriveConnection;

const entry = (
  address: string,
  role: GoogleDriveRole,
): GoogleDriveAccessEntry => ({
  id: `id-${address}`,
  type: 'user',
  role,
  address,
  inherited: false,
});
const KEEPERS = [
  entry('chapter@drive.test', 'owner'),
  entry('frapp@drive.test', 'writer'),
];
const OPEN: GoogleDriveFolderAccess = {
  limited: false,
  canShare: true,
  canLimit: true,
  inSharedDrive: false,
  trashed: false,
  entries: KEEPERS,
};

const seer = (
  userId: string,
  email: string | null,
  roles: string[],
  wildcard = false,
): DriveReviewSeer => ({
  userId,
  roleId: null,
  roleName: null,
  emails: email ? [email] : [],
  manage: wildcard,
  holder: {
    entries: new Set(roles.map((role) => `role:${role}`)),
    wildcard,
    holdsMembersView: true,
  },
});

/** The code a refusal is told apart by, where it has one. */
const codeOf = async (promise: Promise<unknown>): Promise<unknown> => {
  const error = await promise.then(
    () => {
      throw new Error('expected a refusal');
    },
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  return ((error as DomainError).getResponse() as { code?: string }).code;
};

describe('GoogleDriveAccessService', () => {
  let drive: jest.Mocked<IGoogleDriveApi>;
  let connection: ChapterDriveConnection | null;
  let row: ChapterDriveAccess | null;
  let read: ChapterDriveAccessFolder[];
  let accounts: ChapterDriveAccessAccount[];
  let inputs: DriveAccessInputs;
  /** The copied files with a list of their own. */
  let kept: Pick<ChapterDocument, 'title' | 'who_can_see'>[];
  let access: jest.Mocked<
    Pick<IChapterDriveAccessRepository, 'startReview' | 'turnOn' | 'turnOff'>
  >;
  let worker: { wake: jest.Mock };
  let audit: AuditLogServiceMock;
  let service: GoogleDriveAccessService;

  const readFolder = (
    id: string,
    ...entries: GoogleDriveAccessEntry[]
  ): ChapterDriveAccessFolder => ({
    chapter_id: 'ch-1',
    drive_folder_id: id,
    limited: false,
    entries,
    added: [],
    read_at: ago(5 * MINUTE),
  });

  beforeEach(() => {
    drive = googleDriveApi({ readAccess: jest.fn().mockResolvedValue(OPEN) });
    connection = CONNECTION;
    row = null;
    read = [
      readFolder('top', ...KEEPERS, entry('gone@gmail.com', 'writer')),
      readFolder('finance'),
    ];
    accounts = [];
    kept = [];
    inputs = {
      documents: ['top', 'finance'].map((id, index) => ({
        id: `doc-${id}`,
        name: index === 0 ? 'Files' : 'Files / Finance',
        drive_folder_id: id,
        drive_parent_id: index === 0 ? null : 'top',
        who_can_see: index === 0 ? null : ['role:treasurer'],
        can_edit: [],
        can_manage: [],
      })),
      unplaced: 0,
      seers: [
        seer('pres', 'pres@gmail.com', ['president'], true),
        seer('ann', 'ann@gmail.com', ['actives']),
        seer('bob', null, ['actives']),
      ],
      parts: [
        {
          kind: 'everyone',
          id: null,
          name: 'Everyone',
          color: null,
          tierId: null,
          wildcard: false,
          manage: false,
        },
      ],
    };
    // The row as the database keeps it, with the conditions its writes carry.
    access = {
      startReview: jest.fn(async (review) => {
        if (row?.state === 'on') return null;
        row = {
          ...ROW,
          folder_id: review.folder_id,
          requested_by: review.requested_by,
          due_at: review.now.toISOString(),
          check_due_at: review.drop_at.toISOString(),
          folders_total: 0,
          checked_at: null,
        };
        return row;
      }),
      turnOn: jest.fn(async (review, _user, _now, _next) => {
        if (row?.state !== 'review' || row.revision !== review.revision) {
          return false;
        }
        row = {
          ...row,
          state: 'on',
          folders_left: row.folders_total,
          checked_at: null,
        };
        return true;
      }),
      turnOff: jest.fn(async (_chapter: string) => {
        const had = row !== null;
        row = null;
        return had;
      }),
    };
    worker = { wake: jest.fn() };
    audit = createAuditLogServiceMock();
    service = new GoogleDriveAccessService(
      drive,
      {
        findLive: async () => connection,
      } as unknown as IChapterDriveRepository,
      {
        ...access,
        find: async () => row,
        findFolders: async () => read,
        findAccounts: async () => accounts,
      } as unknown as IChapterDriveAccessRepository,
      {
        findDriveCopiesWithList: async () => kept,
      } as unknown as IChapterDocumentRepository,
      { load: async () => inputs } as unknown as GoogleDriveAccessInputsService,
      worker as unknown as GoogleDriveAccessSweepService,
      audit as unknown as ChapterAuditLogService,
    );
  });

  describe('status', () => {
    const on = (over: Partial<ChapterDriveAccess> = {}) => {
      row = { ...ROW, state: 'on', ...over };
    };

    it('is off until an officer asks', async () => {
      await expect(service.status('ch-1', 'pres', NOW)).resolves.toEqual({
        state: 'off',
        updating: false,
        folders_done: 0,
        folders_total: 0,
        checked_at: null,
        problem: null,
        problem_folder: null,
        refused: [],
      });
    });

    it('says a review is open, and not that anything was checked', async () => {
      row = ROW;
      await expect(service.status('ch-1', 'pres', NOW)).resolves.toMatchObject({
        state: 'review',
        updating: false,
        checked_at: null,
      });
    });

    it('counts folders while Frapp changes them, from the moment it is on', async () => {
      on({ checked_at: null, folders_left: 2 });
      await expect(service.status('ch-1', 'pres', NOW)).resolves.toMatchObject({
        state: 'on',
        updating: true,
        folders_done: 0,
        folders_total: 2,
      });
      on({ folders_left: 1 });
      await expect(service.status('ch-1', 'pres', NOW)).resolves.toMatchObject({
        updating: true,
        folders_done: 1,
      });
    });

    it('says when every folder last matched', async () => {
      on();
      await expect(service.status('ch-1', 'pres', NOW)).resolves.toEqual({
        state: 'on',
        updating: false,
        folders_done: 2,
        folders_total: 2,
        checked_at: ROW.checked_at,
        problem: null,
        problem_folder: null,
        refused: [],
      });
    });

    it.each([
      'make_editor',
      'shared_drive',
      'no_access',
      'folder',
      'nobody',
    ] as const)('says %s at once', async (problem) => {
      on({ problem, problem_since: ago(0), folders_left: 1 });
      await expect(service.status('ch-1', 'pres', NOW)).resolves.toMatchObject({
        problem,
        updating: false,
        problem_folder: null,
      });
    });

    it.each(['google', 'waiting'] as const)(
      'says %s only once it has lasted ten minutes',
      async (problem) => {
        on({ problem, problem_since: ago(9 * MINUTE), folders_left: 1 });
        await expect(
          service.status('ch-1', 'pres', NOW),
        ).resolves.toMatchObject({
          problem: null,
          updating: true,
        });
        on({ problem, problem_since: ago(10 * MINUTE), folders_left: 1 });
        await expect(
          service.status('ch-1', 'pres', NOW),
        ).resolves.toMatchObject({
          problem,
          updating: false,
        });
      },
    );

    it('names the folder Google refuses, by its path in the connected one', async () => {
      on({ problem: 'folder', problem_folder_id: 'finance' });
      await expect(service.status('ch-1', 'pres', NOW)).resolves.toMatchObject({
        problem_folder: 'Finance',
      });
      on({ problem: 'folder', problem_folder_id: 'top' });
      await expect(service.status('ch-1', 'pres', NOW)).resolves.toMatchObject({
        problem_folder: 'Files',
      });
    });

    it('doesn’t name the folder to someone Frapp doesn’t show it to', async () => {
      on({ problem: 'folder', problem_folder_id: 'finance' });
      for (const viewer of ['ann', 'nobody']) {
        await expect(
          service.status('ch-1', viewer, NOW),
        ).resolves.toMatchObject({ problem: 'folder', problem_folder: null });
      }
    });

    it('lists whoever Google won’t share with, unless another address of theirs works', async () => {
      const refuse = (email: string): ChapterDriveAccessAccount => ({
        chapter_id: 'ch-1',
        email,
        permission_id: null,
        refused_at: ago(30 * HOUR),
      });
      accounts = [refuse('ann@gmail.com'), refuse('old@gmail.com')];
      inputs.seers.push(
        {
          ...seer('tom', 'old@gmail.com', ['actives']),
          emails: ['old@gmail.com', 'tom@gmail.com'],
        },
        {
          ...seer('', 'Old@gmail.com', ['treasurer']),
          userId: null,
          roleId: 'r-treasurer',
          roleName: 'Treasurer',
        },
      );
      on();
      await expect(service.status('ch-1', 'pres', NOW)).resolves.toMatchObject({
        problem: null,
        refused: [
          { user_id: 'ann', role_id: null, address: 'ann@gmail.com' },
          {
            user_id: null,
            role_id: 'r-treasurer',
            role_name: 'Treasurer',
            address: 'Old@gmail.com',
          },
        ],
      });
      // While it is off, the review is where they are listed.
      row = ROW;
      await expect(service.status('ch-1', 'pres', NOW)).resolves.toMatchObject({
        refused: [],
      });
    });
  });

  describe('startReview', () => {
    const start = (userId = 'pres') => service.startReview('ch-1', userId, NOW);

    it('starts reading for a day at most, and wakes the worker', async () => {
      await expect(start()).resolves.toEqual({
        ready: false,
        folders_done: 0,
        folders_total: 0,
        problem: null,
        seen: null,
        losing: [],
        getting: [],
        no_account: [],
      });
      expect(access.startReview).toHaveBeenCalledWith({
        chapter_id: 'ch-1',
        folder_id: 'top',
        requested_by: 'pres',
        now: NOW,
        drop_at: new Date(NOW.getTime() + 24 * HOUR),
      });
      expect(worker.wake).toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('refuses while Google Drive is off on this server', async () => {
      drive.isConfigured.mockReturnValue(false);
      await expect(start()).rejects.toThrow(UnavailableError);
    });

    it('refuses without a connected folder', async () => {
      connection = null;
      await expect(start()).rejects.toThrow(NotFoundError);
    });

    it.each([
      [
        'Frapp can’t see the folder',
        { status: 'no_access' as const },
        'Share it with Frapp again first',
      ],
      [
        'its first copy is still going',
        { last_synced_at: null },
        'still copying the folder',
      ],
      [
        'Google won’t open a folder in it',
        { folders_left_out: 1 },
        'Frapp can’t open 1 folder in it. Share it with Frapp in Google Drive first.',
      ],
      [
        'Google won’t open some folders in it',
        { folders_left_out: 3 },
        'Frapp can’t open 3 folders in it. Share them with Frapp in Google Drive first.',
      ],
      [
        'another chapter’s folder is inside it',
        { folders_elsewhere: 1 },
        'Another chapter’s folder is inside this one. Move it out in Google Drive first.',
      ],
    ])('refuses while %s', async (_, over, words) => {
      connection = { ...CONNECTION, ...over };
      await expect(start()).rejects.toThrow(ConflictError);
      await expect(start()).rejects.toThrow(words);
      expect(access.startReview).not.toHaveBeenCalled();
    });

    it.each([
      [
        'is in a shared drive',
        { inSharedDrive: true },
        'google_drive.shared_drive',
      ],
      [
        'only lets Frapp view it',
        { canShare: false },
        'google_drive.make_editor',
      ],
    ])('refuses a folder that %s, and says which', async (_, over, code) => {
      drive.readAccess.mockResolvedValue({ ...OPEN, ...over });
      await expect(codeOf(start())).resolves.toBe(code);
      expect(access.startReview).not.toHaveBeenCalled();
    });

    it('tells a folder that is gone from Google being away', async () => {
      drive.readAccess.mockRejectedValueOnce(
        new GoogleDriveApiError('not_found', 404, 'notFound'),
      );
      await expect(start()).rejects.toThrow(ConflictError);
      drive.readAccess.mockRejectedValueOnce(
        new GoogleDriveApiError('failed', 503, 'backend'),
      );
      await expect(start()).rejects.toThrow(UnavailableError);
    });

    it.each([
      ['a member who can’t see every folder', 'ann'],
      ['someone who isn’t a member any more', 'left'],
    ])('refuses %s', async (_, userId) => {
      await expect(start(userId)).rejects.toThrow(NotAllowedError);
      expect(access.startReview).not.toHaveBeenCalled();
      expect(drive.readAccess).not.toHaveBeenCalled();
    });

    it('shows the reading already going', async () => {
      row = { ...ROW, checked_at: null, folders_left: 1 };
      await expect(start()).resolves.toMatchObject({
        ready: false,
        folders_done: 1,
        folders_total: 2,
      });
      expect(access.startReview).not.toHaveBeenCalled();
    });

    it('shows one read in the last ten minutes, and reads an older one again', async () => {
      row = { ...ROW, checked_at: ago(9 * MINUTE) };
      await expect(start()).resolves.toMatchObject({ ready: true });
      expect(access.startReview).not.toHaveBeenCalled();

      row = { ...ROW, checked_at: ago(10 * MINUTE) };
      await expect(start()).resolves.toMatchObject({ ready: false });
      expect(access.startReview).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['a folder came since', () => read.pop()],
      [
        'it stopped on a problem',
        () => {
          row = { ...ROW, checked_at: null, problem: 'make_editor' };
        },
      ],
      [
        'it was for another folder',
        () => {
          row = { ...ROW, folder_id: 'before' };
        },
      ],
    ])('reads again when %s', async (_, happens) => {
      row = ROW;
      happens();
      await expect(start()).resolves.toMatchObject({ ready: false });
      expect(access.startReview).toHaveBeenCalledTimes(1);
    });

    it('refuses while a file is kept from people who see its folder', async () => {
      const file = (title: string, who_can_see = ['role:president']) => ({
        title,
        who_can_see,
      });
      kept = [file('Budget')];
      await expect(start()).rejects.toThrow(
        '1 file has permissions of its own, which Google Drive can’t follow: Budget. Set each to “Same as its folder” first.',
      );
      kept = ['Budget', 'Bids', 'Dues', 'Fines'].map((title) => file(title));
      await expect(start()).rejects.toThrow(
        '4 files have permissions of their own, which Google Drive can’t follow: Budget, Bids, Dues. Set each to “Same as its folder” first.',
      );
      expect(access.startReview).not.toHaveBeenCalled();
    });

    it('never names a file the officer can’t see', async () => {
      // Sees every folder, as the one who asks has to, and not this file.
      inputs.seers.push(seer('sec', 'sec@gmail.com', ['treasurer']));
      kept = [{ title: 'Budget', who_can_see: ['role:president'] }];
      await expect(start('sec')).rejects.toThrow(
        '1 file has permissions of its own, which Google Drive can’t follow. Set',
      );
    });

    it('refuses once access follows Frapp already', async () => {
      row = { ...ROW, state: 'on' };
      await expect(start()).rejects.toThrow('already follows Frapp');
    });

    it('refuses when someone else turned it on meanwhile', async () => {
      access.startReview.mockResolvedValueOnce(null);
      await expect(start()).rejects.toThrow('already follows Frapp');
      expect(worker.wake).not.toHaveBeenCalled();
    });
  });

  describe('review', () => {
    const review = (userId = 'pres') => service.review('ch-1', userId, NOW);

    it('has nothing to show without one', async () => {
      await expect(review()).rejects.toThrow(NotFoundError);
      row = { ...ROW, state: 'on' };
      await expect(review()).rejects.toThrow(NotFoundError);
    });

    it('counts the folders read, and says what stopped it', async () => {
      row = {
        ...ROW,
        checked_at: null,
        folders_left: 1,
        problem: 'make_editor',
        problem_since: ago(0),
      };
      await expect(review()).resolves.toMatchObject({
        ready: false,
        folders_done: 1,
        folders_total: 2,
        problem: 'make_editor',
        seen: null,
      });
    });

    it('names who would lose access, who would get it, and who has no account', async () => {
      row = ROW;
      const shown = await review();

      expect(shown).toMatchObject({ ready: true, problem: null });
      expect(shown.seen).toMatch(/^[0-9a-f]{32}$/);
      expect(shown.losing).toMatchObject([
        { kind: 'account', address: 'gone@gmail.com', every_folder: true },
      ]);
      expect(shown.getting).toMatchObject([
        {
          kind: 'everyone',
          user_ids: ['pres', 'ann'],
          folders: [{ name: 'Files', can: 'reader' }],
        },
      ]);
      expect(shown.no_account).toMatchObject([
        { user_id: 'bob', address: null },
      ]);
    });

    it.each([
      ['a folder nobody read', () => read.pop()],
      [
        'a folder whose place isn’t known',
        () => {
          inputs.unplaced = 1;
        },
      ],
    ])('has to be read again for %s', async (_, happens) => {
      row = ROW;
      happens();
      await expect(codeOf(review())).resolves.toBe(
        'google_drive.access_changed',
      );
    });

    it('names nobody to someone who can’t see every folder', async () => {
      row = ROW;
      await expect(review('ann')).rejects.toThrow(NotAllowedError);
    });
  });

  describe('turnOn', () => {
    const turnOn = (seen: string, userId = 'pres') =>
      service.turnOn('ch-1', userId, seen, NOW);
    const seenNow = async () =>
      (await service.review('ch-1', 'pres', NOW)).seen!;

    it('starts following at once, and writes down who decided', async () => {
      row = ROW;
      await expect(turnOn(await seenNow())).resolves.toMatchObject({
        state: 'on',
        updating: true,
        folders_done: 0,
        folders_total: 2,
      });
      expect(worker.wake).toHaveBeenCalledTimes(1);
      expect(audit.record).toHaveBeenCalledWith({
        chapterId: 'ch-1',
        actorUserId: 'pres',
        action: 'drive_access_on',
        targetType: 'chapter',
      });
    });

    it.each([
      [0, 18],
      [0.5, 24],
      [1, 30],
    ])(
      'checks for the first time between 18 and 30 hours on (%s)',
      async (drawn, hours) => {
        row = ROW;
        const seen = await seenNow();
        const random = jest.spyOn(Math, 'random').mockReturnValue(drawn);
        await turnOn(seen);
        random.mockRestore();
        expect(access.turnOn).toHaveBeenCalledWith(
          expect.objectContaining({ revision: 3 }),
          'pres',
          NOW,
          new Date(NOW.getTime() + hours * HOUR),
        );
      },
    );

    it('refuses when someone not shown would lose access by now', async () => {
      row = ROW;
      const seen = await seenNow();
      // Ann was on a folder she keeps; she has just lost the chapter.
      read[0].entries.push(entry('ann@gmail.com', 'reader'));
      inputs.seers = inputs.seers.filter((each) => each.userId !== 'ann');

      await expect(codeOf(turnOn(seen))).resolves.toBe(
        'google_drive.access_changed',
      );
      expect(access.turnOn).not.toHaveBeenCalled();
      expect(worker.wake).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('refuses when someone not shown would get access by now', async () => {
      row = ROW;
      const seen = await seenNow();
      inputs.seers.push(seer('new', 'new@gmail.com', ['actives']));
      await expect(codeOf(turnOn(seen))).resolves.toBe(
        'google_drive.access_changed',
      );
      expect(access.turnOn).not.toHaveBeenCalled();
    });

    it.each([
      ['there is no review', () => (row = null)],
      ['it is still being read', () => (row = { ...ROW, checked_at: null })],
      [
        'it is over an hour old',
        () => (row = { ...ROW, checked_at: ago(HOUR + 1) }),
      ],
      [
        'it was for another folder',
        () => (row = { ...ROW, folder_id: 'before' }),
      ],
      ['a folder came since', () => read.pop()],
      [
        'it was read again meanwhile',
        () => access.turnOn.mockResolvedValueOnce(false),
      ],
    ])('asks for another look when %s', async (_, happens) => {
      row = ROW;
      const seen = await seenNow();
      happens();
      await expect(codeOf(turnOn(seen))).resolves.toBe(
        'google_drive.access_changed',
      );
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('refuses when a file got a list of its own since', async () => {
      row = ROW;
      const seen = await seenNow();
      kept = [{ title: 'Budget', who_can_see: ['role:president'] }];
      await expect(turnOn(seen)).rejects.toThrow(ConflictError);
      expect(access.turnOn).not.toHaveBeenCalled();
    });

    it('refuses someone who can’t see every folder', async () => {
      row = ROW;
      const seen = await seenNow();
      await expect(turnOn(seen, 'ann')).rejects.toThrow(NotAllowedError);
      expect(access.turnOn).not.toHaveBeenCalled();
    });

    it('changes nothing when it is on already', async () => {
      row = { ...ROW, state: 'on' };
      await expect(turnOn('anything')).resolves.toMatchObject({ state: 'on' });
      expect(access.turnOn).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });
  });

  describe('turnOff', () => {
    it('stops following, and writes down who decided', async () => {
      row = { ...ROW, state: 'on' };
      await service.turnOff('ch-1', 'pres');
      expect(row).toBeNull();
      expect(audit.record).toHaveBeenCalledWith({
        chapterId: 'ch-1',
        actorUserId: 'pres',
        action: 'drive_access_off',
        targetType: 'chapter',
      });
    });

    it('works while the folder is out of reach, and Google Drive off here', async () => {
      row = { ...ROW, state: 'on' };
      connection = null;
      drive.isConfigured.mockReturnValue(false);
      await service.turnOff('ch-1', 'pres');
      expect(row).toBeNull();
    });

    it.each([
      ['dropping a review', ROW],
      ['turning off what was off', null],
    ])('writes nothing down for %s', async (_, before) => {
      row = before;
      await service.turnOff('ch-1', 'pres');
      expect(row).toBeNull();
      expect(audit.record).not.toHaveBeenCalled();
    });
  });
});
