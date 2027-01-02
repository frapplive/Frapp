import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  RUSH_BID_VOTE_MAX_DAYS,
  RUSH_BID_VOTE_MIN_MINUTES,
  memberLabel,
  type RushBidVoteAnswer,
  type RushBidVoteStartMode,
} from '@repo/validation';
import { RUSH_BID_VOTE_REPOSITORY } from '#domain/repositories/rush-bid-vote.repository.interface';
import type {
  IRushBidVoteRepository,
  RushBidVoteCloseOutcome,
} from '#domain/repositories/rush-bid-vote.repository.interface';
import { RUSH_PIPELINE_REPOSITORY } from '#domain/repositories/rush-pipeline.repository.interface';
import type { IRushPipelineRepository } from '#domain/repositories/rush-pipeline.repository.interface';
import { MEMBER_REPOSITORY } from '#domain/repositories/member.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import { USER_REPOSITORY } from '#domain/repositories/user.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { parseIsoInstant } from '#domain/constants/iso-instant';
import { RUSH_NOTIFICATION_CATEGORY } from '#domain/constants/rush';
import type {
  ClosedRushBidVoteView,
  RushBidVote,
  RushBidVoteAnswers,
  RushBidVoteName,
  RushBidVoteNameReading,
  RushBidVoteNameView,
  RushBidVoteOutcome,
  RushBidVoteSettled,
  RushBidVoteView,
  RushBidVoteWaiting,
  RunningRushBidVote,
} from '#domain/entities/rush-bid-vote.entity';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import { reportCaughtFailure } from '../../infrastructure/observability/report-caught-failure';
import {
  NotificationService,
  type NotifyPayload,
} from './notification.service';
import { DEFAULT_PUSH_TIME_ZONE, formatClosesAt, joinFacts } from './push-copy';
import { RbacService } from './rbac.service';
import { rushRatingSummary, signUpsByCandidate } from './rush-pipeline.service';
import { rushBidVoteResultView, seesWhoVoted } from './rush-bid-vote-view';
import { rushReadRights, type RushReadRights } from './rush-read-rights';

/** Where a tap on either notice goes: the vote's page, with its `voteId`. */
const BID_VOTE_NOTIFICATION_SCREEN = 'bid_vote';

const NOTICE_TITLE = 'Bid vote';

/**
 * Why a vote's function did nothing, as a member reads it. `not_found` is a
 * 404, and what depends on who is asking is said where it is asked.
 */
const REFUSALS = {
  already_running: 'A vote is already running.',
  nobody_ready: 'Nobody is Bid ready.',
  no_voters:
    'There’s nobody who can vote. Who votes is set in Recruitment settings.',
  not_ready: 'One of these prospects isn’t Bid ready anymore.',
  closed: 'Voting on this name has closed.',
  ended: 'This vote has ended.',
  wrong_mode: 'That isn’t part of this kind of vote.',
  prospect_closed: 'This prospect isn’t up for a bid anymore.',
  another_open: 'Voting is open on another name.',
  not_open: 'Voting on this name isn’t open.',
  too_few: 'Too few members have voted to close this name.',
  nothing_short: 'No name in this vote is short of votes.',
  still_open: 'Voting is still open.',
} as const;

type Refusal = keyof typeof REFUSALS | 'not_found';

type Viewer = RushReadRights & { id: string };

/**
 * The chapter's vote on bids (#7674, `spec/behavior/rush.md` § Voting on
 * bids). The database counts, locks and signals; this decides who may see
 * what, and says it in words.
 *
 * **A ballot is secret.** While a name is open nobody reads a split, whoever
 * runs the vote included; once it is settled the counts and the names go only
 * where `rushBidVoteResultView` sends them. An answer is never put in a
 * message, a log line or an event.
 *
 * Every read closes what is due first, so nothing past its time reads as
 * open.
 */
@Injectable()
export class RushBidVoteService {
  private readonly logger = new Logger(RushBidVoteService.name);

  constructor(
    @Inject(RUSH_BID_VOTE_REPOSITORY)
    private readonly votes: IRushBidVoteRepository,
    @Inject(RUSH_PIPELINE_REPOSITORY)
    private readonly pipelineRepo: IRushPipelineRepository,
    @Inject(MEMBER_REPOSITORY) private readonly memberRepo: IMemberRepository,
    @Inject(USER_REPOSITORY) private readonly userRepo: IUserRepository,
    private readonly rbac: RbacService,
    private readonly notifications: NotificationService,
  ) {}

  // Reading ------------------------------------------------------------------

  /** The running vote, for someone on one of its lists or who runs votes; else null. */
  async running(
    chapterId: string,
    userId: string,
  ): Promise<RushBidVoteView | null> {
    const vote = await this.current(chapterId);
    return vote ? this.view(vote, await this.viewer(chapterId, userId)) : null;
  }

  /** One vote. 404 for someone who may not see it, as for one that isn't there. */
  async get(
    chapterId: string,
    voteId: string,
    userId: string,
  ): Promise<RushBidVoteView> {
    await this.settleDue(chapterId);
    return this.read(chapterId, voteId, userId);
  }

  /** Who gave each answer on a settled name, as the rule it opened with allows. */
  async answers(
    chapterId: string,
    nameId: string,
    userId: string,
  ): Promise<RushBidVoteAnswers> {
    await this.settleDue(chapterId);
    const name = await this.votes.findName(nameId, chapterId);
    if (!name) throw voteNotFound();
    const [viewer, [prospect]] = await Promise.all([
      this.viewer(chapterId, userId),
      this.pipelineRepo.listCandidates(chapterId, [name.candidate_id]),
    ]);
    const opensVote = await this.opensVote(name.vote_id, chapterId, viewer);
    const seesResult = opensVote || viewer.seesProspects;
    if (!seesResult || prospect?.user_id === userId) throw voteNotFound();
    if (!seesWhoVoted(name, viewer.runsVotes)) {
      throw new NotAllowedError('Who voted on this name is private.');
    }

    const ballots = await this.votes.listBallots(nameId);
    const names = await this.userNames(ballots.map((ballot) => ballot.user_id));
    const people = ballots
      .map(({ user_id, answer }) => ({
        answer,
        person: {
          user_id,
          display_name: memberLabel(names.get(user_id), user_id),
        },
      }))
      .sort((a, b) =>
        a.person.display_name.localeCompare(b.person.display_name),
      );
    const said = (wanted: RushBidVoteAnswer) =>
      people
        .filter(({ answer }) => answer === wanted)
        .map(({ person }) => person);
    return {
      yes: said('yes'),
      no: said('no'),
      abstain: said('abstain'),
      vote_id: opensVote ? name.vote_id : null,
    };
  }

  /**
   * The running vote while names in it wait for this member's answer, for
   * Needs you; else null.
   */
  async waitingOn(
    chapterId: string,
    userId: string,
  ): Promise<RushBidVoteWaiting | null> {
    const vote = await this.current(chapterId);
    if (!vote) return null;
    const [names, readings] = await Promise.all([
      this.votes.listNames(vote.id, chapterId),
      this.votes.listReadings(vote.id, chapterId, userId),
    ]);
    const open = new Set(
      names.filter((name) => name.status === 'open').map((name) => name.id),
    );
    const left = readings.filter(
      (reading) =>
        reading.is_voter &&
        reading.answer === null &&
        open.has(reading.name_id),
    ).length;
    if (left === 0) return null;
    return {
      vote_id: vote.id,
      mode: vote.mode,
      closes_at: vote.closes_at,
      left,
    };
  }

  // Voting -------------------------------------------------------------------

  /** Leaves or changes a member's answer on an open name. */
  async cast(
    chapterId: string,
    nameId: string,
    userId: string,
    answer: RushBidVoteAnswer,
  ): Promise<{ voted: number; mode: RushBidVoteStartMode }> {
    const outcome = await this.votes.cast(chapterId, nameId, userId, answer);
    if (outcome.ok) return { voted: outcome.voted, mode: outcome.mode };
    if (outcome.reason === 'not_found') throw voteNotFound();
    // Someone who can't see the vote doesn't learn that it is there.
    const name = await this.votes.findName(nameId, chapterId);
    const viewer = await this.viewer(chapterId, userId);
    const sees = name
      ? await this.opensVote(name.vote_id, chapterId, viewer)
      : viewer.runsVotes;
    if (!sees) throw voteNotFound();
    if (outcome.reason === 'not_a_voter') {
      throw new NotAllowedError('You aren’t one of this name’s voters.');
    }
    // Said the same for every answer, so the words never repeat one.
    if (outcome.reason === 'no_abstain') {
      throw new ConflictError('This vote doesn’t take that answer.');
    }
    throw new ConflictError(REFUSALS[outcome.reason]);
  }

  // Running a vote -----------------------------------------------------------

  /** Puts everyone who is Bid ready to a vote and tells its voters. */
  async start(
    chapterId: string,
    actorId: string,
    mode: RushBidVoteStartMode,
    closesAt: string | null,
  ): Promise<RushBidVoteView> {
    await this.settleDue(chapterId);
    // A day no month has passes the DTO's pattern, and the database raises on it.
    const outcome =
      closesAt !== null && parseIsoInstant(closesAt) === null
        ? ({ ok: false, reason: 'bad_time' } as const)
        : await this.votes.start(chapterId, actorId, mode, closesAt);
    if (!outcome.ok) {
      if (outcome.reason === 'bad_time') {
        throw new InvalidInputError(
          `Pick a closing time from ${RUSH_BID_VOTE_MIN_MINUTES} minutes to ${RUSH_BID_VOTE_MAX_DAYS} days from now.`,
        );
      }
      throw new ConflictError(REFUSALS[outcome.reason]);
    }
    await this.tellVoters(chapterId, outcome.vote_id, {
      names: outcome.names,
      closesAt: mode === 'until' ? closesAt : null,
      voterIds: outcome.voter_ids.filter((id) => id !== actorId),
    });
    return this.read(chapterId, outcome.vote_id, actorId);
  }

  /** Records what a vote held outside the app decided. */
  recordResults(
    chapterId: string,
    actorId: string,
    results: readonly { candidate_id: string; passed: boolean }[],
  ): Promise<RushBidVoteView> {
    return this.run(chapterId, actorId, () =>
      this.votes.recordResults(chapterId, actorId, results),
    );
  }

  /** Opens a waiting or skipped name in the room, or votes on one again. */
  openName(
    chapterId: string,
    nameId: string,
    actorId: string,
  ): Promise<RushBidVoteView> {
    return this.run(chapterId, actorId, () =>
      this.votes.openName(chapterId, nameId),
    );
  }

  closeName(
    chapterId: string,
    nameId: string,
    actorId: string,
  ): Promise<ClosedRushBidVoteView> {
    return this.close(chapterId, actorId, () =>
      this.votes.closeName(chapterId, nameId),
    );
  }

  skipName(
    chapterId: string,
    nameId: string,
    actorId: string,
  ): Promise<RushBidVoteView> {
    return this.run(chapterId, actorId, () =>
      this.votes.skipName(chapterId, nameId),
    );
  }

  /** Closes a day vote before its time. */
  closeDay(
    chapterId: string,
    voteId: string,
    actorId: string,
  ): Promise<ClosedRushBidVoteView> {
    return this.close(chapterId, actorId, () =>
      this.votes.closeDay(chapterId, voteId),
    );
  }

  /** Keeps the names short of quorum open another day, ballots and all. */
  extend(
    chapterId: string,
    voteId: string,
    actorId: string,
  ): Promise<RushBidVoteView> {
    return this.run(chapterId, actorId, () =>
      this.votes.extend(chapterId, voteId),
    );
  }

  end(
    chapterId: string,
    voteId: string,
    actorId: string,
  ): Promise<RushBidVoteView> {
    return this.run(chapterId, actorId, () =>
      this.votes.end(chapterId, voteId),
    );
  }

  /**
   * Closes the votes whose time is up, in one chapter or with null in all of
   * them, and tells whoever started each day vote. The sweep and every read
   * share it: the database answers a closed vote to one caller only, so the
   * notice goes once.
   */
  async settleDue(chapterId: string | null): Promise<void> {
    for (const vote of await this.votes.settleDue(chapterId)) {
      await this.tellStarter(vote);
    }
  }

  // --------------------------------------------------------------------------

  /** One of the runner's writes, answered with the whole vote. */
  private async run(
    chapterId: string,
    actorId: string,
    write: () => Promise<RushBidVoteOutcome<Refusal>>,
  ): Promise<RushBidVoteView> {
    const { vote_id } = await this.apply(chapterId, write);
    return this.read(chapterId, vote_id, actorId);
  }

  /** A close, answered with the whole vote and what this close did. */
  private async close(
    chapterId: string,
    actorId: string,
    write: () => Promise<RushBidVoteCloseOutcome>,
  ): Promise<ClosedRushBidVoteView> {
    const { vote_id, settled, short } = await this.apply(chapterId, write);
    const vote = await this.read(chapterId, vote_id, actorId);
    return { ...vote, settled_count: settled, short_count: short };
  }

  /** Closes what is due, then writes: what the write did, or its refusal in words. */
  private async apply<Done>(
    chapterId: string,
    write: () => Promise<RushBidVoteOutcome<Refusal, Done>>,
  ): Promise<{ vote_id: string } & Done> {
    await this.settleDue(chapterId);
    const outcome = await write();
    if (outcome.ok) return outcome;
    if (outcome.reason === 'not_found') throw voteNotFound();
    throw new ConflictError(REFUSALS[outcome.reason]);
  }

  /** The running vote after closing it if its time is up; one read when none runs. */
  private async current(chapterId: string): Promise<RunningRushBidVote | null> {
    if (!(await this.votes.findRunning(chapterId))) return null;
    await this.settleDue(chapterId);
    return this.votes.findRunning(chapterId);
  }

  private async read(
    chapterId: string,
    voteId: string,
    userId: string,
  ): Promise<RushBidVoteView> {
    const [vote, viewer] = await Promise.all([
      this.votes.findVote(voteId, chapterId),
      this.viewer(chapterId, userId),
    ]);
    const view = vote ? await this.view(vote, viewer) : null;
    if (!view) throw voteNotFound();
    return view;
  }

  /** The vote as one person may see it, or null when they may not. */
  private async view(
    vote: RushBidVote,
    viewer: Viewer,
  ): Promise<RushBidVoteView | null> {
    const chapterId = vote.chapter_id;
    const [names, readings] = await Promise.all([
      this.votes.listNames(vote.id, chapterId),
      this.votes.listReadings(vote.id, chapterId, viewer.id),
    ]);
    if (!mayOpenVote(viewer, readings)) return null;

    const candidateIds = names.map((name) => name.candidate_id);
    const [candidates, submissions, ratings] = await Promise.all([
      this.pipelineRepo.listCandidates(chapterId, candidateIds),
      this.pipelineRepo.listFormSubmissions(chapterId, candidateIds),
      viewer.seesRatings
        ? this.pipelineRepo.listRatings(chapterId, candidateIds)
        : null,
    ]);
    const owners = await this.userNames(
      candidates.flatMap(({ owner_id }) => (owner_id ? [owner_id] : [])),
    );
    const byCandidate = new Map(candidates.map((row) => [row.id, row]));
    const byName = new Map(readings.map((row) => [row.name_id, row]));
    const signUps = signUpsByCandidate(submissions);

    return {
      id: vote.id,
      mode: vote.mode,
      status: vote.status,
      closes_at: vote.closes_at,
      started_at: vote.started_at,
      viewer_runs: viewer.runsVotes,
      names: names.flatMap((name): RushBidVoteNameView[] => {
        const candidate = byCandidate.get(name.candidate_id);
        // A prospect who has joined since never sees their own name.
        if (!candidate || candidate.user_id === viewer.id) return [];
        const reading = byName.get(name.id);
        return [
          {
            id: name.id,
            candidate_id: name.candidate_id,
            round: name.round,
            status: name.status,
            display_name: candidate.display_name,
            class_year: signUps.get(candidate.id)?.newest.class_year ?? null,
            owner_id: candidate.owner_id,
            owner_name: candidate.owner_id
              ? memberLabel(owners.get(candidate.owner_id), candidate.owner_id)
              : null,
            ...(ratings
              ? rushRatingSummary(
                  ratings.filter((row) => row.candidate_id === candidate.id),
                )
              : {}),
            ...rulesOf(name),
            voted: reading?.voted ?? 0,
            viewer_can_answer:
              name.status === 'open' && (reading?.is_voter ?? false),
            viewer_answer: reading?.answer ?? null,
            ...rushBidVoteResultView(name, viewer.runsVotes),
          },
        ];
      }),
    };
  }

  private async viewer(chapterId: string, userId: string): Promise<Viewer> {
    const held = await this.rbac.getEffectivePermissions(chapterId, userId);
    return { id: userId, ...rushReadRights(held) };
  }

  private async opensVote(
    voteId: string,
    chapterId: string,
    viewer: Viewer,
  ): Promise<boolean> {
    return (
      viewer.runsVotes ||
      mayOpenVote(
        viewer,
        await this.votes.listReadings(voteId, chapterId, viewer.id),
      )
    );
  }

  private async userNames(
    ids: readonly string[],
  ): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const users = await this.userRepo.findDisplayIdentitiesByIds(unique);
    return new Map(users.map((user) => [user.id, user.display_name]));
  }

  // Notices ------------------------------------------------------------------

  /** "Closes tomorrow at 8:00 PM · 6 names", in each voter's own zone. */
  private async tellVoters(
    chapterId: string,
    voteId: string,
    started: { names: number; closesAt: string | null; voterIds: string[] },
  ): Promise<void> {
    const { names, closesAt, voterIds } = started;
    const notice = (timeZone: string | null) => ({
      title: NOTICE_TITLE,
      body: joinFacts(
        closesAt === null
          ? 'Voting now'
          : `Closes ${formatClosesAt(new Date(closesAt), {
              timeZone: timeZone ?? DEFAULT_PUSH_TIME_ZONE,
              labelZone: timeZone === null,
            })}`,
        countNames(names),
      ),
    });
    await this.bestEffort(voteId, () =>
      this.notify(chapterId, voteId, voterIds, {
        ...notice(null),
        personalize: ({ timeZone }) => notice(timeZone),
      }),
    );
  }

  /** A day vote closed at its time: "2 of 6 names had too few votes". */
  private async tellStarter(vote: RushBidVoteSettled): Promise<void> {
    const {
      vote_id: voteId,
      chapter_id: chapterId,
      started_by: starter,
      settled,
      short,
    } = vote;
    const names = settled + short;
    if (vote.mode !== 'until' || names === 0 || !starter) return;
    await this.bestEffort(voteId, async () => {
      // They may have left the chapter since.
      if (!(await this.memberRepo.findByUserAndChapter(starter, chapterId))) {
        return;
      }
      await this.notify(chapterId, voteId, [starter], {
        title: NOTICE_TITLE,
        body: closedWords(names, short),
      });
    });
  }

  private async notify(
    chapterId: string,
    voteId: string,
    userIds: readonly string[],
    notice: Pick<NotifyPayload, 'title' | 'body' | 'personalize'>,
  ): Promise<void> {
    await this.notifications.notifyMembers(chapterId, userIds, {
      ...notice,
      priority: 'NORMAL',
      category: RUSH_NOTIFICATION_CATEGORY,
      data: { target: { screen: BID_VOTE_NOTIFICATION_SCREEN, voteId } },
    });
  }

  /** A notice that can't be sent never undoes or fails the vote. */
  private async bestEffort(
    voteId: string,
    send: () => Promise<void>,
  ): Promise<void> {
    try {
      await send();
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'rush-bid-vote-notice',
        message: `Could not send bid vote ${voteId}'s notice`,
        error,
      });
    }
  }
}

/** Only whoever runs votes, and the voters of one of its names, open a vote. */
function mayOpenVote(
  viewer: Viewer,
  readings: readonly RushBidVoteNameReading[],
): boolean {
  return viewer.runsVotes || readings.some((reading) => reading.is_voter);
}

function voteNotFound(): NotFoundError {
  return new NotFoundError('Vote not found');
}

function countNames(names: number): string {
  return `${names} ${names === 1 ? 'name' : 'names'}`;
}

/** How a day vote closed, with what is still to decide first. */
function closedWords(names: number, short: number): string {
  if (short === 0) return `Voting closed on ${countNames(names)}`;
  if (names === 1) return 'Too few voted';
  return `${short} of ${names} names had too few votes`;
}

/** The rules a name opened with; null for one that hasn't, or was entered. */
function rulesOf(name: RushBidVoteName) {
  return {
    eligible: name.eligible,
    quorum_needed: name.quorum_needed,
    pass_percent: name.pass_percent,
    can_abstain: name.can_abstain,
  };
}
