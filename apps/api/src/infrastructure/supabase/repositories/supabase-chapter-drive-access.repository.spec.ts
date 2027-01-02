import type { ChapterDriveAccess } from '#domain/entities/chapter-drive-access.entity';
import { SupabaseChapterDriveAccessRepository } from './supabase-chapter-drive-access.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for a chapter's Drive access (#6598), and the conditions its
 * writes carry. Only `claim` crosses chapters, and it is the worker's.
 */

const NOW = new Date('2027-01-02T12:00:00.000Z');
const LATER = new Date('2027-01-03T12:00:00.000Z');

const access: Omit<ChapterDriveAccess, 'chapter_id'> = {
  folder_id: 'top',
  state: 'review',
  requested_by: USER_SHARED,
  revision: 4,
  due_at: null,
  check_due_at: LATER.toISOString(),
  read_since: NOW.toISOString(),
  lease_until: null,
  lease_token: 'lease',
  folders_total: 7,
  folders_left: 0,
  checked_at: NOW.toISOString(),
  problem: null,
  problem_folder_id: null,
  problem_since: null,
  created_at: NOW.toISOString(),
};
const folder = {
  drive_folder_id: 'finance',
  limited: true,
  entries: [],
  added: [],
  read_at: NOW.toISOString(),
};
const account = {
  email: 'ann@example.com',
  permission_id: '12',
  refused_at: null,
};
const result = {
  due_at: null,
  check_due_at: LATER.toISOString(),
  folders_total: 7,
  folders_left: 0,
  checked_at: NOW.toISOString(),
  problem: null,
  problem_folder_id: null,
  problem_since: null,
};

describe('SupabaseChapterDriveAccessRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseChapterDriveAccessRepository;
  const rowOf = (chapter: string) =>
    harness
      .rows('chapter_drive_access')
      .find((row) => row.chapter_id === chapter);

  const start = (over: Partial<ChapterDriveAccess> = {}) => {
    // These tables have no id of their own; the harness tells rows apart by one.
    const both = (row: object) => [
      inA({ id: 'a', ...row }),
      inB({ id: 'b', ...row }),
    ];
    harness = createTenantHarness({
      tables: {
        chapter_drive_access: both({ ...access, ...over }),
        chapter_drive_access_folders: both(folder),
        chapter_drive_access_accounts: both(account),
      },
      rpc: {
        claim_chapter_drive_access: { data: [] },
        chapter_google_accounts: { data: [] },
      },
    });
    repo = new SupabaseChapterDriveAccessRepository(harness.client);
  };
  beforeEach(() => start());

  const inChapterA = <T>(work: () => Promise<T>) =>
    harness.expectTenantScoped(CHAPTER_A, work);

  it('reads the chapter’s own', async () => {
    await expect(inChapterA(() => repo.find(CHAPTER_A))).resolves.toMatchObject(
      { chapter_id: CHAPTER_A },
    );
    await expect(
      inChapterA(() => repo.findFolders(CHAPTER_A)),
    ).resolves.toHaveLength(1);
    await expect(
      inChapterA(() => repo.findAccounts(CHAPTER_A)),
    ).resolves.toHaveLength(1);
    await expect(
      inChapterA(() => repo.findGoogleAccounts(CHAPTER_A)),
    ).resolves.toEqual([]);
  });

  it('turns on the review the officer was shown, and no newer one', async () => {
    const turnOn = (revision: number) =>
      inChapterA(() =>
        repo.turnOn(
          { chapter_id: CHAPTER_A, revision, folders_total: 7 },
          USER_SHARED,
          NOW,
          LATER,
        ),
      );
    await expect(turnOn(3)).resolves.toBe(false);
    await expect(turnOn(4)).resolves.toBe(true);
    expect(rowOf(CHAPTER_A)).toMatchObject({
      state: 'on',
      revision: 5,
      due_at: NOW.toISOString(),
      check_due_at: LATER.toISOString(),
      folders_left: 7,
      checked_at: null,
    });
    expect(rowOf(CHAPTER_B)).toMatchObject({ state: 'review', revision: 4 });
    // Already on.
    await expect(turnOn(5)).resolves.toBe(false);
  });

  it('never turns on a review still being read', async () => {
    start({ checked_at: null });
    await expect(
      repo.turnOn(
        { chapter_id: CHAPTER_A, revision: 4, folders_total: 7 },
        USER_SHARED,
        NOW,
        LATER,
      ),
    ).resolves.toBe(false);
  });

  it('turns off the chapter’s own', async () => {
    await expect(inChapterA(() => repo.turnOff(CHAPTER_A))).resolves.toBe(true);
    await expect(inChapterA(() => repo.turnOff(CHAPTER_A))).resolves.toBe(
      false,
    );
    expect(rowOf(CHAPTER_B)).toBeDefined();
  });

  it('renews only under its own lease', async () => {
    const progress = { folders_total: 9, folders_left: 2 };
    await expect(
      inChapterA(() => repo.renew(CHAPTER_A, 'theirs', LATER, progress)),
    ).resolves.toBeNull();
    await expect(
      inChapterA(() => repo.renew(CHAPTER_A, 'lease', LATER, progress)),
    ).resolves.toBe(4);
    expect(rowOf(CHAPTER_A)).toMatchObject({
      ...progress,
      lease_until: LATER.toISOString(),
    });
  });

  it('finishes as of the revision it worked from', async () => {
    await inChapterA(() => repo.finish(CHAPTER_A, 'lease', 4, result));
    expect(rowOf(CHAPTER_A)).toMatchObject({ ...result, lease_token: null });
  });

  it('only lets go when Frapp changed meanwhile, so it stays due', async () => {
    start({ due_at: NOW.toISOString(), checked_at: null });
    await inChapterA(() => repo.finish(CHAPTER_A, 'lease', 3, result));
    expect(rowOf(CHAPTER_A)).toMatchObject({
      due_at: NOW.toISOString(),
      checked_at: null,
      lease_token: null,
    });
  });

  it('leaves a chapter another replica holds alone', async () => {
    await inChapterA(() => repo.finish(CHAPTER_A, 'theirs', 4, result));
    await inChapterA(() => repo.end(CHAPTER_A, 'theirs'));
    expect(rowOf(CHAPTER_A)).toMatchObject({ lease_token: 'lease' });
    await inChapterA(() => repo.end(CHAPTER_A, 'lease'));
    expect(rowOf(CHAPTER_A)).toBeUndefined();
  });

  it('keeps folders and accounts for the chapter given', async () => {
    await inChapterA(() =>
      repo.saveFolder({ ...folder, chapter_id: CHAPTER_A, limited: false }),
    );
    await inChapterA(() => repo.deleteFolder(CHAPTER_A, 'finance'));
    expect(harness.rows('chapter_drive_access_folders')).toHaveLength(1);
    await inChapterA(() =>
      repo.saveAccount({
        ...account,
        chapter_id: CHAPTER_A,
        permission_id: null,
        refused_at: NOW.toISOString(),
      }),
    );
    await inChapterA(() => repo.forgetAccount(CHAPTER_A, account.email));
    expect(harness.rows('chapter_drive_access_accounts')).toHaveLength(1);
  });

  it('reads every Google account, past the rows one answer holds', async () => {
    const data = ['a', 'b', 'b', 'c', 'd'].map((user_id, index) => ({
      user_id,
      email: `${index}@example.com`,
    }));
    harness = createTenantHarness({
      tables: {},
      maxRows: 2,
      rpc: { chapter_google_accounts: { data } },
    });
    repo = new SupabaseChapterDriveAccessRepository(harness.client);

    await expect(
      inChapterA(() => repo.findGoogleAccounts(CHAPTER_A)),
    ).resolves.toEqual(data);
  });

  it('claims across chapters, for the worker', async () => {
    await expect(repo.claim(NOW, 3, 180)).resolves.toEqual([]);
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'claim_chapter_drive_access',
        args: { p_now: NOW.toISOString(), p_limit: 3, p_lease_seconds: 180 },
      },
    ]);
  });
});
