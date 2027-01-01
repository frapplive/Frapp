import { Test } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import { SCHEDULED_JOBS_REPOSITORY } from '#domain/repositories/scheduled-jobs.repository.interface';
import { CHAPTER_PALETTE_ENGINE_VERSION } from '@repo/chapter-theme';
import { buildChapterPalette } from '../services/chapter-palette';
import { StalePaletteSweepService } from './stale-palette-sweep.service';

jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual<object>('@sentry/nestjs'),
  captureException: jest.fn(() => 'event-exception'),
  captureMessage: jest.fn(() => 'event-message'),
}));

describe('StalePaletteSweepService', () => {
  let service: StalePaletteSweepService;
  let findChaptersWithStalePalette: jest.Mock;
  let writeRecomputedPalette: jest.Mock;

  beforeEach(async () => {
    findChaptersWithStalePalette = jest.fn().mockResolvedValue([]);
    // Default: the compare-and-set write lands.
    writeRecomputedPalette = jest.fn().mockResolvedValue(true);

    const mod = await Test.createTestingModule({
      providers: [
        StalePaletteSweepService,
        {
          provide: SCHEDULED_JOBS_REPOSITORY,
          useValue: { findChaptersWithStalePalette, writeRecomputedPalette },
        },
      ],
    }).compile();

    service = mod.get(StalePaletteSweepService);
  });

  describe('sweepStalePalettes', () => {
    it('asks for every row the running engine did not write', async () => {
      await service.sweepStalePalettes();

      expect(findChaptersWithStalePalette).toHaveBeenCalledWith(
        CHAPTER_PALETTE_ENGINE_VERSION,
      );
    });

    it('recomputes each through buildChapterPalette from its branding seed, and stamps it', async () => {
      findChaptersWithStalePalette.mockResolvedValue([
        { id: 'chap-crimson', seed: '#8B0000' },
        { id: 'chap-house', seed: null },
      ]);

      const result = await service.sweepStalePalettes();

      expect(result).toEqual({ recomputed: 2, superseded: 0, failed: 0 });
      // The whole map, exactly as every writer builds it: no key-sniffing,
      // and no second derivation path to drift from the writers'.
      expect(writeRecomputedPalette).toHaveBeenCalledWith(
        { id: 'chap-crimson', seed: '#8B0000' },
        {
          theme_palette: buildChapterPalette({ accent: '#8B0000' }).palette,
          theme_palette_engine_version: CHAPTER_PALETTE_ENGINE_VERSION,
        },
      );
      // No accent picked is the house seed, per accent-engine.md §3.
      expect(writeRecomputedPalette).toHaveBeenCalledWith(
        { id: 'chap-house', seed: null },
        {
          theme_palette: buildChapterPalette({}).palette,
          theme_palette_engine_version: CHAPTER_PALETTE_ENGINE_VERSION,
        },
      );
      // Both key sets, so a row the sweep rewrites keeps painting on phone
      // builds that read the legacy keys (`chapter-palette.spec.ts` holds the
      // whole map; this is that the sweep writes it).
      const [, columns] = writeRecomputedPalette.mock.calls[0] as [
        unknown,
        { theme_palette: Record<string, string> },
      ];
      expect(columns.theme_palette['--accent-primary']).toBe('#D75748');
      expect(columns.theme_palette['--signet-accent-primary']).toBe('#D75748');
    });

    it('counts a lost compare-and-set apart from a failure, and leaves the row to its newer write', async () => {
      findChaptersWithStalePalette.mockResolvedValue([
        { id: 'chap-1', seed: '#8B0000' },
        { id: 'chap-2', seed: '#003087' },
      ]);
      writeRecomputedPalette
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true);

      const result = await service.sweepStalePalettes();

      expect(result).toEqual({ recomputed: 1, superseded: 1, failed: 0 });
      expect(writeRecomputedPalette).toHaveBeenCalledTimes(2);
    });

    it("does not let one chapter's failed write stop the rest", async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      findChaptersWithStalePalette.mockResolvedValue([
        { id: 'chap-1', seed: '#8B0000' },
        { id: 'chap-2', seed: '#003087' },
      ]);
      writeRecomputedPalette
        .mockRejectedValueOnce(new Error('statement timeout'))
        .mockResolvedValueOnce(true);

      const result = await service.sweepStalePalettes();

      expect(result).toEqual({ recomputed: 1, superseded: 0, failed: 1 });
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('palette sweep: chapter chap-1'),
      );
      warn.mockRestore();
    });

    it('logs a bad seed once and still writes, so the row is not retried forever', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      findChaptersWithStalePalette.mockResolvedValue([
        { id: 'chap-1', seed: 'not-a-colour' },
      ]);

      const result = await service.sweepStalePalettes();

      expect(result.recomputed).toBe(1);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('Invalid accent seed for chapter chap-1'),
      );
      warn.mockRestore();
    });

    it('writes nothing and logs nothing when every row is current', async () => {
      const log = jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(() => undefined);

      const result = await service.sweepStalePalettes();

      expect(result).toEqual({ recomputed: 0, superseded: 0, failed: 0 });
      expect(writeRecomputedPalette).not.toHaveBeenCalled();
      expect(log).not.toHaveBeenCalled();
      log.mockRestore();
    });

    it('runs through the cron wrapper without rejecting when a write fails', async () => {
      const warn = jest
        .spyOn(Logger.prototype, 'warn')
        .mockImplementation(() => undefined);
      findChaptersWithStalePalette.mockResolvedValue([
        { id: 'chap-1', seed: '#8B0000' },
      ]);
      writeRecomputedPalette.mockRejectedValue(new Error('down'));

      await expect(service.handleStalePaletteSweep()).resolves.toBeUndefined();
      expect(writeRecomputedPalette).toHaveBeenCalled();
      warn.mockRestore();
    });
  });
});
