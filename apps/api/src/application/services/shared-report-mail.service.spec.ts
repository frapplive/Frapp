import type { ConfigService } from '@nestjs/config';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type {
  ClaimedReportMail,
  IChatMessageReportRepository,
} from '#domain/repositories/chat-moderation.repository.interface';
import type { AnalyticsService } from './analytics.service';
import { SharedReportMailService } from './shared-report-mail.service';

const owed = (over: Partial<ClaimedReportMail> = {}): ClaimedReportMail => ({
  id: 'report-1',
  attempts: 1,
  reason: 'harassment',
  reporter_chapter_id: 'chapter-1',
  about: null,
  ...over,
});

function setup(claimed: ClaimedReportMail[]) {
  const repo = {
    claimMail: jest.fn().mockResolvedValue(claimed),
    markMailed: jest.fn().mockResolvedValue(undefined),
    reportDeclinedRequests: jest.fn().mockResolvedValue(0),
  };
  const email = { sendSharedReportEmail: jest.fn().mockResolvedValue(true) };
  const analytics = { trackForChapter: jest.fn().mockResolvedValue(undefined) };
  const service = new SharedReportMailService(
    repo as unknown as IChatMessageReportRepository,
    email as unknown as IEmailProvider,
    analytics as unknown as AnalyticsService,
    {
      get: (key: string) =>
        key === 'APP_URL' ? 'https://app.example.com' : undefined,
    } as unknown as ConfigService,
  );
  return { service, repo, email, analytics };
}

describe('SharedReportMailService', () => {
  it('links the team to the page, and is then owed no more', async () => {
    const { service, repo, email, analytics } = setup([owed()]);
    await service.sendNew('report-1', 'chapter-1');

    expect(repo.claimMail).toHaveBeenCalledWith(1, 'report-1');
    expect(email.sendSharedReportEmail).toHaveBeenCalledWith({
      reason: 'harassment',
      about: null,
      url: 'https://app.example.com/team/reports',
    });
    expect(repo.markMailed).toHaveBeenCalledWith('report-1');
    // Only the sweep looks: a sender could time it after a decline.
    expect(repo.reportDeclinedRequests).not.toHaveBeenCalled();
    expect(analytics.trackForChapter).toHaveBeenCalledWith(
      'reported-message-emailed',
      'chapter-1',
      { sent: true, attempt: 1 },
    );
  });

  it('never fails the report, and records that nothing went', async () => {
    const { service, repo, analytics } = setup([]);
    repo.claimMail.mockRejectedValue(new Error('down'));
    await expect(
      service.sendNew('report-1', 'chapter-1'),
    ).resolves.toBeUndefined();
    expect(analytics.trackForChapter).toHaveBeenCalledWith(
      'reported-message-emailed',
      'chapter-1',
      { sent: false, attempt: 0 },
    );
  });

  it("still sends one whose reporter's chapter was deleted", async () => {
    const { service, repo, analytics } = setup([
      owed({ reporter_chapter_id: null }),
    ]);
    await expect(service.sendDue()).resolves.toEqual({ sent: 1, failed: 0 });
    expect(repo.markMailed).toHaveBeenCalledWith('report-1');
    expect(analytics.trackForChapter).not.toHaveBeenCalled();
  });

  it('first reports whoever keeps being declined, then mails that too', async () => {
    const { service, repo, email, analytics } = setup([
      owed({ about: 'declines', reason: 'other', reporter_chapter_id: null }),
    ]);
    await expect(service.sendDue()).resolves.toEqual({ sent: 1, failed: 0 });
    expect(
      repo.reportDeclinedRequests.mock.invocationCallOrder[0],
    ).toBeLessThan(repo.claimMail.mock.invocationCallOrder[0]);
    expect(email.sendSharedReportEmail).toHaveBeenCalledWith(
      expect.objectContaining({ about: 'declines' }),
    );
    expect(analytics.trackForChapter).not.toHaveBeenCalled();
  });

  it('sends every other email when looking for them fails', async () => {
    const { service, repo } = setup([owed()]);
    repo.reportDeclinedRequests.mockRejectedValue(new Error('down'));
    await expect(service.sendDue()).resolves.toEqual({ sent: 1, failed: 0 });
    expect(repo.markMailed).toHaveBeenCalledWith('report-1');
  });

  it('leaves one that did not go owed', async () => {
    const { service, repo, email } = setup([owed()]);
    email.sendSharedReportEmail.mockResolvedValue(false);
    await expect(service.sendDue()).resolves.toEqual({ sent: 0, failed: 1 });
    expect(repo.markMailed).not.toHaveBeenCalled();
  });
});
