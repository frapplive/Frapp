import type { PnmService } from '../services/pnm.service';
import { RecruitmentSeasonWorkerService } from './recruitment-season-worker.service';

describe('RecruitmentSeasonWorkerService', () => {
  it('moves the seasons whose dates have come, at the current time', async () => {
    const pnms = { advanceSeasons: jest.fn().mockResolvedValue(1) };
    const worker = new RecruitmentSeasonWorkerService(
      pnms as unknown as PnmService,
    );

    await worker.handleRecruitmentSeasons();

    expect(pnms.advanceSeasons).toHaveBeenCalledWith(expect.any(Date));
  });
});
