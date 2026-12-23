import { Inject, Injectable } from '@nestjs/common';
import {
  SUGGESTION_BLOCK_REFUSED_CODE,
  SUGGESTION_DAILY_LIMIT_CODE,
  SUGGESTION_NOT_FOUND_CODE,
  SUGGESTIONS_PAGE_SIZE,
  SUGGESTIONS_PER_DAY,
  suggestionDraftProblem,
  suggestionFromDraft,
  type AnalyticsProperties,
  type Suggestion,
  type SuggestionCard,
  type SuggestionDraft,
  type SuggestionPerson,
  type SuggestionView,
} from '@repo/validation';
import { frappTeamEmails } from '../../config/frapp-team-config';
import type { ChatReportReason } from '#domain/entities/chat-moderation.entity';
import type {
  SuggestionBlockRow,
  SuggestionRow,
  SuggestionViewer,
} from '#domain/entities/suggestion.entity';
import {
  InvalidInputError,
  NotFoundError,
  RateLimitedError,
} from '#domain/errors/domain-error';
import {
  MEMBER_REPOSITORY,
  type IMemberRepository,
} from '#domain/repositories/member.repository.interface';
import {
  SUGGESTION_REPOSITORY,
  type ISuggestionRepository,
} from '#domain/repositories/suggestion.repository.interface';
import { AnalyticsService } from './analytics.service';
import { ChatBlockService } from './chat-block.service';
import { ProfilePhotoUrlService } from './profile-photo-url.service';
import { SuggestionMailService } from './suggestion-mail.service';

const MATCHES_SHOWN = 3;

export interface SuggestionPage {
  /** Whether the viewer is on Frapp's team, so gets its view and its tools. */
  team: boolean;
  /** The view these are, which the board picks when it wasn't asked for one. */
  view: SuggestionView;
  items: SuggestionCard[];
  /** How many this view, or this search, holds. */
  matching: number;
  /** How many there are in all. */
  total: number;
  /** How many wait on an answer. Only for Frapp's team. */
  unanswered: number | null;
  next_offset: number | null;
}

/**
 * The suggestions board (#8869; `spec/behavior/suggestions.md`). Every
 * chapter's members read, upvote and comment on the same suggestions.
 *
 * Names stay in a chapter (Paul, 2026-12-23), and the database decides that,
 * not this service: every answer here is what `suggestion_read`,
 * `suggestion_list` or `suggestion_matches` gave this viewer. Nothing else
 * read here may be answered with, a row from `find` above all.
 */
@Injectable()
export class SuggestionService {
  private readonly teamEmails = frappTeamEmails();

  constructor(
    @Inject(SUGGESTION_REPOSITORY)
    private readonly suggestions: ISuggestionRepository,
    @Inject(MEMBER_REPOSITORY) private readonly members: IMemberRepository,
    private readonly chatBlocks: ChatBlockService,
    private readonly photos: ProfilePhotoUrlService,
    private readonly mail: SuggestionMailService,
    private readonly analytics: AnalyticsService,
  ) {}

  /** `email` is the address Auth verified for this sign-in, or null. */
  viewer(
    chapterId: string,
    userId: string,
    email: string | null,
  ): SuggestionViewer {
    return {
      chapterId,
      userId,
      team: !!email && this.teamEmails.has(email.trim().toLowerCase()),
    };
  }

  // Reads ----------------------------------------------------------------------

  /** With no `view`, the one the board opens on. */
  async list(
    viewer: SuggestionViewer,
    page: { view: SuggestionView | null; query: string | null; offset: number },
  ): Promise<SuggestionPage> {
    // Unanswered is Frapp's team's own: a link to it opens the usual list.
    const asked = page.view === 'unanswered' && !viewer.team ? null : page.view;
    const view = asked ?? (viewer.team ? 'unanswered' : 'top');
    const found = await this.suggestions.list(viewer, {
      ...page,
      view,
      limit: SUGGESTIONS_PAGE_SIZE,
    });
    const next = page.offset + found.items.length;
    return {
      team: viewer.team,
      view,
      items: await this.withPhotos(found.items),
      matching: found.matching,
      total: found.total,
      unanswered: found.unanswered,
      next_offset:
        found.items.length > 0 && next < found.matching ? next : null,
    };
  }

  async read(viewer: SuggestionViewer, id: string): Promise<Suggestion> {
    const suggestion = await this.suggestions.read(viewer, id);
    if (!suggestion) throw gone();
    const [signed] = await this.withPhotos([suggestion]);
    return signed;
  }

  async matches(
    viewer: SuggestionViewer,
    text: string,
  ): Promise<SuggestionCard[]> {
    return this.withPhotos(
      await this.suggestions.matches(viewer, text, MATCHES_SHOWN),
    );
  }

  /** The row itself, for what is about its own words or its own writer. */
  async itself(id: string): Promise<SuggestionRow> {
    const row = await this.suggestions.find(id);
    if (!row) throw gone();
    return row;
  }

  /** What an upvote, a comment or an answer lands on: where `id` went, if it was merged. */
  async target(id: string): Promise<SuggestionRow> {
    const row = await this.itself(id);
    // One step only: `suggestion_merge` points earlier merges at the last one.
    return row.merged_into_id ? this.itself(row.merged_into_id) : row;
  }

  // Writing --------------------------------------------------------------------

  async post(
    viewer: SuggestionViewer,
    draft: SuggestionDraft,
  ): Promise<Suggestion> {
    const input = checked(draft);
    const id = await this.suggestions.create(
      viewer,
      input,
      SUGGESTIONS_PER_DAY,
    );
    if (!id) {
      this.record('suggestion-refused', viewer, { reason: 'daily_limit' });
      throw new RateLimitedError({
        code: SUGGESTION_DAILY_LIMIT_CODE,
        message: `You can post ${SUGGESTIONS_PER_DAY} suggestions a day.`,
      });
    }
    this.record('suggestion-posted', viewer, {
      has_details: input.details !== null,
    });
    void this.mail.sendNew(id, viewer.chapterId);
    return this.read(viewer, id);
  }

  async edit(
    viewer: SuggestionViewer,
    id: string,
    draft: SuggestionDraft,
  ): Promise<Suggestion> {
    if (!(await this.suggestions.edit(id, viewer.userId, checked(draft)))) {
      throw gone();
    }
    this.record('suggestion-edited', viewer);
    return this.read(viewer, id);
  }

  /** The writer's own goes for good. What others had merged into it stays up. */
  async delete(viewer: SuggestionViewer, id: string): Promise<void> {
    if (!(await this.suggestions.delete(id, viewer.userId))) throw gone();
    this.record('suggestion-deleted', viewer);
  }

  async upvote(viewer: SuggestionViewer, id: string): Promise<Suggestion> {
    const target = await this.target(id);
    await this.suggestions.addUpvote(target.id, viewer);
    this.record('suggestion-upvoted', viewer);
    return this.read(viewer, target.id);
  }

  async removeUpvote(
    viewer: SuggestionViewer,
    id: string,
  ): Promise<Suggestion> {
    const target = await this.target(id);
    await this.suggestions.removeUpvote(target.id, viewer.userId);
    this.record('suggestion-upvote-removed', viewer);
    return this.read(viewer, target.id);
  }

  async comment(
    viewer: SuggestionViewer,
    id: string,
    body: string,
  ): Promise<Suggestion> {
    const target = await this.target(id);
    await this.suggestions.addComment({
      suggestion_id: target.id,
      chapter_id: viewer.chapterId,
      author_id: viewer.userId,
      from_team: false,
      body: body.trim(),
    });
    this.record('suggestion-commented', viewer, { as_frapp: false });
    return this.read(viewer, target.id);
  }

  /** Your own, or anyone's for Frapp's team, whose answers any of it can take back. */
  async deleteComment(
    viewer: SuggestionViewer,
    id: string,
    commentId: string,
  ): Promise<Suggestion> {
    const target = await this.target(id);
    const comment = await this.suggestions.findComment(target.id, commentId);
    const own = comment?.author_id === viewer.userId && !comment.from_team;
    if (!comment || !(own || viewer.team)) throw gone();
    await this.suggestions.deleteComment(comment.id);
    this.record('suggestion-comment-deleted', viewer, { own });
    return this.read(viewer, target.id);
  }

  // Safety ---------------------------------------------------------------------

  /** To Frapp's team, by email, with the words as they are now: once for the same words. */
  async report(
    viewer: SuggestionViewer,
    id: string,
    input: {
      comment_id: string | null;
      reason: ChatReportReason;
      details: string | null;
    },
  ): Promise<void> {
    const about = await this.about(id, input.comment_id);
    const reportId = await this.suggestions.report({
      suggestion_id: about.suggestionId,
      comment_id: input.comment_id,
      about_id: input.comment_id ?? about.suggestionId,
      chapter_id: viewer.chapterId,
      reporter_user_id: viewer.userId,
      reported_user_id: about.authorId,
      reported_text: about.text,
      reason: input.reason,
      details: input.details?.trim() || null,
    });
    this.record('suggestion-reported', viewer, {
      of: input.comment_id ? 'comment' : 'suggestion',
      reason: input.reason,
      again: reportId === null,
    });
    if (reportId) void this.mail.sendNew(reportId, viewer.chapterId);
  }

  /**
   * Hides what a person posts from the chapter this came from. Someone in the
   * caller's own chapter is blocked in chat too, the block the app already
   * has; someone at another chapter is blocked here alone, and the caller is
   * never told who it was.
   */
  async block(
    viewer: SuggestionViewer,
    id: string,
    commentId: string | null,
  ): Promise<void> {
    const about = await this.about(id, commentId);
    if (about.fromTeam || about.authorId === viewer.userId) {
      throw new InvalidInputError({
        code: SUGGESTION_BLOCK_REFUSED_CODE,
        message: about.fromTeam
          ? "Frapp's answers can't be blocked."
          : "You can't block yourself.",
      });
    }
    const ownChapter =
      about.chapterId === viewer.chapterId &&
      (await this.members.findByUserAndChapter(
        about.authorId,
        viewer.chapterId,
      )) !== null;
    if (ownChapter) {
      await this.chatBlocks.blockMember(
        viewer.chapterId,
        viewer.userId,
        about.authorId,
      );
    } else {
      await this.suggestions.block(viewer.userId, {
        userId: about.authorId,
        chapterId: about.chapterId,
      });
    }
    this.record('suggestion-person-blocked', viewer, {
      own_chapter: ownChapter,
    });
  }

  blocks(
    userId: string,
  ): Promise<Pick<SuggestionBlockRow, 'id' | 'created_at'>[]> {
    return this.suggestions.findBlocks(userId);
  }

  async unblock(viewer: SuggestionViewer, blockId: string): Promise<void> {
    await this.suggestions.unblock(blockId, viewer.userId);
    this.record('suggestion-person-unblocked', viewer);
  }

  // Helpers --------------------------------------------------------------------

  /** `trackForChapter` never fails the step itself. */
  record(
    name: string,
    viewer: Pick<SuggestionViewer, 'chapterId'>,
    properties?: AnalyticsProperties,
  ): void {
    void this.analytics.trackForChapter(name, viewer.chapterId, properties);
  }

  /**
   * What a report or a block is about: the suggestion, or a comment on it.
   * One merged since it was drawn is still about its own writer, never the
   * writer of the one it went into. Its comments did move there.
   */
  private async about(id: string, commentId: string | null) {
    if (!commentId) {
      const own = await this.itself(id);
      return {
        suggestionId: own.id,
        authorId: own.author_id,
        chapterId: own.chapter_id,
        fromTeam: false,
        text: [own.title, own.details].filter(Boolean).join('\n\n'),
      };
    }
    const target = await this.target(id);
    const comment = await this.suggestions.findComment(target.id, commentId);
    if (!comment) throw gone();
    return {
      suggestionId: target.id,
      authorId: comment.author_id,
      chapterId: comment.chapter_id,
      fromTeam: comment.from_team,
      text: comment.body,
    };
  }

  /** Every face in what the database gave, as a link the app can draw. */
  private async withPhotos<T extends SuggestionCard | Suggestion>(
    rows: T[],
  ): Promise<T[]> {
    const people = new Map<string, SuggestionPerson>();
    const meet = (person: SuggestionPerson | null) => {
      if (person) people.set(person.user_id, person);
    };
    for (const row of rows) {
      meet(row.author);
      row.own_chapter_upvoters.forEach(meet);
      if ('thread' in row) row.thread.forEach(({ author }) => meet(author));
    }
    const signed = new Map(
      (
        await this.photos.signRows(
          [...people.values()],
          (person) => person.user_id,
        )
      ).map((person) => [person.user_id, person.avatar_url]),
    );
    const drawn = <P extends SuggestionPerson | null>(person: P): P =>
      person && {
        ...person,
        avatar_url: signed.get(person.user_id) ?? null,
      };
    return rows.map((row) => ({
      ...row,
      author: drawn(row.author),
      own_chapter_upvoters: row.own_chapter_upvoters.map(drawn),
      ...('thread' in row
        ? {
            thread: row.thread.map((comment) => ({
              ...comment,
              author: drawn(comment.author),
            })),
          }
        : {}),
    }));
  }
}

/** The one refusal for anything not there, not theirs, or hidden from them. */
export function gone(): NotFoundError {
  return new NotFoundError({
    code: SUGGESTION_NOT_FOUND_CODE,
    message: 'This suggestion is gone.',
  });
}

function checked(draft: SuggestionDraft): {
  title: string;
  details: string | null;
} {
  const problem = suggestionDraftProblem(draft);
  if (problem) throw new InvalidInputError(problem);
  return suggestionFromDraft(draft);
}
