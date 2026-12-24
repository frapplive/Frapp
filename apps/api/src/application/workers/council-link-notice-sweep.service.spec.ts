import type { CouncilLinkNoticeService } from '../services/affiliation/council-link-notice.service';
import { CouncilLinkNoticeSweepService } from './council-link-notice-sweep.service';

describe('CouncilLinkNoticeSweepService', () => {
  it('sends the owed notices each tick', async () => {
    const sendDue = jest.fn().mockResolvedValue({ sent: 1, failed: 0 });
    const sweep = new CouncilLinkNoticeSweepService({
      sendDue,
    } as unknown as CouncilLinkNoticeService);
    await sweep.handleCouncilLinkNotices();
    expect(sendDue).toHaveBeenCalledTimes(1);
  });

  it("doesn't start a tick while one is still running", async () => {
    let finish: () => void = () => undefined;
    const sendDue = jest.fn().mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve({ sent: 0, failed: 0 });
      }),
    );
    const sweep = new CouncilLinkNoticeSweepService({
      sendDue,
    } as unknown as CouncilLinkNoticeService);
    const first = sweep.handleCouncilLinkNotices();
    await sweep.handleCouncilLinkNotices();
    finish();
    await first;
    expect(sendDue).toHaveBeenCalledTimes(1);
  });
});
