import { Inject, Injectable } from '@nestjs/common';
import { firstVisibleRushStage, rushBidGivenStage } from '@repo/validation';
import {
  ConflictError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import { RUSH_MARK_REPOSITORY } from '#domain/repositories/rush-mark.repository.interface';
import type {
  IRushMarkRepository,
  RushMarkWrite,
} from '#domain/repositories/rush-mark.repository.interface';
import { RUSH_PIPELINE_REPOSITORY } from '#domain/repositories/rush-pipeline.repository.interface';
import type { IRushPipelineRepository } from '#domain/repositories/rush-pipeline.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import type {
  RushBidState,
  RushCandidateRow,
  RushCandidateTableRow,
} from '#domain/entities/rush-candidate.entity';
import type { RushBidView } from '#domain/entities/rush-pipeline.entity';
import type { Invite } from '#domain/entities/invite.entity';
import { displayNamesById } from './display-names';
import { rushBidPeople, rushBidView } from './rush-bid-view';
import { RushPipelineService } from './rush-pipeline.service';

const NO_ANSWER = {
  bid_answered_at: null,
  bid_answered_by: null,
  bid_answered_via: null,
} satisfies RushMarkWrite;

const NO_FOLLOW_UP = {
  follow_up_on: null,
  follow_up_note: null,
  follow_up_user_id: null,
} satisfies RushMarkWrite;

/** Why a prospect in this state can't take the mark, in words for a member. */
const REFUSAL: Record<Exclude<RushBidState, 'extended'>, string> = {
  none: "They haven't been given a bid.",
  accepted: 'They already joined.',
  declined: 'They already said no.',
};

const MARKED_BY_SOMEONE_ELSE =
  'Someone else just marked them. Check, then try again.';

/** How often a join tries again when a member marks the prospect at once. */
const JOIN_TRIES = 3;

/**
 * The marks a chapter puts on a prospect (`spec/behavior/ifc-recruitment.md`
 * § Bids): bid given, said no and joined, each with its undo. The bid itself
 * is given and answered outside Frapp, so a mark is a record: it emails and
 * posts nothing.
 *
 * Each write is a compare-and-set on the state the mark was decided from. A
 * mark already made answers as it stands and writes nothing.
 */
@Injectable()
export class RushMarkService {
  constructor(
    @Inject(RUSH_MARK_REPOSITORY)
    private readonly markRepo: IRushMarkRepository,
    @Inject(RUSH_PIPELINE_REPOSITORY)
    private readonly pipelineRepo: IRushPipelineRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    private readonly pipeline: RushPipelineService,
  ) {}

  /** Bid given. A closed prospect goes back to the chapter's working stages. */
  async giveBid(
    candidateId: string,
    chapterId: string,
    actorId: string,
  ): Promise<void> {
    const row = await this.rowFor(candidateId, chapterId, actorId);
    if (row.bid_state === 'extended') return;
    if (row.bid_state === 'accepted') throw refused(row.bid_state);
    await this.write(row, {
      bid_state: 'extended',
      bid_extended_at: new Date().toISOString(),
      bid_extended_by: actorId,
      bid_expires_at: null,
      ...NO_ANSWER,
      ...(await this.reopened(row)),
    });
  }

  /** Bid not given: undoes {@link giveBid}. */
  async undoBid(
    candidateId: string,
    chapterId: string,
    actorId: string,
  ): Promise<RushBidView> {
    const row = await this.rowFor(candidateId, chapterId, actorId);
    if (row.bid_state === 'none') return this.view(row);
    if (row.bid_state !== 'extended') throw refused(row.bid_state);
    const marked = await this.write(row, {
      bid_state: 'none',
      bid_extended_at: null,
      bid_extended_by: null,
      ...NO_ANSWER,
    });
    return this.view(marked);
  }

  /** Said no. Closes the prospect as {@link RushPipelineService.moveStage} does. */
  async markSaidNo(
    candidateId: string,
    chapterId: string,
    actorId: string,
  ): Promise<RushBidView> {
    const row = await this.rowFor(candidateId, chapterId, actorId);
    if (row.bid_state === 'declined') return this.view(row);
    if (row.bid_state !== 'extended') throw refused(row.bid_state);
    const closed = firstVisibleRushStage(
      await this.pipeline.listStages(chapterId),
      'closed',
    );
    const marked = await this.write(row, {
      bid_state: 'declined',
      bid_answered_at: new Date().toISOString(),
      bid_answered_by: actorId,
      bid_answered_via: 'member',
      ...(closed ? { stage: closed.key, closed_reason: 'not_interested' } : {}),
      ...NO_FOLLOW_UP,
    });
    return this.view(marked);
  }

  /**
   * Not said no: undoes {@link markSaidNo}, back to the bid as it was given
   * and to the chapter's working stages.
   */
  async undoSaidNo(
    candidateId: string,
    chapterId: string,
    actorId: string,
  ): Promise<RushBidView> {
    const row = await this.rowFor(candidateId, chapterId, actorId);
    if (row.bid_state === 'extended') return this.view(row);
    if (row.bid_state !== 'declined') throw refused(row.bid_state);
    const marked = await this.write(row, {
      bid_state: 'extended',
      bid_expires_at: null,
      ...NO_ANSWER,
      ...(await this.reopened(row)),
    });
    return this.view(marked);
  }

  /** Joined, marked by hand. */
  async markJoined(
    candidateId: string,
    chapterId: string,
    actorId: string,
  ): Promise<RushBidView> {
    const row = await this.rowFor(candidateId, chapterId, actorId);
    if (row.bid_state === 'accepted') return this.view(row);
    const marked = await this.write(row, {
      ...joined(row),
      bid_answered_by: actorId,
      bid_answered_via: 'member',
    });
    return this.view(marked);
  }

  /** Not joined: undoes a join, back to the bid when one was given. */
  async undoJoined(
    candidateId: string,
    chapterId: string,
    actorId: string,
  ): Promise<RushBidView> {
    const row = await this.rowFor(candidateId, chapterId, actorId);
    if (row.bid_state !== 'accepted') return this.view(row);
    const marked = await this.write(row, {
      bid_state: row.bid_extended_at === null ? 'none' : 'extended',
      bid_expires_at: null,
      ...NO_ANSWER,
    });
    return this.view(marked);
  }

  /**
   * Marks the prospect an invite was sent from joined, and links them to the
   * account that redeemed it. One already marked joined by hand is only
   * linked, so who marked them stays. True when this is what marked them.
   */
  async markJoinedWith(
    invite: Pick<Invite, 'rush_candidate_id' | 'chapter_id'>,
    userId: string,
  ): Promise<boolean> {
    if (!invite.rush_candidate_id) return false;
    for (let tried = 0; tried < JOIN_TRIES; tried += 1) {
      const row = await this.pipelineRepo.findCandidate(
        invite.rush_candidate_id,
        invite.chapter_id,
      );
      if (!row) return false;
      const link = { user_id: row.user_id ?? userId };
      const already = row.bid_state === 'accepted';
      if (already && row.user_id !== null) return false;
      const marked = await this.markRepo.mark(
        row.id,
        row.chapter_id,
        row.bid_state,
        already
          ? link
          : {
              ...joined(row),
              bid_answered_by: null,
              bid_answered_via: 'pnm',
              ...link,
            },
      );
      if (marked) return !already;
    }
    throw new ConflictError(MARKED_BY_SOMEONE_ELSE);
  }

  /**
   * Refuses an invite sent from a prospect who isn't this chapter's (404) or
   * who withdrew and hasn't signed up again (409), whoever reopened them since.
   */
  async requireInvitable(
    candidateId: string,
    chapterId: string,
  ): Promise<void> {
    const row = await this.require(candidateId, chapterId);
    if (row.withdrew_at !== null) {
      throw new ConflictError('They asked not to be contacted.');
    }
  }

  /** Where a bid given puts a prospect who sits in a Closed stage. */
  private async reopened(row: RushCandidateRow): Promise<RushMarkWrite> {
    const stages = await this.pipeline.listStages(row.chapter_id);
    const now = stages.find((stage) => stage.key === row.stage);
    if (now?.category !== 'closed') return {};
    const next = rushBidGivenStage(stages);
    return next ? { stage: next.key, closed_reason: null } : {};
  }

  /** The row after `mark`, whoever of two people marking the same made it. */
  private async write(
    row: RushCandidateRow,
    mark: RushMarkWrite,
  ): Promise<RushCandidateRow> {
    const marked = await this.markRepo.mark(
      row.id,
      row.chapter_id,
      row.bid_state,
      mark,
    );
    if (marked) return marked;
    const now = await this.require(row.id, row.chapter_id);
    if (now.bid_state === mark.bid_state) return now;
    throw new ConflictError(MARKED_BY_SOMEONE_ELSE);
  }

  private async rowFor(
    candidateId: string,
    chapterId: string,
    actorId: string,
  ): Promise<RushCandidateTableRow> {
    const row = await this.require(candidateId, chapterId);
    if (row.user_id === actorId) {
      throw new NotAllowedError("You can't mark your own bid.");
    }
    return row;
  }

  private async require(
    candidateId: string,
    chapterId: string,
  ): Promise<RushCandidateTableRow> {
    const row = await this.pipelineRepo.findCandidate(candidateId, chapterId);
    if (!row) throw new NotFoundError('Candidate not found');
    return row;
  }

  private async view(row: RushCandidateRow): Promise<RushBidView> {
    const people = rushBidPeople(row);
    return rushBidView(row, await displayNamesById(this.userRepo, people));
  }
}

/**
 * Joining leaves the stage alone. With no bid marked given, a date left from
 * an earlier one goes too, so undoing the join finds no bid.
 */
function joined(row: RushCandidateRow): RushMarkWrite {
  return {
    bid_state: 'accepted',
    bid_answered_at: new Date().toISOString(),
    ...(row.bid_state === 'none'
      ? { bid_extended_at: null, bid_extended_by: null }
      : {}),
  };
}

function refused(state: keyof typeof REFUSAL): ConflictError {
  return new ConflictError(REFUSAL[state]);
}
