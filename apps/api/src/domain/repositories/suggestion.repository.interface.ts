import type {
  SuggestionCard,
  SuggestionState,
  SuggestionView,
} from '@repo/validation';
import type {
  ClaimedSuggestionMail,
  SuggestionAudience,
  SuggestionBlockRow,
  SuggestionCommentRow,
  SuggestionListResult,
  SuggestionReadResult,
  SuggestionReportRow,
  SuggestionRow,
  SuggestionViewer,
} from '../entities/suggestion.entity';

export const SUGGESTION_REPOSITORY = 'SUGGESTION_REPOSITORY';

/**
 * The suggestions board (#8869). It is one board for every chapter, so its
 * rows are read across chapters on purpose; who sees a name is decided in the
 * database (`suggestion_person`), from the viewer each read is given.
 */
export interface ISuggestionRepository {
  list(
    viewer: SuggestionViewer,
    page: {
      view: SuggestionView;
      query: string | null;
      limit: number;
      offset: number;
    },
  ): Promise<SuggestionListResult>;
  read(viewer: SuggestionViewer, id: string): Promise<SuggestionReadResult>;
  matches(
    viewer: SuggestionViewer,
    text: string,
    limit: number,
  ): Promise<SuggestionCard[]>;
  /** The row itself, merged or not. Null once removed. */
  find(id: string): Promise<SuggestionRow | null>;

  /** Null when they posted `dailyLimit` in the last day already. */
  create(
    viewer: SuggestionViewer,
    input: { title: string; details: string | null },
    dailyLimit: number,
  ): Promise<string | null>;
  /** False when it isn't theirs. */
  edit(
    id: string,
    authorId: string,
    input: { title: string; details: string | null },
  ): Promise<boolean>;
  /** False when it isn't theirs. What others merged into it stays up. */
  delete(id: string, authorId: string): Promise<boolean>;
  setState(id: string, state: SuggestionState | 'removed'): Promise<void>;
  /** True the first time only: its people hear that it was built once. */
  claimBuiltNotice(id: string): Promise<boolean>;
  /** False when either is gone or already merged. */
  merge(id: string, intoId: string): Promise<boolean>;

  addUpvote(id: string, viewer: SuggestionViewer): Promise<void>;
  removeUpvote(id: string, userId: string): Promise<void>;
  addComment(
    row: Pick<
      SuggestionCommentRow,
      'suggestion_id' | 'chapter_id' | 'author_id' | 'from_team' | 'body'
    >,
  ): Promise<void>;
  findComment(
    suggestionId: string,
    commentId: string,
  ): Promise<SuggestionCommentRow | null>;
  deleteComment(commentId: string): Promise<void>;

  /** The writer, and with `upvoters` everyone who upvoted it, but `exceptId`. */
  audience(
    id: string,
    upvoters: boolean,
    exceptId: string,
  ): Promise<SuggestionAudience[]>;

  /** Null when this person reported the same words already. */
  report(
    row: Pick<
      SuggestionReportRow,
      | 'suggestion_id'
      | 'comment_id'
      | 'about_id'
      | 'chapter_id'
      | 'reporter_user_id'
      | 'reported_user_id'
      | 'reported_text'
      | 'reason'
      | 'details'
    >,
  ): Promise<string | null>;
  /** Hides what `blocked` posts from `chapterId`, and nothing from another. */
  block(
    blockerId: string,
    blocked: { userId: string; chapterId: string },
  ): Promise<void>;
  /** Never who: only that there is one, and since when. */
  findBlocks(
    blockerId: string,
  ): Promise<Pick<SuggestionBlockRow, 'id' | 'created_at'>[]>;
  unblock(id: string, blockerId: string): Promise<void>;

  /** Emails due now, or the first try of the one just written. */
  claimMail(limit: number, id?: string): Promise<ClaimedSuggestionMail[]>;
  markMailed(mail: Pick<ClaimedSuggestionMail, 'kind' | 'id'>): Promise<void>;
}
