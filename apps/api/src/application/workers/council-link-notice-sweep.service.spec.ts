import type { CouncilChapterInviteService } from '../services/affiliation/council-chapter-invite.service';
import type { CouncilLinkNoticeService } from '../services/affiliation/council-link-notice.service';
import { CouncilLinkNoticeSweepService } from './council-link-notice-sweep.service';

const NONE = { sent: 0, failed: 0 };

function sweepWith(notices: jest.Mock, invites: jest.Mock) {
  return new CouncilLinkNoticeSweepService(
    { sendDue: notices } as unknown as CouncilLinkNoticeService,
    { sendDue: invites } as unknown as CouncilChapterInviteService,
  );
}

describe('CouncilLinkNoticeSweepService', () => {
  it('sends the owed notices and invites each tick', async () => {
    const notices = jest.fn().mockResolvedValue({ sent: 1, failed: 0 });
    const invites = jest.fn().mockResolvedValue({ sent: 1, failed: 0 });
    await sweepWith(notices, invites).handleCouncilLinkNotices();
    expect(notices).toHaveBeenCalledTimes(1);
    expect(invites).toHaveBeenCalledTimes(1);
  });

  it('sends the invites even when the notices fail', async () => {
    const notices = jest.fn().mockRejectedValue(new Error('down'));
    const invites = jest.fn().mockResolvedValue(NONE);
    await sweepWith(notices, invites).handleCouncilLinkNotices();
    expect(invites).toHaveBeenCalledTimes(1);
  });

  it("doesn't start a tick while one is still running", async () => {
    let finish: () => void = () => undefined;
    const notices = jest.fn().mockReturnValue(
      new Promise((resolve) => {
        finish = () => resolve(NONE);
      }),
    );
    const sweep = sweepWith(notices, jest.fn().mockResolvedValue(NONE));
    const first = sweep.handleCouncilLinkNotices();
    await sweep.handleCouncilLinkNotices();
    finish();
    await first;
    expect(notices).toHaveBeenCalledTimes(1);
  });
});
