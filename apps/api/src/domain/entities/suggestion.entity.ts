import type {
  Suggestion,
  SuggestionCard,
  SuggestionState,
} from '@repo/validation';
import type { ChatReportReason } from './chat-moderation.entity';

/** A row of `suggestions`: also `merged` and `removed`, which no one is shown. */
export interface SuggestionRow {
  id: string;
  chapter_id: string;
  author_id: string;
  title: string;
  details: string | null;
  state: SuggestionState | 'merged' | 'removed';
  state_at: string | null;
  /** When its people heard it was built, so they hear once. */
  built_told_at: string | null;
  merged_into_id: string | null;
  edited_at: string | null;
  mail_due_at: string | null;
  mail_attempts: number;
  created_at: string;
}

export interface SuggestionUpvoteRow {
  suggestion_id: string;
  user_id: string;
  chapter_id: string;
  created_at: string;
}

export interface SuggestionCommentRow {
  id: string;
  suggestion_id: string;
  chapter_id: string;
  author_id: string;
  from_team: boolean;
  body: string;
  created_at: string;
}

/** Someone whose posts from `chapter_id`, another chapter, `blocker_user_id` hid. */
export interface SuggestionBlockRow {
  id: string;
  blocker_user_id: string;
  blocked_user_id: string;
  chapter_id: string;
  created_at: string;
}

export interface SuggestionReportRow {
  id: string;
  suggestion_id: string | null;
  comment_id: string | null;
  /** The comment's id, or the suggestion's: it stays when either is deleted. */
  about_id: string;
  chapter_id: string;
  reporter_user_id: string;
  reported_user_id: string;
  reported_text: string;
  reason: ChatReportReason;
  details: string | null;
  mail_due_at: string | null;
  mail_attempts: number;
  created_at: string;
}

/** Who is looking: `suggestion_person` decides what names they get from this. */
export interface SuggestionViewer {
  chapterId: string;
  userId: string;
  /** On Frapp's team, by the address Auth verified. */
  team: boolean;
}

/** What `suggestion_list` returns. */
export interface SuggestionListResult {
  items: SuggestionCard[];
  matching: number;
  total: number;
  unanswered: number | null;
}

/** What `suggestion_read` returns. */
export type SuggestionReadResult = Suggestion | null;

/** Who to tell, by the chapter their notice belongs to. */
export interface SuggestionAudience {
  chapter_id: string;
  user_ids: string[];
}

/** An email to Frapp's team that `claim_suggestion_mail` handed out. */
export interface ClaimedSuggestionMail {
  kind: 'suggestion' | 'report';
  id: string;
  /** Null for a report of something since deleted. */
  suggestion_id: string | null;
  attempts: number;
  title: string | null;
  /** The suggestion's details, or the reported words. */
  text: string | null;
  reason: ChatReportReason | null;
  note: string | null;
  by: string;
  chapter_id: string;
  chapter_name: string;
}
