import type { ChapterDriveAccess } from '#domain/entities/chapter-drive-access.entity';
import type { IChapterDriveAccessRepository } from '#domain/repositories/chapter-drive-access.repository.interface';
import { workDue } from '#test/helpers/scheduled-work-probe.stub';
import { rowsWritten } from '#test/helpers/written-rows';
import {
  DRIVE_ACCESS_LEASE_SECONDS,
  type GoogleDriveAccessRunService,
} from '../services/google-drive/google-drive-access-run.service';
import { GoogleDriveAccessSweepService } from './google-drive-access-sweep.service';

const NOW = new Date('2027-01-02T12:00:00.000Z');

describe('GoogleDriveAccessSweepService', () => {
  /** Chapters that are due; a claim takes them off, as its lease does. */
  let due: string[];
  let claim: jest.Mock;
  /** Runs in progress, each until it is ended. */
  let going: Map<string, { end: () => void; fail: (error: Error) => void }>;
  let runs: { isAvailable: jest.Mock; process: jest.Mock; stop: jest.Mock };

  const replica = (work = workDue()) =>
    new GoogleDriveAccessSweepService(
      { claim } as unknown as IChapterDriveAccessRepository,
      runs as unknown as GoogleDriveAccessRunService,
      work,
    );
  const processed = () =>
    runs.process.mock.calls.map(
      ([{ chapter_id }]: [ChapterDriveAccess]) => chapter_id,
    );
  const settled = () => new Promise((resolve) => setImmediate(resolve));

  beforeEach(() => {
    due = [];
    claim = jest.fn(async (_now: Date, limit: number) =>
      due.splice(0, limit).map((chapter_id) => ({ chapter_id })),
    );
    going = new Map();
    runs = {
      isAvailable: jest.fn().mockReturnValue(true),
      process: jest.fn(
        ({ chapter_id }: ChapterDriveAccess) =>
          new Promise<string>((resolve, reject) => {
            going.set(chapter_id, {
              end: () => resolve('done'),
              fail: reject,
            });
          }),
      ),
      stop: jest.fn(),
    };
  });

  it('works on three chapters at once, each under a lease, and no more', async () => {
    due = ['a', 'b', 'c', 'd'];
    const sweep = replica();

    await expect(sweep.sweep(NOW)).resolves.toBe(3);

    expect(claim).toHaveBeenCalledWith(NOW, 3, DRIVE_ACCESS_LEASE_SECONDS);
    expect(processed()).toEqual(['a', 'b', 'c']);
    await expect(sweep.sweep(NOW)).resolves.toBe(0);
    expect(claim).toHaveBeenCalledTimes(1);
  });

  it('takes the next chapter as soon as one is done, while a long one goes on', async () => {
    due = ['long', 'b', 'c', 'd'];
    const sweep = replica();
    await sweep.sweep(NOW);
    going.get('b')!.end();
    await settled();

    await sweep.sweep(NOW);

    expect(claim).toHaveBeenLastCalledWith(NOW, 1, DRIVE_ACCESS_LEASE_SECONDS);
    expect(processed()).toEqual(['long', 'b', 'c', 'd']);
  });

  it('never takes more than it has room for when two claims cross', async () => {
    due = ['a', 'b', 'c', 'd', 'e'];
    const sweep = replica();

    await Promise.all([sweep.sweep(NOW), sweep.sweep(NOW)]);

    expect(processed()).toEqual(['a', 'b', 'c']);
  });

  it('shares the chapters out between replicas', async () => {
    due = ['a', 'b', 'c', 'd'];

    await Promise.all([replica().sweep(NOW), replica().sweep(NOW)]);

    expect(processed().sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('goes on with the others when one run breaks, and makes room again', async () => {
    due = ['a', 'b'];
    const sweep = replica();
    const error = jest
      .spyOn(sweep['logger'], 'error')
      .mockImplementation(() => undefined);
    await sweep.sweep(NOW);

    going.get('a')!.fail(new Error('database away'));
    await settled();

    expect(error).toHaveBeenCalledWith(
      expect.stringContaining('chapter a'),
      expect.anything(),
    );
    going.get('b')!.end();
    await expect(sweep.idle()).resolves.toBeUndefined();
    await sweep.sweep(NOW);
    expect(claim).toHaveBeenLastCalledWith(NOW, 3, DRIVE_ACCESS_LEASE_SECONDS);
  });

  it('leaves a row for each run, saying how it ended', async () => {
    due = ['a', 'b'];
    const sweep = replica();
    jest.spyOn(sweep['logger'], 'error').mockImplementation(() => undefined);

    const rows = await rowsWritten(async () => {
      await sweep.sweep(NOW);
      going.get('a')!.end();
      await settled();
      going.get('b')!.fail(new Error('database away'));
      await sweep.idle();
    });

    expect(
      rows
        .filter(({ kind }) => kind === 'job')
        .map(({ name, outcome }) => [name, outcome]),
    ).toEqual([
      ['google-drive-access-pass', 'ok'],
      ['google-drive-access-pass', 'failed'],
    ]);
  });

  it('keeps its room when a claim fails', async () => {
    claim.mockRejectedValueOnce(new Error('database away'));
    const sweep = replica();
    await expect(sweep.sweep(NOW)).rejects.toThrow('database away');

    await sweep.sweep(NOW);

    expect(claim).toHaveBeenLastCalledWith(NOW, 3, DRIVE_ACCESS_LEASE_SECONDS);
  });

  it('claims nothing while Google Drive is off on this server', async () => {
    runs.isAvailable.mockReturnValue(false);
    due = ['a'];

    await expect(replica().sweep(NOW)).resolves.toBe(0);

    expect(claim).not.toHaveBeenCalled();
  });

  it('asks the shared read first, and claims only when something is due (#6061)', async () => {
    const idle = workDue(false);
    await replica(idle).handleGoogleDriveAccess();
    expect(idle.isDue).toHaveBeenCalledWith('google_drive_access');
    expect(claim).not.toHaveBeenCalled();

    await replica().handleGoogleDriveAccess();
    expect(claim).toHaveBeenCalledTimes(1);
  });

  describe('wake', () => {
    it('takes what is due now, without the next minute', async () => {
      due = ['a'];
      replica().wake();
      await settled();
      expect(processed()).toEqual(['a']);
    });

    it('leaves it to the next tick when the claim fails', async () => {
      claim.mockRejectedValueOnce(new Error('database away'));
      const sweep = replica();
      const warn = jest
        .spyOn(sweep['logger'], 'warn')
        .mockImplementation(() => undefined);

      expect(() => sweep.wake()).not.toThrow();
      await settled();

      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('the next tick takes it'),
      );
    });
  });

  describe('shutdown', () => {
    it('waits for each run to end, and takes nothing new', async () => {
      due = ['a', 'b'];
      const sweep = replica();
      await sweep.sweep(NOW);
      due = ['c'];
      let down = false;
      const shutdown = sweep.onApplicationShutdown().then(() => {
        down = true;
      });

      expect(runs.stop).toHaveBeenCalled();
      await expect(sweep.sweep(NOW)).resolves.toBe(0);
      expect(down).toBe(false);
      going.get('a')!.end();
      going.get('b')!.end();
      await shutdown;

      expect(processed()).toEqual(['a', 'b']);
    });

    it('doesn’t hold a deploy for a run that won’t end', async () => {
      due = ['stuck'];
      const sweep = replica();
      await sweep.sweep(NOW);
      jest.useFakeTimers();
      try {
        const shutdown = sweep.onApplicationShutdown();
        await jest.advanceTimersByTimeAsync(15_000);
        await expect(shutdown).resolves.toBeUndefined();
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
