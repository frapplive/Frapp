import type { FrappReport } from '#domain/entities/shared-conversation.entity';
import { ConflictError, NotFoundError } from '#domain/errors/domain-error';
import {
  FRAPP_QUEUE,
  type IChatMessageReportRepository,
} from '#domain/repositories/chat-moderation.repository.interface';
import type { ISharedConversationRepository } from '#domain/repositories/shared-conversation.repository.interface';
import type { AnalyticsService } from './analytics.service';
import type { ChatReportService } from './chat-report.service';
import { TeamReportService } from './team-report.service';

const REVIEWER = 'user-frapp';
const AT = '2026-12-20T00:00:00.000Z';

const report = (over: Partial<FrappReport> = {}): FrappReport => ({
  id: 'report-1',
  created_at: AT,
  status: 'open',
  about: null,
  reason: 'harassment',
  note: 'Again',
  words: 'go away',
  attachments: [],
  evidence_released_at: null,
  closed_at: null,
  message_id: 'message-1',
  channel_id: 'channel-1',
  channel_type: 'COUNCIL_JOB',
  messages: null,
  message_gone: false,
  council_id: 'council-1',
  council_name: 'State IFC',
  job: 'president',
  person_id: 'user-reported',
  person_name: 'Jordan Ellis',
  person_chapter_name: 'Alpha Beta',
  reported_by_name: 'Sam Reyes',
  reporter_chapter_id: 'chapter-1',
  reported_by_chapter_name: 'Gamma Delta',
  stop: null,
  can_stop: true,
  ...over,
});

function setup(found: FrappReport | null) {
  const repo = {
    findFrappReport: jest.fn().mockResolvedValue(found),
    findFrappReports: jest.fn().mockResolvedValue(found ? [found] : []),
  };
  const shared = {
    stop: jest.fn().mockResolvedValue(undefined),
    liftStop: jest.fn().mockResolvedValue(undefined),
  };
  const handling = {
    listReportEvidence: jest.fn().mockResolvedValue([]),
    resolveReport: jest.fn().mockResolvedValue(undefined),
    removeReportedMessage: jest
      .fn()
      .mockResolvedValue({ message_already_deleted: false }),
  };
  const analytics = { trackForChapter: jest.fn().mockResolvedValue(undefined) };
  const service = new TeamReportService(
    repo as unknown as IChatMessageReportRepository,
    shared as unknown as ISharedConversationRepository,
    handling as unknown as ChatReportService,
    analytics as unknown as AnalyticsService,
  );
  return { service, repo, shared, handling, analytics };
}

describe('TeamReportService', () => {
  it("answers 404 and does nothing for a report the reviewer isn't shown", async () => {
    const { service, shared, handling, analytics } = setup(null);
    for (const act of [
      () => service.attachments(REVIEWER, 'report-1'),
      () => service.close(REVIEWER, 'report-1'),
      () => service.removeMessage(REVIEWER, 'report-1'),
      () => service.stop(REVIEWER, 'report-1', 'week'),
      () => service.liftStop(REVIEWER, 'report-1'),
    ]) {
      await expect(act()).rejects.toThrow(NotFoundError);
    }
    for (const done of [
      ...Object.values(handling),
      ...Object.values(shared),
      analytics.trackForChapter,
    ]) {
      expect(done).not.toHaveBeenCalled();
    }
  });

  it('gives the page no user id, and nothing about where a file is kept', async () => {
    const file = {
      bucket: 'chat',
      storage_path: 'chapters/council-1/chat/channel-1/a.png',
      filename: 'a.png',
      content_type: 'image/png',
      byte_size: 1,
    };
    const { service } = setup(
      report({
        attachments: [file, file, { ...file, content_type: null }],
      }),
    );
    const { reports } = await service.list(REVIEWER, {
      view: 'open',
      before: null,
    });
    expect(reports[0]).toMatchObject({
      attachments: { count: 3, kinds: ['image/png'] },
      kind: 'message',
      messages: [],
      where: { council_name: 'State IFC', job: 'President', direct: false },
      person: { name: 'Jordan Ellis', chapter_name: 'Alpha Beta' },
      reported_by: { name: 'Sam Reyes', chapter_name: 'Gamma Delta' },
    });
    expect(JSON.stringify(reports[0])).not.toMatch(
      /user-|channel-|message-1|council-1|storage/,
    );
  });

  it('names nobody once the account is deleted, and can stop nobody', async () => {
    const { service, shared } = setup(
      report({ can_stop: false, person_name: 'Deleted User' }),
    );
    const { reports } = await service.list(REVIEWER, {
      view: 'open',
      before: null,
    });
    expect(reports[0]).toMatchObject({ person: null, can_stop: false });
    await expect(service.stop(REVIEWER, 'report-1', 'week')).rejects.toThrow(
      ConflictError,
    );
    expect(shared.stop).not.toHaveBeenCalled();
  });

  it('says where the next page starts only when there is one', async () => {
    const { service, repo } = setup(null);
    const rows = Array.from({ length: 51 }, (_, n) =>
      report({ id: `report-${n}`, created_at: `at-${n}` }),
    );
    repo.findFrappReports.mockResolvedValue(rows);
    const first = await service.list(REVIEWER, { view: 'open', before: null });
    expect(first.reports).toHaveLength(50);
    expect(first.next).toBe('at-49');

    repo.findFrappReports.mockResolvedValue(rows.slice(0, 50));
    const last = await service.list(REVIEWER, {
      view: 'closed',
      before: 'at-49',
    });
    expect(last.reports).toHaveLength(50);
    expect(last.next).toBeNull();
    expect(repo.findFrappReports).toHaveBeenLastCalledWith(REVIEWER, {
      open: false,
      before: 'at-49',
      limit: 51,
    });
  });

  it("closes one in Frapp's queue and answers it as it stands then", async () => {
    const { service, repo, handling, analytics } = setup(report());
    repo.findFrappReport
      .mockResolvedValueOnce(report())
      .mockResolvedValueOnce(report({ status: 'reviewed', closed_at: AT }));

    await expect(service.close(REVIEWER, 'report-1')).resolves.toMatchObject({
      status: 'reviewed',
      closed_at: AT,
    });
    expect(handling.resolveReport).toHaveBeenCalledWith(
      'report-1',
      FRAPP_QUEUE,
      'reviewed',
      REVIEWER,
    );
    expect(analytics.trackForChapter).toHaveBeenCalledWith(
      'reported-message-closed',
      'chapter-1',
      undefined,
    );
  });

  it("removes the message from the council's channel, or from two people's own", async () => {
    const { service, repo, handling } = setup(report());
    await service.removeMessage(REVIEWER, 'report-1');
    expect(handling.removeReportedMessage).toHaveBeenCalledWith(
      'report-1',
      FRAPP_QUEUE,
      REVIEWER,
      'council-1',
    );

    repo.findFrappReport.mockResolvedValue(
      report({
        council_id: null,
        council_name: null,
        channel_type: 'SHARED_DM',
        job: null,
      }),
    );
    const view = await service.removeMessage(REVIEWER, 'report-1');
    expect(view.where).toEqual({
      council_name: null,
      job: null,
      direct: true,
      group: false,
    });
    // Null and never left out, which would stand for a chapter's own queue.
    expect(handling.removeReportedMessage).toHaveBeenLastCalledWith(
      'report-1',
      FRAPP_QUEUE,
      REVIEWER,
      null,
    );
  });

  it('says a message was in a group, which is no conversation of two', async () => {
    const { service } = setup(
      report({
        council_id: null,
        council_name: null,
        channel_type: 'SHARED_GROUP',
        job: null,
      }),
    );
    const { reports } = await service.list(REVIEWER, {
      view: 'open',
      before: null,
    });
    expect(reports[0].where).toMatchObject({ direct: false, group: true });
  });

  it('shows what was said in a reported conversation, which has no message to remove', async () => {
    const said = (id: string, content: string) => ({
      id,
      content,
      kind: 'text' as const,
      created_at: AT,
    });
    const { service, handling } = setup(
      report({
        words: null,
        message_id: null,
        message_gone: true,
        messages: [said('message-1', 'hey'), said('message-2', 'answer me')],
        channel_type: 'SHARED_DM',
        council_id: null,
        council_name: null,
        job: null,
      }),
    );
    const { reports } = await service.list(REVIEWER, {
      view: 'open',
      before: null,
    });
    expect(reports[0]).toMatchObject({
      kind: 'conversation',
      words: null,
      message_gone: false,
      messages: [
        { words: 'hey', created_at: AT },
        { words: 'answer me', created_at: AT },
      ],
      where: {
        council_name: null,
        job: null,
        direct: true,
        group: false,
      },
    });
    expect(JSON.stringify(reports[0])).not.toMatch(/user-|channel-|message-1/);

    await expect(service.removeMessage(REVIEWER, 'report-1')).rejects.toThrow(
      ConflictError,
    );
    expect(handling.removeReportedMessage).not.toHaveBeenCalled();
  });

  it('shows a request as one, from no conversation and with nothing to remove', async () => {
    const { service, handling } = setup(
      report({
        about: 'request',
        words: 'Joint philanthropy?',
        message_id: null,
        channel_id: null,
        channel_type: null,
        council_id: null,
        council_name: null,
        job: null,
        message_gone: true,
      }),
    );
    const { reports } = await service.list(REVIEWER, {
      view: 'open',
      before: null,
    });
    expect(reports[0]).toMatchObject({
      kind: 'request',
      words: 'Joint philanthropy?',
      messages: [],
      message_gone: true,
      where: { council_name: null, job: null, direct: false },
      reported_by: { name: 'Sam Reyes', chapter_name: 'Gamma Delta' },
    });
    await expect(service.removeMessage(REVIEWER, 'report-1')).rejects.toThrow(
      ConflictError,
    );
    expect(handling.removeReportedMessage).not.toHaveBeenCalled();
  });

  it('shows someone whose requests keep being declined, whom nobody reported and the team can stop', async () => {
    const { service, shared, handling } = setup(
      report({
        about: 'declines',
        reason: 'other',
        note: null,
        words: null,
        message_id: null,
        channel_id: null,
        channel_type: null,
        council_id: null,
        council_name: null,
        job: null,
        message_gone: true,
        reported_by_name: null,
        reporter_chapter_id: null,
        reported_by_chapter_name: null,
      }),
    );
    const { reports } = await service.list(REVIEWER, {
      view: 'open',
      before: null,
    });
    expect(reports[0]).toMatchObject({
      kind: 'declines',
      words: null,
      messages: [],
      message_gone: true,
      where: { council_name: null, job: null, direct: false },
      person: { name: 'Jordan Ellis', chapter_name: 'Alpha Beta' },
      reported_by: null,
    });
    await expect(service.removeMessage(REVIEWER, 'report-1')).rejects.toThrow(
      ConflictError,
    );
    expect(handling.removeReportedMessage).not.toHaveBeenCalled();

    await service.stop(REVIEWER, 'report-1', 'week');
    await service.close(REVIEWER, 'report-1');
    expect(shared.stop).toHaveBeenCalledTimes(1);
    expect(handling.resolveReport).toHaveBeenCalledTimes(1);
  });

  it('stops who wrote it for seven days or with no end, and never closes it', async () => {
    jest.useFakeTimers({ now: Date.parse(AT) });
    try {
      const { service, shared, handling, analytics } = setup(report());
      await service.stop(REVIEWER, 'report-1', 'week');
      await service.stop(REVIEWER, 'report-1', 'until_lifted');
      const stopped = {
        user_id: 'user-reported',
        stopped_by: REVIEWER,
        report_id: 'report-1',
      };
      expect(shared.stop.mock.calls).toEqual([
        [{ ...stopped, until: '2026-12-27T00:00:00.000Z' }],
        [{ ...stopped, until: null }],
      ]);
      expect(handling.resolveReport).not.toHaveBeenCalled();
      expect(analytics.trackForChapter).toHaveBeenLastCalledWith(
        'reported-person-stopped',
        'chapter-1',
        { for: 'until_lifted' },
      );
    } finally {
      jest.useRealTimers();
    }
  });

  it("lifts the stop on who wrote it, with the reporter's chapter gone too", async () => {
    const { service, shared, analytics } = setup(
      report({ reporter_chapter_id: null }),
    );
    await service.liftStop(REVIEWER, 'report-1');
    expect(shared.liftStop).toHaveBeenCalledWith('user-reported');
    expect(analytics.trackForChapter).not.toHaveBeenCalled();
  });
});
