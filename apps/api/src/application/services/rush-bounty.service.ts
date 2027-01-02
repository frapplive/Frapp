import { Inject, Injectable, Logger } from '@nestjs/common';
import { memberLabel, RUSH_BOUNTIES_VIEW } from '@repo/validation';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import { SystemPermissions } from '#domain/constants/permissions';
import { RUSH_NOTIFICATION_CATEGORY } from '#domain/constants/rush';
import { localDateIn } from '#domain/utils/zoned-time';
import {
  OPEN_RUSH_BOUNTY_CLAIM_STATUSES,
  type RushBounty,
  type RushBountyClaim,
  type RushBountyClaimStatus,
} from '#domain/entities/rush-bounty.entity';
import { RUSH_BOUNTY_REPOSITORY } from '#domain/repositories/rush-bounty.repository.interface';
import type {
  IRushBountyRepository,
  RushBountyChanges,
  RushBountyProspect,
  RushBountyTakeRefusal,
} from '#domain/repositories/rush-bounty.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import { DEFAULT_PUSH_TIME_ZONE } from './push-copy';
import { NotificationService } from './notification.service';
import { RbacService } from './rbac.service';

/** How many members the board's standings list. The viewer is added when lower. */
export const RUSH_BOUNTY_STANDINGS_SHOWN = 10;

/** What a push about a claim opens: the board, on Recruitment. */
export const RUSH_BOUNTY_NOTIFICATION_SCREEN = 'rush';

export interface NewRushBountyInput {
  title: string;
  details: string | null;
  points: number;
  per_member: number | null;
  seats: number | null;
  needs_prospect: boolean;
  ends_on: string | null;
}

export type RushBountyChangesInput = RushBountyChanges;

export interface RushBountyProofInput {
  proof_note: string;
  candidate_id: string | null;
}

export interface RushBountyView {
  id: string;
  title: string;
  details: string | null;
  points: number;
  per_member: number | null;
  seats: number | null;
  /** Null when the bounty has no seats. */
  seats_left: number | null;
  needs_prospect: boolean;
  ends_on: string | null;
  /** Still taking claims: not taken down and not past its last day. */
  open: boolean;
  /** A key holder took it down. */
  taken_down: boolean;
  /** Times the viewer was paid for it, or has it in play. */
  mine: number;
  /** The viewer can start a claim on it now. */
  can_start: boolean;
  posted_by_name: string;
}

export interface RushBountyClaimView {
  id: string;
  bounty_id: string;
  bounty_title: string;
  /** What it paid, what it was turned in at, or what it pays now. */
  points: number;
  status: RushBountyClaimStatus;
  member_id: string;
  member_name: string;
  /** Left out for a reader who may not see it: only its member and key holders do. */
  proof_note: string | null;
  prospect_id: string | null;
  prospect_name: string | null;
  turned_in_at: string | null;
  sent_back_reason: string | null;
  confirmed_at: string | null;
  /** The viewer may confirm it or send it back. */
  can_decide: boolean;
}

export interface RushBountyStanding {
  place: number;
  member_id: string;
  display_name: string;
  earned: number;
}

export interface RushBountyBoardView {
  /** Null before the chapter's first bounty. */
  season_started_at: string | null;
  can_run: boolean;
  can_earn: boolean;
  /** The viewer's rush points this season. */
  earned: number;
  bounties: RushBountyView[];
  /** The viewer's own claims, given-back ones left out. */
  mine: RushBountyClaimView[];
  /** Claims waiting for a check, for a key holder; empty for anyone else. */
  to_check: RushBountyClaimView[];
  standings: RushBountyStanding[];
}

const OPEN_STATUSES = new Set<RushBountyClaimStatus>(
  OPEN_RUSH_BOUNTY_CLAIM_STATUSES,
);

/**
 * The recruitment bounty board (#9507, `spec/behavior/rush.md` § Bounties).
 * A key holder (`rush:bounties`) posts bounties and checks what members turn
 * in; a member with `rush:add` takes and turns them in. Rush points go to
 * their own ledger and never touch `point_transactions`.
 */
@Injectable()
export class RushBountyService {
  private readonly logger = new Logger(RushBountyService.name);

  constructor(
    @Inject(RUSH_BOUNTY_REPOSITORY)
    private readonly bounties: IRushBountyRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    private readonly rbac: RbacService,
    private readonly notifications: NotificationService,
  ) {}

  // Reading ------------------------------------------------------------------

  async board(chapterId: string, userId: string): Promise<RushBountyBoardView> {
    const [access, season] = await Promise.all([
      this.access(chapterId, userId),
      this.bounties.findOpenSeason(chapterId),
    ]);
    if (!season) {
      return {
        season_started_at: null,
        ...access,
        earned: 0,
        bounties: [],
        mine: [],
        to_check: [],
        standings: [],
      };
    }
    const [bounties, earned, today] = await Promise.all([
      this.bounties.listBounties(chapterId, season.id),
      this.bounties.earnedInSeason(chapterId, season.id),
      this.todayFor(userId),
    ]);
    const claims = await this.bounties.listClaims(
      chapterId,
      bounties.map((bounty) => bounty.id),
    );
    const mine = claims.filter(
      (claim) => claim.member_id === userId && claim.status !== 'given_back',
    );
    const toCheck = access.can_run
      ? claims.filter((claim) => claim.status === 'turned_in')
      : [];

    const ranked = [...earned].sort(
      (a, b) => b.earned - a.earned || a.member_id.localeCompare(b.member_id),
    );
    const places = standingPlaces(ranked);
    const shown = ranked.filter(
      (row, index) =>
        index < RUSH_BOUNTY_STANDINGS_SHOWN || row.member_id === userId,
    );

    const [names, prospects] = await Promise.all([
      this.userNames([
        ...bounties.map((bounty) => bounty.posted_by),
        ...mine.map((claim) => claim.member_id),
        ...toCheck.map((claim) => claim.member_id),
        ...shown.map((row) => row.member_id),
      ]),
      this.bounties.findProspects(
        chapterId,
        [...mine, ...toCheck].flatMap((claim) =>
          claim.candidate_id ? [claim.candidate_id] : [],
        ),
      ),
    ]);
    const prospectNames = new Map(
      prospects.map((prospect) => [prospect.id, prospect.display_name]),
    );
    const byId = new Map(bounties.map((bounty) => [bounty.id, bounty]));
    const claimView = (claim: RushBountyClaim): RushBountyClaimView => {
      const bounty = byId.get(claim.bounty_id);
      const seesProof = claim.member_id === userId || access.can_run;
      return {
        id: claim.id,
        bounty_id: claim.bounty_id,
        bounty_title: bounty?.title ?? '',
        points: claim.points_paid ?? claim.points_due ?? bounty?.points ?? 0,
        status: claim.status,
        member_id: claim.member_id,
        member_name: memberLabel(names.get(claim.member_id), claim.member_id),
        proof_note: seesProof ? claim.proof_note : null,
        prospect_id: claim.candidate_id,
        prospect_name: claim.candidate_id
          ? (prospectNames.get(claim.candidate_id) ?? null)
          : null,
        turned_in_at: claim.turned_in_at,
        sent_back_reason: claim.sent_back_reason,
        confirmed_at: claim.confirmed_at,
        can_decide:
          access.can_run &&
          claim.status === 'turned_in' &&
          claim.member_id !== userId,
      };
    };

    return {
      season_started_at: season.started_at,
      ...access,
      earned: earned.find((row) => row.member_id === userId)?.earned ?? 0,
      bounties: bounties.map((bounty) =>
        bountyView(bounty, claims, userId, today, access.can_earn, names),
      ),
      mine: mine.map(claimView),
      to_check: toCheck.map(claimView),
      standings: shown.map((row) => ({
        place: places.get(row.member_id) ?? 0,
        member_id: row.member_id,
        display_name: memberLabel(names.get(row.member_id), row.member_id),
        earned: row.earned,
      })),
    };
  }

  // Posting ------------------------------------------------------------------

  async post(
    chapterId: string,
    userId: string,
    input: NewRushBountyInput,
  ): Promise<RushBounty> {
    const season =
      (await this.bounties.findOpenSeason(chapterId)) ??
      (await this.bounties.openSeason(chapterId, userId));
    return this.bounties.createBounty(chapterId, {
      season_id: season.id,
      title: input.title.trim(),
      details: cleanText(input.details),
      points: input.points,
      per_member: input.per_member,
      seats: input.seats,
      needs_prospect: input.needs_prospect,
      ends_on: input.ends_on,
      posted_by: userId,
    });
  }

  async change(
    chapterId: string,
    bountyId: string,
    input: RushBountyChangesInput,
  ): Promise<RushBounty> {
    const changes: RushBountyChanges = {};
    if (input.title !== undefined) changes.title = input.title.trim();
    if (input.details !== undefined) changes.details = cleanText(input.details);
    if (input.points !== undefined) changes.points = input.points;
    if (input.per_member !== undefined) changes.per_member = input.per_member;
    if (input.seats !== undefined) changes.seats = input.seats;
    if (input.needs_prospect !== undefined) {
      changes.needs_prospect = input.needs_prospect;
    }
    if (input.ends_on !== undefined) changes.ends_on = input.ends_on;
    const bounty = await this.bounties.updateBounty(
      chapterId,
      bountyId,
      changes,
    );
    if (!bounty) return this.refuseEndedOrMissing(chapterId, bountyId);
    return bounty;
  }

  async end(chapterId: string, bountyId: string): Promise<RushBounty> {
    const bounty = await this.bounties.endBounty(chapterId, bountyId);
    if (!bounty) return this.refuseEndedOrMissing(chapterId, bountyId);
    return bounty;
  }

  // Earning ------------------------------------------------------------------

  /** Takes a seat on a bounty that has seats. */
  async take(
    chapterId: string,
    userId: string,
    bountyId: string,
  ): Promise<RushBountyClaim> {
    await this.requireOpen(chapterId, userId, bountyId);
    const outcome = await this.bounties.take(
      chapterId,
      bountyId,
      userId,
      'working',
      null,
      null,
    );
    if (!outcome.ok) refuseTake(outcome.reason);
    return outcome.claim;
  }

  /**
   * Hands in proof: on the member's working or sent-back claim when there is
   * one, else a new claim on a bounty without seats.
   */
  async turnIn(
    chapterId: string,
    userId: string,
    bountyId: string,
    input: RushBountyProofInput,
  ): Promise<RushBountyClaim> {
    const bounty = await this.bounties.findBounty(chapterId, bountyId);
    if (!bounty) throw new NotFoundError('Bounty not found');
    const claims = await this.bounties.listClaims(chapterId, [bountyId]);
    const open = claims.find(
      (claim) => claim.member_id === userId && OPEN_STATUSES.has(claim.status),
    );
    // A claim already in play can be turned in, or in again, after the
    // bounty ends: only starting one needs it open.
    if (!open && !isOpen(bounty, await this.todayFor(userId))) {
      throw bountyEnded();
    }
    const proofNote = input.proof_note.trim();
    const candidateId = await this.checkProspect(
      chapterId,
      userId,
      bounty,
      input.candidate_id,
    );
    if (open?.status === 'turned_in') {
      throw new ConflictError({
        code: 'rush_bounty.claim_moved',
        message: 'This was turned in already',
      });
    }
    if (
      open?.status === 'sent_back' &&
      open.proof_note === proofNote &&
      open.candidate_id === candidateId
    ) {
      throw new InvalidInputError({
        code: 'rush_bounty.resubmit_needs_change',
        message: 'Change what you turn in before sending it again',
      });
    }
    if (open) {
      const claim = await this.bounties.turnIn(
        chapterId,
        open.id,
        userId,
        proofNote,
        candidateId,
        bounty.points,
      );
      if (!claim) throw claimMoved();
      return claim;
    }
    const outcome = await this.bounties.take(
      chapterId,
      bountyId,
      userId,
      'turned_in',
      proofNote,
      candidateId,
    );
    if (!outcome.ok) refuseTake(outcome.reason);
    return outcome.claim;
  }

  async giveBack(
    chapterId: string,
    userId: string,
    claimId: string,
  ): Promise<RushBountyClaim> {
    const claim = await this.bounties.giveBack(chapterId, claimId, userId);
    if (claim) return claim;
    const found = await this.bounties.findClaim(chapterId, claimId);
    if (!found || found.member_id !== userId) {
      throw new NotFoundError('Claim not found');
    }
    throw claimMoved();
  }

  // Checking -----------------------------------------------------------------

  async confirm(
    chapterId: string,
    userId: string,
    claimId: string,
  ): Promise<RushBountyClaim> {
    const found = await this.requireDecidable(chapterId, userId, claimId);
    const claim = await this.bounties.confirm(chapterId, claimId, userId);
    if (!claim) throw claimMoved();
    const bounty = await this.bounties.findBounty(chapterId, found.bounty_id);
    await this.tell(chapterId, claim, {
      title: `+${claim.points_paid ?? 0} rush points`,
      body: bounty ? `${bounty.title}: confirmed` : 'Confirmed',
    });
    return claim;
  }

  async sendBack(
    chapterId: string,
    userId: string,
    claimId: string,
    reason: string,
  ): Promise<RushBountyClaim> {
    const found = await this.requireDecidable(chapterId, userId, claimId);
    const claim = await this.bounties.sendBack(
      chapterId,
      claimId,
      userId,
      reason.trim(),
    );
    if (!claim) throw claimMoved();
    const bounty = await this.bounties.findBounty(chapterId, found.bounty_id);
    // The reason is a member's words, so it stays out of the push.
    await this.tell(chapterId, claim, {
      title: 'Sent back',
      body: bounty ? bounty.title : 'A bounty you turned in',
    });
    return claim;
  }

  // Rules --------------------------------------------------------------------

  private async access(
    chapterId: string,
    userId: string,
  ): Promise<{ can_run: boolean; can_earn: boolean }> {
    const [canRun, canEarn] = await Promise.all([
      this.rbac.memberHasAnyPermission(chapterId, userId, [
        SystemPermissions.RUSH_BOUNTIES,
      ]),
      this.rbac.memberHasAnyPermission(chapterId, userId, [
        SystemPermissions.RUSH_ADD,
      ]),
    ]);
    return { can_run: canRun, can_earn: canEarn };
  }

  private async requireOpen(
    chapterId: string,
    userId: string,
    bountyId: string,
  ): Promise<RushBounty> {
    const bounty = await this.bounties.findBounty(chapterId, bountyId);
    if (!bounty) throw new NotFoundError('Bounty not found');
    if (!isOpen(bounty, await this.todayFor(userId))) throw bountyEnded();
    return bounty;
  }

  /**
   * The prospect a proof names: required when the bounty asks for one, in
   * the chapter's pipeline, and never the member's own prospect record.
   */
  private async checkProspect(
    chapterId: string,
    userId: string,
    bounty: RushBounty,
    candidateId: string | null,
  ): Promise<string | null> {
    if (candidateId === null) {
      if (bounty.needs_prospect) {
        throw new InvalidInputError({
          code: 'rush_bounty.needs_prospect',
          message: 'Pick the prospect this was for',
        });
      }
      return null;
    }
    const [prospect]: RushBountyProspect[] = await this.bounties.findProspects(
      chapterId,
      [candidateId],
    );
    if (!prospect) throw new NotFoundError('Prospect not found');
    if (prospect.user_id === userId) {
      throw new NotAllowedError('You can’t turn in a bounty for yourself');
    }
    return prospect.id;
  }

  private async requireDecidable(
    chapterId: string,
    userId: string,
    claimId: string,
  ): Promise<RushBountyClaim> {
    const claim = await this.bounties.findClaim(chapterId, claimId);
    if (!claim) throw new NotFoundError('Claim not found');
    // Before any state check, as a task's confirmation (points.md § No self-award).
    if (claim.member_id === userId) {
      throw new NotAllowedError('Someone else checks what you turn in');
    }
    if (claim.status !== 'turned_in') throw claimMoved();
    return claim;
  }

  private async refuseEndedOrMissing(
    chapterId: string,
    bountyId: string,
  ): Promise<never> {
    const bounty = await this.bounties.findBounty(chapterId, bountyId);
    if (!bounty) throw new NotFoundError('Bounty not found');
    throw bountyEnded();
  }

  private async todayFor(userId: string): Promise<string> {
    let zone: string | null = null;
    try {
      zone =
        (await this.notifications.timeZonesFor([userId])).get(userId) ?? null;
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'rush-bounty-zone',
        message: 'Could not read a member’s time zone for the bounty board',
        error,
      });
    }
    return localDateIn(new Date(), zone ?? DEFAULT_PUSH_TIME_ZONE);
  }

  private async userNames(
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const users = await this.userRepo.findDisplayIdentitiesByIds(unique);
    return new Map(users.map((user) => [user.id, user.display_name]));
  }

  /** A push to the claim's member. It never undoes or fails the decision. */
  private async tell(
    chapterId: string,
    claim: RushBountyClaim,
    notice: { title: string; body: string },
  ): Promise<void> {
    try {
      await this.notifications.notifyUser(claim.member_id, chapterId, {
        ...notice,
        priority: 'NORMAL',
        category: RUSH_NOTIFICATION_CATEGORY,
        data: {
          target: {
            screen: RUSH_BOUNTY_NOTIFICATION_SCREEN,
            view: RUSH_BOUNTIES_VIEW,
          },
        },
      });
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'rush-bounty-notice',
        message: `Could not tell the member about bounty claim ${claim.id}`,
        error,
      });
    }
  }
}

function cleanText(text: string | null): string | null {
  const trimmed = text?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

function isOpen(bounty: RushBounty, today: string): boolean {
  return (
    bounty.ended_at === null &&
    (bounty.ends_on === null || bounty.ends_on >= today)
  );
}

/** Places by earned, ties sharing one: 1, 2, 2, 4. */
function standingPlaces(
  ranked: readonly { member_id: string; earned: number }[],
): Map<string, number> {
  const places = new Map<string, number>();
  ranked.forEach((row, index) => {
    const previous = ranked[index - 1];
    places.set(
      row.member_id,
      previous && previous.earned === row.earned
        ? (places.get(previous.member_id) ?? index + 1)
        : index + 1,
    );
  });
  return places;
}

function bountyView(
  bounty: RushBounty,
  claims: readonly RushBountyClaim[],
  userId: string,
  today: string,
  canEarn: boolean,
  names: ReadonlyMap<string, string>,
): RushBountyView {
  const live = claims.filter(
    (claim) => claim.bounty_id === bounty.id && claim.status !== 'given_back',
  );
  const mine = live.filter((claim) => claim.member_id === userId);
  const seatsLeft =
    bounty.seats === null ? null : Math.max(0, bounty.seats - live.length);
  const open = isOpen(bounty, today);
  const inPlay = mine.some((claim) => OPEN_STATUSES.has(claim.status));
  const underLimit =
    bounty.per_member === null || mine.length < bounty.per_member;
  return {
    id: bounty.id,
    title: bounty.title,
    details: bounty.details,
    points: bounty.points,
    per_member: bounty.per_member,
    seats: bounty.seats,
    seats_left: seatsLeft,
    needs_prospect: bounty.needs_prospect,
    ends_on: bounty.ends_on,
    open,
    taken_down: bounty.ended_at !== null,
    mine: mine.length,
    can_start:
      canEarn &&
      open &&
      !inPlay &&
      underLimit &&
      (seatsLeft === null || seatsLeft > 0),
    posted_by_name: memberLabel(names.get(bounty.posted_by), bounty.posted_by),
  };
}

function bountyEnded(): ConflictError {
  return new ConflictError({
    code: 'rush_bounty.ended',
    message: 'This bounty has ended',
  });
}

function claimMoved(): ConflictError {
  return new ConflictError({
    code: 'rush_bounty.claim_moved',
    message: 'Someone changed this claim first',
  });
}

function refuseTake(reason: RushBountyTakeRefusal): never {
  switch (reason) {
    case 'not_found':
      throw new NotFoundError('Bounty not found');
    case 'ended':
      throw bountyEnded();
    case 'taken':
      throw claimMoved();
    case 'full':
      throw new ConflictError({
        code: 'rush_bounty.full',
        message: 'Every place on this bounty is taken',
      });
    case 'limit_reached':
      throw new ConflictError({
        code: 'rush_bounty.limit_reached',
        message: 'You’ve done this one as many times as it allows',
      });
    case 'take_first':
    case 'no_seats_to_take':
      throw new InvalidInputError({
        code: 'rush_bounty.wrong_step',
        message:
          reason === 'take_first'
            ? 'Take a place on this bounty first'
            : 'This bounty has no places to take; turn it in',
      });
  }
}
