import type {
  ChatReportReason,
  ChatReportStatus,
  ReportedAttachment,
} from './chat-moderation.entity';

/**
 * What the database answers about conversations between chapters (#9340):
 * a council's job channels and its announcements.
 */

/** One row of `shared_conversations`. */
export interface SharedConversationRow {
  channel_id: string;
  council_id: string;
  council_name: string;
  /** Goes out through `tenantView`, never raw. */
  council_branding: Record<string, unknown> | null;
  type: 'COUNCIL_JOB' | 'COUNCIL_ANNOUNCEMENTS';
  /** In lower case, as `council_jobs()` has it. Null on announcements. */
  council_job: string | null;
  name: string;
  /** The caller sits in it for the council, not for a chapter. */
  speaks_for_council: boolean;
  /** Nothing older is theirs to read. Null is all of it. */
  since: string | null;
  officers: number;
  council_officers: number;
  /** Chapters with someone in it, the council not counted. */
  chapters: number;
  unread_count: number;
  mention_count: number;
  last_read_at: string | null;
  first_unread_at: string | null;
  latest: {
    message_id: string;
    sender_id: string | null;
    /** The sender is in nobody else's roster, so no app could name them. */
    sender_name: string | null;
    from_chapter_id: string | null;
    content: string;
    kind: string;
    created_at: string;
    attachment_count: number;
    has_gif: boolean;
  } | null;
}

/** `shared_conversation_people`'s answer. */
export interface SharedConversationPeople {
  people: {
    user_id: string;
    name: string;
    avatar_url: string | null;
    /** Null for a deleted account. */
    chapter_id: string | null;
    /** In it now. False is someone who left and whose words are still there. */
    here: boolean;
    council: boolean;
    title: string | null;
  }[];
  chapters: {
    id: string;
    name: string;
    kind: 'chapter' | 'council';
    /** Goes out through `tenantView`, never raw. */
    branding: Record<string, unknown> | null;
  }[];
}

/** One report to Frapp, as `frapp_reports` answers it to the team. */
export interface FrappReport {
  id: string;
  created_at: string;
  status: ChatReportStatus;
  reason: ChatReportReason;
  note: string | null;
  words: string | null;
  attachments: ReportedAttachment[];
  evidence_released_at: string | null;
  message_id: string | null;
  channel_id: string | null;
  message_gone: boolean;
  /** Null once the council or its channel is deleted, as are the next two. */
  council_id: string | null;
  council_name: string | null;
  /** Also null for announcements. */
  job: string | null;
  person_id: string | null;
  person_name: string | null;
  person_chapter_name: string | null;
  reported_by_name: string;
  reporter_chapter_id: string | null;
  reported_by_chapter_name: string | null;
  /** The stop in force now, if any. `until` null is until lifted. */
  stop: { until: string | null } | null;
  /** False without an account to stop. */
  can_stop: boolean;
}
