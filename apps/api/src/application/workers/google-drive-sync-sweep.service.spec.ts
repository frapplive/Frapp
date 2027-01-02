import type { IChapterDriveRepository } from '#domain/repositories/chapter-drive.repository.interface';
import type { ChapterDriveConnection } from '#domain/entities/chapter-drive-connection.entity';
import type { IChapterDriveLinkRepository } from '#domain/repositories/chapter-drive-link.repository.interface';
import type { ChapterDriveLink } from '#domain/entities/chapter-drive-link.entity';
import {
  DRIVE_LEASE_MS,
  type GoogleDriveSyncService,
} from '../services/google-drive/google-drive-sync.service';
import type { GoogleDriveLinkService } from '../services/google-drive/google-drive-link.service';
import {
  GOOGLE_DRIVE_LINK_BATCH,
  GOOGLE_DRIVE_SYNCS_AT_ONCE,
  GoogleDriveSyncSweepService,
} from './google-drive-sync-sweep.service';
import * as failures from '../../infrastructure/observability/report-caught-failure';
import { workDue } from '#test/helpers/scheduled-work-probe.stub';

const NOW = new Date('2026-11-16T15:00:00.000Z');
const conn = (id: string): ChapterDriveConnection =>
  ({ id, chapter_id: `ch-${id}`, status: 'active' }) as ChapterDriveConnection;

describe('GoogleDriveSyncSweepService', () => {
  let repo: jest.Mocked<Pick<IChapterDriveRepository, 'claim'>>;
  let sync: jest.Mocked<
    Pick<GoogleDriveSyncService, 'isAvailable' | 'process'>
  >;
  let linkRepo: jest.Mocked<Pick<IChapterDriveLinkRepository, 'claim'>>;
  let links: jest.Mocked<
    Pick<GoogleDriveLinkService, 'isAvailable' | 'process'>
  >;
  let sweep: GoogleDriveSyncSweepService;

  beforeEach(() => {
    repo = { claim: jest.fn().mockResolvedValue([]) };
    sync = {
      isAvailable: jest.fn().mockReturnValue(true),
      process: jest.fn().mockResolvedValue('synced'),
    };
    linkRepo = { claim: jest.fn().mockResolvedValue([]) };
    links = {
      isAvailable: jest.fn().mockReturnValue(true),
      process: jest.fn().mockResolvedValue('unchanged'),
    };
    sweep = new GoogleDriveSyncSweepService(
      repo as unknown as IChapterDriveRepository,
      sync as unknown as GoogleDriveSyncService,
      linkRepo as unknown as IChapterDriveLinkRepository,
      links as unknown as GoogleDriveLinkService,
      workDue(),
    );
  });

  it('asks the shared read for folders and linked files apart, and claims only what it says is due (#6061)', async () => {
    const work = workDue();
    work.isDue.mockImplementation((key: string) =>
      Promise.resolve(key === 'google_drive_links'),
    );
    const sparing = new GoogleDriveSyncSweepService(
      repo as unknown as IChapterDriveRepository,
      sync as unknown as GoogleDriveSyncService,
      linkRepo as unknown as IChapterDriveLinkRepository,
      links as unknown as GoogleDriveLinkService,
      work,
    );

    await sparing.handleGoogleDriveSync();
    await sparing.handleGoogleDriveLinkSync();

    expect(work.isDue.mock.calls).toEqual([
      ['google_drive_folders'],
      ['google_drive_links'],
    ]);
    expect(repo.claim).not.toHaveBeenCalled();
    expect(linkRepo.claim).toHaveBeenCalledTimes(1);
  });

  it('checks a batch of linked files and tallies each, a broken one included (#5434)', async () => {
    const link = (id: string) => ({ id }) as ChapterDriveLink;
    linkRepo.claim.mockResolvedValue([link('a'), link('b'), link('c')]);
    links.process
      .mockResolvedValueOnce('updated')
      .mockResolvedValueOnce('no_access')
      .mockRejectedValueOnce(new Error('storage down'));

    const tally = await sweep.sweepLinks(NOW);

    expect(linkRepo.claim).toHaveBeenCalledWith(
      NOW,
      GOOGLE_DRIVE_LINK_BATCH,
      expect.any(Number),
    );
    expect(tally).toMatchObject({ updated: 1, no_access: 1, error: 1 });
  });

  it('checks no linked file while Google Drive is off', async () => {
    links.isAvailable.mockReturnValue(false);
    await sweep.sweepLinks(NOW);
    expect(linkRepo.claim).not.toHaveBeenCalled();
  });

  it('checks linked files on their own tick, so a long folder pass never holds them up', async () => {
    let finish: () => void = () => {};
    repo.claim.mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve([]);
      }),
    );
    const folders = sweep.handleGoogleDriveSync();
    await sweep.handleGoogleDriveLinkSync();
    expect(linkRepo.claim).toHaveBeenCalledTimes(1);
    expect(linkRepo.claim.mock.calls[0][2]).toBeGreaterThanOrEqual(30 * 60);
    finish();
    await folders;
  });

  it('syncs nothing while Google Drive is off on this server, and says so once', async () => {
    const report = jest
      .spyOn(failures, 'reportCaughtFailure')
      .mockImplementation(() => undefined);
    sync.isAvailable.mockReturnValue(false);
    links.isAvailable.mockReturnValue(false);
    await sweep.sweep(NOW);
    await sweep.sweep(NOW);
    await sweep.sweepLinks(NOW);
    expect(repo.claim).not.toHaveBeenCalled();
    expect(report).toHaveBeenCalledTimes(1);
    expect(report.mock.calls[0][1]).toMatchObject({
      level: 'error',
      site: 'google-drive-sync-off',
    });
    report.mockRestore();
  });

  it('says nothing of a chapter when it could only not read what is due', async () => {
    const report = jest
      .spyOn(failures, 'reportCaughtFailure')
      .mockImplementation(() => undefined);
    const work = workDue();
    work.foundDue.mockResolvedValueOnce(false);
    const off = new GoogleDriveSyncSweepService(
      repo as unknown as IChapterDriveRepository,
      {
        ...sync,
        isAvailable: () => false,
      } as unknown as GoogleDriveSyncService,
      linkRepo as unknown as IChapterDriveLinkRepository,
      links as unknown as GoogleDriveLinkService,
      work,
    );
    await off.handleGoogleDriveSync();
    expect(report).not.toHaveBeenCalled();
    // A folder really waiting is still said, once, on a later tick.
    await off.handleGoogleDriveSync();
    await off.handleGoogleDriveSync();
    expect(report).toHaveBeenCalledTimes(1);
    report.mockRestore();
  });

  it('claims as many folders as it can start on, and tallies each outcome, a broken one included', async () => {
    repo.claim.mockResolvedValueOnce([conn('a'), conn('b')]);
    sync.process
      .mockResolvedValueOnce('more')
      .mockRejectedValueOnce(new Error('storage down'));

    await expect(sweep.sweep(NOW)).resolves.toMatchObject({
      more: 1,
      error: 1,
    });

    expect(repo.claim).toHaveBeenCalledWith(
      NOW,
      GOOGLE_DRIVE_SYNCS_AT_ONCE,
      DRIVE_LEASE_MS / 1000,
    );
    // Both places are free again.
    await sweep.sweep(NOW);
    expect(repo.claim).toHaveBeenLastCalledWith(
      NOW,
      GOOGLE_DRIVE_SYNCS_AT_ONCE,
      expect.any(Number),
    );
  });

  it('gives a chapter its turn beside one whose pass runs for long, and claims nothing it can’t start', async () => {
    let finish: () => void = () => {};
    const held = new Promise<'synced'>((resolve) => {
      finish = () => resolve('synced');
    });
    repo.claim.mockResolvedValueOnce([conn('big')]);
    sync.process.mockReturnValueOnce(held);
    const first = sweep.sweep(NOW);
    await new Promise((resolve) => setImmediate(resolve));

    repo.claim.mockResolvedValueOnce([conn('small')]);
    sync.process.mockReturnValueOnce(held);
    const second = sweep.sweep(NOW);
    await new Promise((resolve) => setImmediate(resolve));
    expect(repo.claim.mock.calls.map(([, limit]) => limit)).toEqual([2, 1]);
    expect(sync.process).toHaveBeenCalledTimes(2);

    // Both places taken: nothing is claimed to wait out its lease in a queue.
    await sweep.sweep(NOW);
    expect(repo.claim).toHaveBeenCalledTimes(2);

    finish();
    await Promise.all([first, second]);
    await sweep.sweep(NOW);
    expect(repo.claim).toHaveBeenLastCalledWith(NOW, 2, expect.any(Number));
  });

  it('keeps its places when a claim fails', async () => {
    repo.claim.mockRejectedValueOnce(new Error('db down'));
    await expect(sweep.sweep(NOW)).rejects.toThrow('db down');
    await sweep.sweep(NOW);
    expect(repo.claim).toHaveBeenLastCalledWith(NOW, 2, expect.any(Number));
  });
});
