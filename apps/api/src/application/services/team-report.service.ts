import { Injectable } from '@nestjs/common';
import type { CouncilJob, SharedStopLength } from '@repo/validation';
import type { ChatReportReason } from '#domain/entities/chat-moderation.entity';

export const TEAM_REPORT_VIEWS = ['open', 'closed'] as const;
export type TeamReportViewName = (typeof TEAM_REPORT_VIEWS)[number];

/** Closed with nothing done, or with its message removed. */
export const TEAM_REPORT_STATUSES = ['open', 'reviewed', 'actioned'] as const;

export interface TeamReportPersonView {
  name: string;
  /** Null once that chapter is deleted. */
  chapter_name: string | null;
}

export interface TeamReportView {
  id: string;
  created_at: string;
  status: (typeof TEAM_REPORT_STATUSES)[number];
  reason: ChatReportReason;
  note: string | null;
  /** The message as it read when it was reported. */
  words: string | null;
  attachments: { count: number; kinds: string[] };
  message_gone: boolean;
  where: { council_name: string | null; job: CouncilJob | null };
  person: TeamReportPersonView | null;
  reported_by: TeamReportPersonView | null;
  stop: { until: string | null } | null;
  can_stop: boolean;
}

export interface TeamReportFileView {
  filename: string;
  content_type: string | null;
  byte_size: number | null;
  download_url: string;
}

export interface TeamReportPageView {
  reports: TeamReportView[];
  next: string | null;
}

/**
 * What's reported in the conversations between chapters, for Frapp's team
 * (`spec/behavior/chat/between-chapters.md`): no chapter's officers may judge
 * another's. `reviewerId` is on every method because a report about that
 * person, or on a message they reported, isn't theirs to see.
 */
@Injectable()
export class TeamReportService {
  readonly list: (
    reviewerId: string,
    page: { view: TeamReportViewName; before: string | null },
  ) => Promise<TeamReportPageView> = notBuilt;

  readonly attachments: (
    reviewerId: string,
    reportId: string,
  ) => Promise<TeamReportFileView[]> = notBuilt;

  readonly close: (
    reviewerId: string,
    reportId: string,
  ) => Promise<TeamReportView> = notBuilt;

  readonly removeMessage: (
    reviewerId: string,
    reportId: string,
  ) => Promise<TeamReportView> = notBuilt;

  /** Stops who was reported from writing to other chapters. */
  readonly stop: (
    reviewerId: string,
    reportId: string,
    length: SharedStopLength,
  ) => Promise<TeamReportView> = notBuilt;

  readonly liftStop: (reviewerId: string, reportId: string) => Promise<void> =
    notBuilt;
}

function notBuilt(): Promise<never> {
  return Promise.reject(new Error('TeamReportService is not built'));
}
