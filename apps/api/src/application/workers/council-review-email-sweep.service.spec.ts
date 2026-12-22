import type { CouncilReviewService } from '../services/council-review.service';
import { CouncilReviewEmailSweepService } from './council-review-email-sweep.service';

describe('CouncilReviewEmailSweepService', () => {
  it('tries the owed review emails each tick', async () => {
    const sendDue = jest.fn().mockResolvedValue({ sent: 1, failed: 0 });
    const sweep = new CouncilReviewEmailSweepService({
      sendDue,
    } as unknown as CouncilReviewService);
    await sweep.handleCouncilReviewEmails();
    expect(sendDue).toHaveBeenCalledTimes(1);
  });

  it("doesn't start a tick while one is still running", async () => {
    let finish: () => void = () => undefined;
    const sendDue = jest.fn().mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve({ sent: 0, failed: 0 });
      }),
    );
    const sweep = new CouncilReviewEmailSweepService({
      sendDue,
    } as unknown as CouncilReviewService);
    const first = sweep.handleCouncilReviewEmails();
    await sweep.handleCouncilReviewEmails();
    finish();
    await first;
    expect(sendDue).toHaveBeenCalledTimes(1);
  });
});
