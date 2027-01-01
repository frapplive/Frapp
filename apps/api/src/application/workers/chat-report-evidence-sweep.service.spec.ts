import { Test } from '@nestjs/testing';
import * as Sentry from '@sentry/nestjs';
import { ChatReportService } from '../services/chat-report.service';
import { ChatReportEvidenceSweepService } from './chat-report-evidence-sweep.service';

jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual<object>('@sentry/nestjs'),
  captureException: jest.fn(() => 'event-exception'),
  captureMessage: jest.fn(() => 'event-message'),
}));

const captureException = jest.mocked(Sentry.captureException);

describe('ChatReportEvidenceSweepService', () => {
  let service: ChatReportEvidenceSweepService;
  let sweepPendingEvidenceReleases: jest.Mock;

  beforeEach(async () => {
    captureException.mockClear();
    sweepPendingEvidenceReleases = jest.fn().mockResolvedValue(0);

    const mod = await Test.createTestingModule({
      providers: [
        ChatReportEvidenceSweepService,
        {
          provide: ChatReportService,
          useValue: { sweepPendingEvidenceReleases },
        },
      ],
    }).compile();

    service = mod.get(ChatReportEvidenceSweepService);
  });

  describe('handleChatReportEvidenceSweep', () => {
    it('passes the real clock to the chat report service', async () => {
      sweepPendingEvidenceReleases.mockResolvedValue(2);

      await service.handleChatReportEvidenceSweep();

      expect(sweepPendingEvidenceReleases).toHaveBeenCalledWith(
        expect.any(Date),
      );
    });

    it('does not let a failed candidate read escape the cron handler', async () => {
      // The candidate read throws on a query error; @nestjs/schedule would
      // log that raw object and report nothing.
      sweepPendingEvidenceReleases.mockRejectedValue({
        code: 'XX000',
        message: 'boom',
      });

      await expect(
        service.handleChatReportEvidenceSweep(),
      ).resolves.toBeUndefined();
      expect(captureException).toHaveBeenCalledTimes(1);
      expect(captureException).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          level: 'error',
          fingerprint: expect.arrayContaining([
            'caught-failure',
            'chat-report-evidence-sweep-read',
          ]) as unknown,
        }),
      );
    });
  });
});
