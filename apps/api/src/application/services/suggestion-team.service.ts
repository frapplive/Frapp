import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  SUGGESTION_MERGE_REFUSED_CODE,
  SUGGESTION_NOTICE,
  SUGGESTION_TEAM_ONLY_CODE,
  type Suggestion,
  type SuggestionState,
} from '@repo/validation';
import type {
  SuggestionRow,
  SuggestionViewer,
} from '#domain/entities/suggestion.entity';
import { ConflictError, NotAllowedError } from '#domain/errors/domain-error';
import {
  SUGGESTION_REPOSITORY,
  type ISuggestionRepository,
} from '#domain/repositories/suggestion.repository.interface';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { NotificationService } from './notification.service';
import { gone, SuggestionService } from './suggestion.service';

/**
 * What only Frapp's team does on the suggestions board (#8869): answer as
 * Frapp, say what is being built, merge doubles and take one down. Every
 * method refuses anyone else first.
 */
@Injectable()
export class SuggestionTeamService {
  private readonly logger = new Logger(SuggestionTeamService.name);

  constructor(
    @Inject(SUGGESTION_REPOSITORY)
    private readonly suggestions: ISuggestionRepository,
    private readonly board: SuggestionService,
    private readonly notifications: NotificationService,
  ) {}

  /** Shown as Frapp's, never as the person's. Its writer hears about it. */
  async answer(
    viewer: SuggestionViewer,
    id: string,
    body: string,
  ): Promise<Suggestion> {
    teamOnly(viewer);
    const target = await this.board.target(id);
    await this.suggestions.addComment({
      suggestion_id: target.id,
      chapter_id: viewer.chapterId,
      author_id: viewer.userId,
      from_team: true,
      body: body.trim(),
    });
    this.board.record('suggestion-commented', viewer, { as_frapp: true });
    void this.tell(viewer, target, 'answered');
    return this.board.read(viewer, target.id);
  }

  /** Built tells its writer and everyone who upvoted it, the first time. */
  async setState(
    viewer: SuggestionViewer,
    id: string,
    state: SuggestionState,
  ): Promise<Suggestion> {
    teamOnly(viewer);
    const target = await this.board.target(id);
    if (target.state !== state) {
      await this.suggestions.setState(target.id, state);
      this.board.record('suggestion-state-set', viewer, { state });
      if (
        state === 'built' &&
        (await this.suggestions.claimBuiltNotice(target.id))
      ) {
        void this.tell(viewer, target, 'built');
      }
    }
    return this.board.read(viewer, target.id);
  }

  /** Never the one it was merged into: that isn't what was picked. */
  async remove(viewer: SuggestionViewer, id: string): Promise<void> {
    teamOnly(viewer);
    const own = await this.board.itself(id);
    if (own.merged_into_id) throw gone();
    await this.suggestions.setState(own.id, 'removed');
    this.board.record('suggestion-removed', viewer);
  }

  /** Answers the one it went into. */
  async merge(
    viewer: SuggestionViewer,
    id: string,
    intoId: string,
  ): Promise<Suggestion> {
    teamOnly(viewer);
    if (!(await this.suggestions.merge(id, intoId))) {
      throw new ConflictError({
        code: SUGGESTION_MERGE_REFUSED_CODE,
        message: 'One of these was merged or removed already.',
      });
    }
    this.board.record('suggestion-merged', viewer);
    return this.board.read(viewer, intoId);
  }

  /** Best effort: a notice that fails never undoes the answer. */
  private async tell(
    viewer: SuggestionViewer,
    suggestion: SuggestionRow,
    what: 'answered' | 'built',
  ): Promise<void> {
    let sent = false;
    try {
      const audience = await this.suggestions.audience(
        suggestion.id,
        what === 'built',
        viewer.userId,
      );
      for (const { chapter_id, user_ids } of audience) {
        const writer = user_ids.filter((id) => id === suggestion.author_id);
        const others = user_ids.filter((id) => id !== suggestion.author_id);
        await this.send(
          chapter_id,
          writer,
          suggestion,
          SUGGESTION_NOTICE[what],
        );
        await this.send(
          chapter_id,
          others,
          suggestion,
          SUGGESTION_NOTICE.builtUpvoted,
        );
      }
      sent = true;
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: `suggestion-notice-${what}`,
        message: `Could not tell people suggestion ${suggestion.id} was ${what}`,
        error,
      });
    }
    this.board.record('suggestion-notified', viewer, { what, sent });
  }

  private async send(
    chapterId: string,
    userIds: string[],
    suggestion: SuggestionRow,
    title: string,
  ): Promise<void> {
    if (userIds.length === 0) return;
    await this.notifications.notifyMembers(chapterId, userIds, {
      title,
      body: suggestion.title,
      category: 'suggestions',
      priority: 'NORMAL',
      data: {
        target: { screen: 'suggestions', suggestionId: suggestion.id },
      },
    });
  }
}

function teamOnly(viewer: SuggestionViewer): void {
  if (viewer.team) return;
  throw new NotAllowedError({
    code: SUGGESTION_TEAM_ONLY_CODE,
    message: "Only Frapp's team can do that.",
  });
}
