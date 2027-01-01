import { Test } from '@nestjs/testing';
import { SCHEDULED_JOBS_REPOSITORY } from '#domain/repositories/scheduled-jobs.repository.interface';
import { FindTimeEndingService } from '../services/find-time-ending.service';
import { FindTimeSweepService } from './find-time-sweep.service';

jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual<object>('@sentry/nestjs'),
  captureException: jest.fn(() => 'event-exception'),
  captureMessage: jest.fn(() => 'event-message'),
}));

/** The sweeps take `now`, so no test reads the wall clock. */
const NOW = new Date('2026-08-05T12:00:00Z');

describe('FindTimeSweepService', () => {
  let service: FindTimeSweepService;
  let findUnendedFindTimes: jest.Mock;
  let endFinished: jest.Mock;

  beforeEach(async () => {
    findUnendedFindTimes = jest.fn().mockResolvedValue([]);
    endFinished = jest.fn().mockResolvedValue({ ended: 0 });

    const mod = await Test.createTestingModule({
      providers: [
        FindTimeSweepService,
        {
          provide: SCHEDULED_JOBS_REPOSITORY,
          useValue: { findUnendedFindTimes },
        },
        { provide: FindTimeEndingService, useValue: { endFinished } },
      ],
    }).compile();

    service = mod.get(FindTimeSweepService);
  });

  describe('sweepFindTimes (#9181)', () => {
    it('hands every card still to end to the service that ends them', async () => {
      const rows = [{ id: 'card-1' }];
      findUnendedFindTimes.mockResolvedValue(rows);
      endFinished.mockResolvedValue({ ended: 1 });

      await expect(service.sweepFindTimes(NOW)).resolves.toEqual({ ended: 1 });
      expect(endFinished).toHaveBeenCalledWith(rows, NOW);
    });
  });
});
