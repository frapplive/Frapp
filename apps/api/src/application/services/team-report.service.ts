import { Inject, Injectable } from '@nestjs/common';
import {
  councilJobOf,
  type CouncilJob,
  type SharedStopLength,
  type TeamReportKind,
  type TeamReportStatus,
  type TeamReportViewName,
} from '@repo/validation';
import type {
  ChatReportReason,
  ReportedAttachmentWithUrl,
} from '#domain/entities/chat-moderation.entity';
import type { FrappReport } from '#domain/entities/shared-conversation.entity';
import { ConflictError, NotFoundError } from '#domain/errors/domain-error';
import {
  CHAT_MESSAGE_REPORT_REPOSITORY,
  FRAPP_QUEUE,
  type IChatMessageReportRepository,
} from '#domain/repositories/chat-moderation.repository.interface';
import {
  SHARED_CONVERSATION_REPOSITORY,
  type ISharedConversationRepository,
} from '#domain/repositories/shared-conversation.repository.interface';
import { AnalyticsService } from './analytics.service';
import { ChatReportService } from './chat-report.service';

const PAGE_SIZE = 50;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export interface TeamReportPersonView {
  name: string;
  /** Null once that chapter is deleted. */
  chapter_name: string | null;
}

export interface TeamReportView {
  id: string;
  created_at: string;
  status: TeamReportStatus;
  closed_at: string | null;
  reason: ChatReportReason;
  note: string | null;
  /**
   * One message, the person in a conversation of two, a request, or someone
   * whose requests keep being declined.
   */
  kind: TeamReportKind;
  /** The message or request as it read when it was reported. */
  words: string | null;
  /** The last that person wrote, oldest first. Empty for one message. */
  messages: { words: string; created_at: string }[];
  attachments: { count: number; kinds: string[] };
  message_gone: boolean;
  where: {
    council_name: string | null;
    job: CouncilJob | null;
    /** A conversation between two people. */
    direct: boolean;
    group: boolean;
  };
  person: TeamReportPersonView | null;
  /** Null for `declines`, which nobody reported. */
  reported_by: TeamReportPersonView | null;
  stop: { until: string | null } | null;
  can_stop: boolean;
}

export interface TeamReportPageView {
  reports: TeamReportView[];
  next: string | null;
}

/**
 * What's reported in the conversations between chapters, for Frapp's team
 * (`spec/behavior/chat/between-chapters.md`): no chapter's officers may judge
 * another's. `reviewerId` is on every method because a report about that
 * person, or on a message they reported, isn't theirs to see, so each one
 * reads the report through {@link load} before it does anything.
 */
@Injectable()
export class TeamReportService {
  constructor(
    @Inject(CHAT_MESSAGE_REPORT_REPOSITORY)
    private readonly reports: IChatMessageReportRepository,
    @Inject(SHARED_CONVERSATION_REPOSITORY)
    private readonly shared: ISharedConversationRepository,
    private readonly handling: ChatReportService,
    private readonly analytics: AnalyticsService,
  ) {}

  async list(
    reviewerId: string,
    { view, before }: { view: TeamReportViewName; before: string | null },
  ): Promise<TeamReportPageView> {
    // One more than a page, which says whether there is another.
    const found = await this.reports.findFrappReports(reviewerId, {
      open: view === 'open',
      before,
      limit: PAGE_SIZE + 1,
    });
    const page = found.slice(0, PAGE_SIZE);
    return {
      reports: page.map(reportView),
      next: found.length > PAGE_SIZE ? page[page.length - 1].created_at : null,
    };
  }

  async attachments(
    reviewerId: string,
    reportId: string,
  ): Promise<ReportedAttachmentWithUrl[]> {
    await this.load(reviewerId, reportId);
    return this.handling.listReportEvidence(reportId, FRAPP_QUEUE, reviewerId);
  }

  async close(reviewerId: string, reportId: string): Promise<TeamReportView> {
    const report = await this.load(reviewerId, reportId);
    await this.handling.resolveReport(
      reportId,
      FRAPP_QUEUE,
      'reviewed',
      reviewerId,
    );
    await this.record('reported-message-closed', report);
    return this.reread(reviewerId, reportId);
  }

  async removeMessage(
    reviewerId: string,
    reportId: string,
  ): Promise<TeamReportView> {
    const report = await this.load(reviewerId, reportId);
    if (kindOf(report) !== 'message') {
      throw new ConflictError('This report has no message to remove');
    }
    const removal = await this.handling.removeReportedMessage(
      reportId,
      FRAPP_QUEUE,
      reviewerId,
      // Null between two people, whose conversation no council owns.
      report.council_id,
    );
    await this.record('reported-message-removed', report, {
      already_deleted: removal.message_already_deleted,
    });
    return this.reread(reviewerId, reportId);
  }

  /** Stops who was reported from writing to other chapters. */
  async stop(
    reviewerId: string,
    reportId: string,
    length: SharedStopLength,
  ): Promise<TeamReportView> {
    const report = await this.load(reviewerId, reportId);
    if (!report.can_stop || !report.person_id) {
      throw new ConflictError('Their account was deleted');
    }
    await this.shared.stop({
      user_id: report.person_id,
      until:
        length === 'week' ? new Date(Date.now() + WEEK_MS).toISOString() : null,
      stopped_by: reviewerId,
      report_id: reportId,
    });
    await this.record('reported-person-stopped', report, { for: length });
    return this.reread(reviewerId, reportId);
  }

  async liftStop(reviewerId: string, reportId: string): Promise<void> {
    const report = await this.load(reviewerId, reportId);
    if (!report.person_id) return;
    await this.shared.liftStop(report.person_id);
    await this.record('reported-person-stop-lifted', report);
  }

  private async load(
    reviewerId: string,
    reportId: string,
  ): Promise<FrappReport> {
    const report = await this.reports.findFrappReport(reviewerId, reportId);
    if (!report) throw new NotFoundError('Report not found');
    return report;
  }

  private async reread(
    reviewerId: string,
    reportId: string,
  ): Promise<TeamReportView> {
    return reportView(await this.load(reviewerId, reportId));
  }

  /** Under the reporter's chapter, since the team acts from none. */
  private async record(
    event: string,
    { reporter_chapter_id }: FrappReport,
    properties?: Record<string, string | boolean>,
  ): Promise<void> {
    if (!reporter_chapter_id) return;
    await this.analytics.trackForChapter(
      event,
      reporter_chapter_id,
      properties,
    );
  }
}

function kindOf({ about, messages }: FrappReport): TeamReportKind {
  return about ?? (messages ? 'conversation' : 'message');
}

/** Built field by field: the row also has ids and where its files are kept. */
function reportView(report: FrappReport): TeamReportView {
  const kind = kindOf(report);
  return {
    id: report.id,
    created_at: report.created_at,
    status: report.status as TeamReportStatus,
    closed_at: report.closed_at,
    reason: report.reason,
    note: report.note,
    kind,
    words: report.words,
    messages: (report.messages ?? []).map(({ content, created_at }) => ({
      words: content,
      created_at,
    })),
    attachments: {
      count: report.attachments.length,
      kinds: [
        ...new Set(
          report.attachments.flatMap(({ content_type }) => content_type ?? []),
        ),
      ],
    },
    // A conversation is copies, with no message to lose. A request and `declines`
    // stay gone, or a web build that doesn't know them offers to remove one.
    message_gone: kind !== 'conversation' && report.message_gone,
    where: {
      council_name: report.council_name,
      job: councilJobOf(report.job),
      direct: report.channel_type === 'SHARED_DM',
      group: report.channel_type === 'SHARED_GROUP',
    },
    person:
      report.can_stop && report.person_name
        ? { name: report.person_name, chapter_name: report.person_chapter_name }
        : null,
    reported_by: report.reported_by_name
      ? {
          name: report.reported_by_name,
          chapter_name: report.reported_by_chapter_name,
        }
      : null,
    stop: report.stop,
    can_stop: report.can_stop,
  };
}
