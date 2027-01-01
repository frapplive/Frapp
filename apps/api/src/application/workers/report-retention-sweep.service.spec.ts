import { Test } from '@nestjs/testing';
import { Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { ReportRetentionService } from '../services/report-retention.service';
import { ReportRetentionSweepService } from './report-retention-sweep.service';

jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual<object>('@sentry/nestjs'),
  captureException: jest.fn(() => 'event-exception'),
  captureMessage: jest.fn(() => 'event-message'),
}));

const captureException = jest.mocked(Sentry.captureException);
const captureMessage = jest.mocked(Sentry.captureMessage);

describe('ReportRetentionSweepService', () => {
  let service: ReportRetentionSweepService;
  let sweepExpiredReports: jest.Mock;

  beforeEach(async () => {
    captureException.mockClear();
    captureMessage.mockClear();
    sweepExpiredReports = jest
      .fn()
      .mockResolvedValue({ deleted: 0, failed: 0 });

    const mod = await Test.createTestingModule({
      providers: [
        ReportRetentionSweepService,
        { provide: ReportRetentionService, useValue: { sweepExpiredReports } },
      ],
    }).compile();

    service = mod.get(ReportRetentionSweepService);
  });

  describe('sweepExpiredReports', () => {
    it('passes the real clock through the cron wrapper', async () => {
      await service.handleReportRetentionSweep();

      expect(sweepExpiredReports).toHaveBeenCalledWith(expect.any(Date));
    });

    it('does not let a storage failure escape the cron handler', async () => {
      // @nestjs/schedule would catch a rejection, but log the raw object and
      // report nothing: this sweep reaches storage directly, so it catches
      // its own.
      sweepExpiredReports.mockRejectedValue(new Error('storage down'));

      await expect(
        service.handleReportRetentionSweep(),
      ).resolves.toBeUndefined();
    });

    it('a caught failure that drops work reports to Sentry', async () => {
      sweepExpiredReports.mockRejectedValue(new TypeError('fetch failed'));
      const errorSpy = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);

      try {
        await expect(
          service.handleReportRetentionSweep(),
        ).resolves.toBeUndefined();

        expect(captureException).toHaveBeenCalledTimes(1);
        const [reported, context] = captureException.mock.calls[0] as [
          Error,
          { level: string; fingerprint: string[] },
        ];
        expect(reported.message).toBe('fetch failed');
        expect(context.level).toBe('error');
        expect(context.fingerprint).toEqual([
          'caught-failure',
          'report-retention-sweep-enumerate',
          'TypeError',
        ]);
        expect(captureMessage).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledWith(
          'report retention sweep: could not enumerate the reports bucket; skipping this tick: fetch failed',
          expect.any(String),
        );
      } finally {
        errorSpy.mockRestore();
      }
    });
  });
});
