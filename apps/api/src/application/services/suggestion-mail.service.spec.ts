import type { ConfigService } from '@nestjs/config';
import type { IEmailProvider } from '#domain/adapters/email.interface';
import type { ClaimedSuggestionMail } from '#domain/entities/suggestion.entity';
import type { ISuggestionRepository } from '#domain/repositories/suggestion.repository.interface';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { SuggestionEmailSweepService } from '../workers/suggestion-email-sweep.service';
import type { AnalyticsService } from './analytics.service';
import type { SharedReportMailService } from './shared-report-mail.service';
import { SuggestionMailService } from './suggestion-mail.service';

jest.mock('../../infrastructure/observability/report-caught-failure', () => ({
  reportCaughtFailure: jest.fn(),
}));

const owed = (
  over: Partial<ClaimedSuggestionMail> = {},
): ClaimedSuggestionMail => ({
  kind: 'suggestion',
  id: 'suggestion-1',
  suggestion_id: 'suggestion-1',
  attempts: 1,
  title: 'Pin messages in a channel',
  text: null,
  reason: null,
  note: null,
  by: 'Jordan Ellis',
  chapter_id: 'chapter-1',
  chapter_name: 'Northfield',
  ...over,
});

function setup(claimed: ClaimedSuggestionMail[]) {
  const repo = {
    claimMail: jest.fn().mockResolvedValue(claimed),
    markMailed: jest.fn().mockResolvedValue(undefined),
  };
  const email = { sendSuggestionEmail: jest.fn().mockResolvedValue(true) };
  const analytics = { trackForChapter: jest.fn().mockResolvedValue(undefined) };
  const config = {
    get: (key: string) =>
      key === 'APP_URL' ? 'https://app.example.com' : undefined,
  };
  const service = new SuggestionMailService(
    repo as unknown as ISuggestionRepository,
    email as unknown as IEmailProvider,
    analytics as unknown as AnalyticsService,
    config as unknown as ConfigService,
  );
  return { service, repo, email, analytics };
}

describe('SuggestionMailService', () => {
  it('emails the one just written, with a link to it, and says it went', async () => {
    const mail = owed();
    const { service, repo, email, analytics } = setup([mail]);
    await service.sendNew('suggestion-1', 'chapter-1');
    expect(repo.claimMail).toHaveBeenCalledWith(1, 'suggestion-1');
    expect(email.sendSuggestionEmail).toHaveBeenCalledWith({
      mail,
      url: 'https://app.example.com/suggestions?suggestion=suggestion-1',
    });
    expect(repo.markMailed).toHaveBeenCalledWith(mail);
    expect(analytics.trackForChapter).toHaveBeenCalledWith(
      'suggestion-emailed',
      'chapter-1',
      { of: 'suggestion', sent: true, attempt: 1 },
    );
  });

  it('leaves one that did not go owed, for the sweep', async () => {
    const { service, repo, email, analytics } = setup([owed()]);
    email.sendSuggestionEmail.mockResolvedValue(false);
    await service.sendNew('suggestion-1', 'chapter-1');
    expect(repo.markMailed).not.toHaveBeenCalled();
    expect(analytics.trackForChapter).toHaveBeenCalledWith(
      'suggestion-emailed',
      'chapter-1',
      { of: 'suggestion', sent: false, attempt: 1 },
    );
  });

  it('never fails the post it belongs to, and records that nothing went', async () => {
    const { service, repo, analytics } = setup([]);
    repo.claimMail.mockRejectedValue(new Error('down'));
    await expect(
      service.sendNew('suggestion-1', 'chapter-1'),
    ).resolves.toBeUndefined();
    expect(analytics.trackForChapter).toHaveBeenCalledWith(
      'suggestion-emailed',
      'chapter-1',
      { sent: false, attempt: 0 },
    );
  });

  it('one that throws does not stop the rest', async () => {
    const report = owed({
      kind: 'report',
      id: 'r1',
      suggestion_id: null,
      attempts: 6,
      chapter_id: 'chapter-2',
    });
    const { service, repo, email, analytics } = setup([owed(), report]);
    email.sendSuggestionEmail.mockRejectedValueOnce(new Error('refused'));
    await expect(service.sendDue()).resolves.toEqual({ sent: 1, failed: 1 });
    expect(email.sendSuggestionEmail).toHaveBeenLastCalledWith({
      mail: report,
      url: 'https://app.example.com/suggestions',
    });
    expect(repo.markMailed).toHaveBeenCalledTimes(1);
    // Each try is recorded, the sweep's as much as the first.
    expect(analytics.trackForChapter.mock.calls).toEqual(
      expect.arrayContaining([
        [
          'suggestion-emailed',
          'chapter-1',
          { of: 'suggestion', sent: false, attempt: 1 },
        ],
        [
          'suggestion-emailed',
          'chapter-2',
          { of: 'report', sent: true, attempt: 6 },
        ],
      ]),
    );
  });
});

describe('SuggestionEmailSweepService', () => {
  const nothing = { sent: 0, failed: 0 };
  const sweep = (suggestions: jest.Mock, reports: jest.Mock) =>
    new SuggestionEmailSweepService(
      { sendDue: suggestions } as unknown as SuggestionMailService,
      { sendDue: reports } as unknown as SharedReportMailService,
    ).handleSuggestionEmails();

  it("sends each kind the team is owed when the other's sweep fails", async () => {
    const works = jest.fn().mockResolvedValue(nothing);
    const fails = jest.fn().mockRejectedValue(new Error('down'));

    await sweep(fails, works);
    await sweep(works, fails);
    expect(works).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['suggestions', [true, false]],
    ['reports', [false, true]],
    ['suggestions,reports', [true, true]],
  ])('reports each sweep that fails: %s', async (failing, [first, second]) => {
    const report = jest.mocked(reportCaughtFailure);
    report.mockClear();
    const due = (fails: boolean, reason: string) =>
      fails
        ? jest.fn().mockRejectedValue(new Error(reason))
        : jest.fn().mockResolvedValue(nothing);

    await sweep(due(first, 'suggestions'), due(second, 'reports'));
    expect(
      report.mock.calls
        .map(([, { error }]) => (error as Error).message)
        .sort()
        .reverse()
        .join(),
    ).toBe(failing);
    expect(new Set(report.mock.calls.map(([, { site }]) => site)).size).toBe(
      report.mock.calls.length,
    );
  });

  it('skips a tick while the last is still sending, and runs again after a failure', async () => {
    let finish: (value: { sent: number; failed: number }) => void = () => {};
    const sendDue = jest
      .fn()
      .mockImplementationOnce(
        () => new Promise((resolve) => (finish = resolve)),
      )
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValue(nothing);
    const sweep = new SuggestionEmailSweepService(
      { sendDue } as unknown as SuggestionMailService,
      {
        sendDue: jest.fn().mockResolvedValue(nothing),
      } as unknown as SharedReportMailService,
    );

    const first = sweep.handleSuggestionEmails();
    await sweep.handleSuggestionEmails();
    expect(sendDue).toHaveBeenCalledTimes(1);
    finish({ sent: 1, failed: 0 });
    await first;

    await sweep.handleSuggestionEmails().catch(() => undefined);
    await sweep.handleSuggestionEmails();
    expect(sendDue).toHaveBeenCalledTimes(3);
  });
});
