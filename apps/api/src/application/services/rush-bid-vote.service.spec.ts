import * as caughtFailure from '../../infrastructure/observability/report-caught-failure';
import type {
  RushBidVote,
  RushBidVoteName,
  RushBidVoteNameReading,
} from '#domain/entities/rush-bid-vote.entity';
import type { IRushBidVoteRepository } from '#domain/repositories/rush-bid-vote.repository.interface';
import type { IRushPipelineRepository } from '#domain/repositories/rush-pipeline.repository.interface';
import type { IMemberRepository } from '#domain/repositories/member.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import type {
  NotificationService,
  NotifyPayload,
} from './notification.service';
import type { RbacService } from './rbac.service';
import { RushBidVoteService } from './rush-bid-vote.service';

const CHAPTER = 'ch-1';
const VOTE = 'vote-1';
const VOTER = 'voter-1';
const RUNNER = 'runner-1';
const RUNS = ['members:view', 'rush:run_vote'];

const vote = (over: Partial<RushBidVote> = {}): RushBidVote => ({
  id: VOTE,
  chapter_id: CHAPTER,
  mode: 'until',
  status: 'open',
  closes_at: '2026-12-24T01:00:00.000Z',
  started_by: RUNNER,
  started_at: '2026-12-23T18:00:00.000Z',
  ended_at: null,
  ...over,
});

const name = (
  id: string,
  over: Partial<RushBidVoteName> = {},
): RushBidVoteName => ({
  id,
  vote_id: VOTE,
  chapter_id: CHAPTER,
  candidate_id: `cand-${id}`,
  position: 0,
  round: 1,
  status: 'open',
  opened_at: '2026-12-23T18:00:00.000Z',
  eligible: 47,
  quorum_needed: 24,
  pass_percent: 67,
  can_abstain: true,
  names_seen_by: 'nobody',
  closed_at: null,
  result: null,
  yes_count: null,
  no_count: null,
  abstain_count: null,
  ...over,
});

const passed = (id: string, over: Partial<RushBidVoteName> = {}) =>
  name(id, {
    status: 'closed',
    closed_at: '2026-12-23T19:00:00.000Z',
    result: 'passed',
    yes_count: 39,
    no_count: 4,
    abstain_count: 2,
    ...over,
  });

const candidate = (id: string, over: object = {}) => ({
  id: `cand-${id}`,
  chapter_id: CHAPTER,
  display_name: `Prospect ${id}`,
  user_id: null,
  owner_id: null,
  ...over,
});

function setup(
  state: {
    vote?: RushBidVote | null;
    names?: RushBidVoteName[];
    /** The reader's own standing; on every name's list unless said. */
    readings?: Partial<RushBidVoteNameReading>[];
    candidates?: ReturnType<typeof candidate>[];
    permissions?: string[];
  } = {},
) {
  const names = state.names ?? [name('n1')];
  const readings = names.map((row, i) => ({
    name_id: row.id,
    voted: 0,
    is_voter: true,
    answer: null,
    ...state.readings?.[i],
  }));
  const running = state.vote === undefined ? vote() : state.vote;
  const done = { ok: true, vote_id: VOTE };
  const closed = { ...done, settled: 1, short: 0, ended: false };
  const votes = {
    start: jest.fn().mockResolvedValue({
      ...done,
      names: names.length,
      voter_ids: [VOTER, RUNNER],
    }),
    recordResults: jest.fn().mockResolvedValue(done),
    cast: jest.fn().mockResolvedValue({ ok: true, voted: 31, mode: 'until' }),
    openName: jest.fn().mockResolvedValue(done),
    skipName: jest.fn().mockResolvedValue(done),
    closeName: jest.fn().mockResolvedValue(closed),
    closeDay: jest.fn().mockResolvedValue(closed),
    extend: jest.fn().mockResolvedValue(done),
    end: jest.fn().mockResolvedValue(done),
    settleDue: jest.fn().mockResolvedValue([]),
    findRunning: jest.fn().mockResolvedValue(running),
    findVote: jest.fn().mockResolvedValue(running),
    findName: jest.fn((id: string) =>
      Promise.resolve(names.find((row) => row.id === id) ?? null),
    ),
    listNames: jest.fn().mockResolvedValue(names),
    listReadings: jest.fn().mockResolvedValue(readings),
    listSettledNames: jest.fn(),
    listBallots: jest.fn().mockResolvedValue([]),
    listMemberIds: jest.fn(),
  } satisfies Record<keyof IRushBidVoteRepository, jest.Mock>;
  const candidates = state.candidates ?? names.map((row) => candidate(row.id));
  const pipeline = {
    listCandidates: jest.fn((_chapter: string, ids: readonly string[]) =>
      Promise.resolve(candidates.filter((row) => ids.includes(row.id))),
    ),
    listFormSubmissions: jest.fn().mockResolvedValue([]),
    listRatings: jest.fn().mockResolvedValue([]),
  };
  const members = {
    findByUserAndChapter: jest.fn().mockResolvedValue({ id: 'member-1' }),
  };
  const users = {
    findDisplayIdentitiesByIds: jest.fn((ids: string[]) =>
      Promise.resolve(ids.map((id) => ({ id, display_name: `Name ${id}` }))),
    ),
  };
  const rbac = {
    getEffectivePermissions: jest
      .fn()
      .mockResolvedValue(state.permissions ?? ['members:view']),
  };
  const notifyMembers = jest.fn<
    Promise<void>,
    [string, readonly string[], NotifyPayload]
  >(() => Promise.resolve());
  const service = new RushBidVoteService(
    votes,
    pipeline as unknown as IRushPipelineRepository,
    members as unknown as IMemberRepository,
    users as unknown as IUserRepository,
    rbac as unknown as RbacService,
    { notifyMembers } as unknown as NotificationService,
  );
  return { service, votes, pipeline, members, users, notifyMembers };
}

const outsider = { readings: [{ is_voter: false }] };

describe('RushBidVoteService', () => {
  describe('reading a vote', () => {
    it('answers null when none runs, on one read', async () => {
      const { service, votes } = setup({ vote: null });
      await expect(service.running(CHAPTER, VOTER)).resolves.toBeNull();
      await expect(service.waitingOn(CHAPTER, VOTER)).resolves.toBeNull();
      expect(votes.settleDue).not.toHaveBeenCalled();
    });

    it('closes what is due before it reads', async () => {
      const { service, votes } = setup();
      votes.findRunning.mockResolvedValueOnce(vote()).mockResolvedValue(null);
      await expect(service.running(CHAPTER, VOTER)).resolves.toBeNull();
      expect(votes.settleDue).toHaveBeenCalledWith(CHAPTER);

      await service.get(CHAPTER, VOTE, VOTER);
      expect(votes.settleDue).toHaveBeenCalledTimes(2);
    });

    it('is there for a voter and a runner, and for nobody else', async () => {
      const voter = setup();
      await expect(voter.service.get(CHAPTER, VOTE, VOTER)).resolves.toEqual(
        expect.objectContaining({ id: VOTE, viewer_runs: false }),
      );
      const runner = setup({ ...outsider, permissions: RUNS });
      await expect(
        runner.service.get(CHAPTER, VOTE, RUNNER),
      ).resolves.toMatchObject({ viewer_runs: true });

      // `rush:view` alone reads recruitment, not the vote.
      const other = setup({
        ...outsider,
        permissions: ['members:view', 'rush:view'],
      });
      await expect(other.service.running(CHAPTER, 'x')).resolves.toBeNull();
      await expect(other.service.get(CHAPTER, VOTE, 'x')).rejects.toThrow(
        new NotFoundError('Vote not found'),
      );
      const gone = setup({ vote: null, permissions: ['*'] });
      await expect(gone.service.get(CHAPTER, VOTE, RUNNER)).rejects.toThrow(
        new NotFoundError('Vote not found'),
      );
    });

    it('shows an open name’s turnout and the reader’s own answer, and no split', async () => {
      const { service } = setup({
        permissions: ['*'],
        readings: [{ voted: 31, answer: 'yes' }],
      });
      const { names } = await service.get(CHAPTER, VOTE, RUNNER);
      expect(names).toEqual([
        {
          id: 'n1',
          candidate_id: 'cand-n1',
          round: 1,
          status: 'open',
          display_name: 'Prospect n1',
          class_year: null,
          owner_id: null,
          owner_name: null,
          rating_average: null,
          rating_count: 0,
          eligible: 47,
          quorum_needed: 24,
          pass_percent: 67,
          can_abstain: true,
          names_seen_by: 'nobody',
          voted: 31,
          viewer_can_answer: true,
          viewer_answer: 'yes',
          result: null,
          closed_at: null,
          viewer_sees_names: false,
        },
      ]);
    });

    it('gives ratings only with rush:view_results', async () => {
      const { service, pipeline } = setup();
      const { names } = await service.get(CHAPTER, VOTE, VOTER);
      expect(names[0]).not.toHaveProperty('rating_average');
      expect(names[0]).not.toHaveProperty('rating_count');
      expect(pipeline.listRatings).not.toHaveBeenCalled();
    });

    it('gives the count of a settled name to whoever may run votes or see its names', async () => {
      const names = [
        passed('n1'),
        passed('n2', { names_seen_by: 'runner' }),
        passed('n3', { names_seen_by: 'everyone' }),
        name('n4', { status: 'too_few', names_seen_by: 'everyone' }),
      ];
      const read = async (permissions: string[]) =>
        (
          await setup({ names, permissions }).service.get(CHAPTER, VOTE, 'x')
        ).names.map((row) => [row.yes_count ?? null, row.viewer_sees_names]);
      await expect(read(['members:view'])).resolves.toEqual([
        [null, false],
        [null, false],
        [39, true],
        [null, false],
      ]);
      await expect(read(RUNS)).resolves.toEqual([
        [39, false],
        [39, true],
        [39, true],
        [null, false],
      ]);
    });

    it('leaves out the reader’s own name', async () => {
      const { service } = setup({
        names: [name('n1'), name('n2')],
        candidates: [candidate('n1', { user_id: VOTER }), candidate('n2')],
      });
      const { names } = await service.get(CHAPTER, VOTE, VOTER);
      expect(names.map((row) => row.id)).toEqual(['n2']);
    });
  });

  describe('what waits on a voter', () => {
    it('counts the open names they can answer and haven’t', async () => {
      const { service } = setup({
        names: [name('n1'), name('n2'), name('n3'), passed('n4')],
        readings: [{}, { answer: 'no' }, { is_voter: false }, {}],
      });
      await expect(service.waitingOn(CHAPTER, VOTER)).resolves.toEqual({
        vote_id: VOTE,
        mode: 'until',
        closes_at: '2026-12-24T01:00:00.000Z',
        left: 1,
      });
    });

    it('is null once they have answered them all', async () => {
      const { service } = setup({ readings: [{ answer: 'abstain' }] });
      await expect(service.waitingOn(CHAPTER, VOTER)).resolves.toBeNull();
    });
  });

  describe('who gave each answer', () => {
    const settled = (
      names_seen_by: RushBidVoteName['names_seen_by'],
      over: Partial<Parameters<typeof setup>[0] & object> = {},
    ) => {
      const built = setup({
        names: [passed('n1', { names_seen_by })],
        ...over,
      });
      built.votes.listBallots.mockResolvedValue([
        { user_id: 'u-2', answer: 'yes' },
        { user_id: 'u-1', answer: 'yes' },
        { user_id: 'u-3', answer: 'no' },
      ]);
      return built;
    };
    const everyAnswer = {
      yes: [
        { user_id: 'u-1', display_name: 'Name u-1' },
        { user_id: 'u-2', display_name: 'Name u-2' },
      ],
      no: [{ user_id: 'u-3', display_name: 'Name u-3' }],
      abstain: [],
      vote_id: VOTE,
    };

    it('reads as the rule the name opened with allows', async () => {
      const voter = settled('everyone');
      await expect(
        voter.service.answers(CHAPTER, 'n1', VOTER),
      ).resolves.toEqual(everyAnswer);
      const runner = settled('runner', { permissions: RUNS });
      await expect(
        runner.service.answers(CHAPTER, 'n1', RUNNER),
      ).resolves.toEqual(everyAnswer);
      // Someone who reads recruitment, on no list: the vote isn't theirs to
      // open, whatever else they may do with prospects.
      const reader = settled('everyone', {
        ...outsider,
        permissions: ['members:view', 'rush:view', 'rush:vote'],
      });
      await expect(reader.service.answers(CHAPTER, 'n1', 'x')).resolves.toEqual(
        { ...everyAnswer, vote_id: null },
      );
    });

    it('refuses anyone else, without reading a ballot', async () => {
      const refusal = new NotAllowedError('Who voted on this name is private.');
      const voter = settled('runner');
      const runner = settled('nobody', { permissions: ['*'] });
      const open = setup({
        names: [name('n1', { names_seen_by: 'everyone' })],
        permissions: ['*'],
      });
      for (const { service, votes } of [voter, runner, open]) {
        await expect(service.answers(CHAPTER, 'n1', 'x')).rejects.toThrow(
          refusal,
        );
        expect(votes.listBallots).not.toHaveBeenCalled();
      }
    });

    it('answers 404 to someone who can’t see the result, and to the prospect', async () => {
      const outside = settled('everyone', outsider);
      const prospect = settled('everyone', {
        candidates: [candidate('n1', { user_id: 'me' })],
        permissions: ['*'],
      });
      for (const { service } of [outside, prospect]) {
        await expect(service.answers(CHAPTER, 'n1', 'me')).rejects.toThrow(
          new NotFoundError('Vote not found'),
        );
      }
      await expect(
        outside.service.answers(CHAPTER, 'missing', 'me'),
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('answering', () => {
    it('answers the turnout, and not what was said', async () => {
      const { service, votes } = setup();
      await expect(service.cast(CHAPTER, 'n1', VOTER, 'no')).resolves.toEqual({
        voted: 31,
        mode: 'until',
      });
      expect(votes.cast).toHaveBeenCalledWith(CHAPTER, 'n1', VOTER, 'no');
    });

    it.each([
      ['closed', new ConflictError('Voting on this name has closed.')],
      ['no_abstain', new ConflictError('This vote doesn’t take that answer.')],
      [
        'not_a_voter',
        new NotAllowedError('You aren’t one of this name’s voters.'),
      ],
      ['not_found', new NotFoundError('Vote not found')],
    ])('says why it refused: %s', async (reason, refusal) => {
      const { service, votes } = setup();
      votes.cast.mockResolvedValue({ ok: false, reason });
      const error: unknown = await service
        .cast(CHAPTER, 'n1', VOTER, 'abstain')
        .catch((e: unknown) => e);
      expect(error).toEqual(refusal);
      expect((error as Error).message).not.toMatch(/abstain/i);
    });

    it.each(['closed', 'not_a_voter'])(
      'doesn’t tell someone who can’t see the vote that it is there: %s',
      async (reason) => {
        const { service, votes } = setup(outsider);
        votes.cast.mockResolvedValue({ ok: false, reason });
        await expect(service.cast(CHAPTER, 'n1', 'x', 'yes')).rejects.toThrow(
          new NotFoundError('Vote not found'),
        );
      },
    );
  });

  describe('starting', () => {
    const zones = (notice: NotifyPayload, timeZone: string | null) =>
      notice.personalize?.({ timeZone } as never)?.body;

    beforeEach(() => {
      jest.useFakeTimers({ now: new Date('2026-12-22T18:00:00Z') });
    });
    afterEach(() => jest.useRealTimers());

    it('tells every voter but the starter, in their own zone, naming nobody', async () => {
      const { service, notifyMembers } = setup({
        names: [name('n1'), name('n2')],
        permissions: RUNS,
      });
      await expect(
        service.start(CHAPTER, RUNNER, 'until', '2026-12-24T01:00:00.000Z'),
      ).resolves.toMatchObject({ id: VOTE });
      expect(notifyMembers).toHaveBeenCalledTimes(1);
      const [chapterId, userIds, notice] = notifyMembers.mock.calls[0];
      expect([chapterId, userIds]).toEqual([CHAPTER, [VOTER]]);
      expect(notice).toMatchObject({
        title: 'Bid vote',
        priority: 'NORMAL',
        category: 'rush',
        data: { target: { screen: 'bid_vote', voteId: VOTE } },
      });
      expect(zones(notice, 'America/New_York')).toBe(
        'Closes tomorrow at 8:00 PM · 2 names',
      );
      expect(zones(notice, 'America/Los_Angeles')).toBe(
        'Closes tomorrow at 5:00 PM · 2 names',
      );
      expect(JSON.stringify(notice)).not.toContain('Prospect');
    });

    it('says a vote in the room is on now', async () => {
      const { service, notifyMembers } = setup({ permissions: RUNS });
      await service.start(CHAPTER, RUNNER, 'room', null);
      expect(notifyMembers.mock.calls[0][2].body).toBe('Voting now · 1 name');
    });

    it('starts all the same when the notice can’t be sent', async () => {
      const report = jest
        .spyOn(caughtFailure, 'reportCaughtFailure')
        .mockImplementation(() => undefined);
      const { service, notifyMembers } = setup({ permissions: RUNS });
      notifyMembers.mockRejectedValue(new Error('down'));
      await expect(
        service.start(CHAPTER, RUNNER, 'room', null),
      ).resolves.toMatchObject({ id: VOTE });
      expect(report).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ site: 'rush-bid-vote-notice' }),
      );
      report.mockRestore();
    });

    it('refuses a time out of range, and a day no month has before asking', async () => {
      const refusal = new InvalidInputError(
        'Pick a closing time from 5 minutes to 14 days from now.',
      );
      const { service, votes, notifyMembers } = setup({ permissions: RUNS });
      await expect(
        service.start(CHAPTER, RUNNER, 'until', '2026-02-30T01:00:00Z'),
      ).rejects.toThrow(refusal);
      expect(votes.start).not.toHaveBeenCalled();
      votes.start.mockResolvedValue({ ok: false, reason: 'bad_time' });
      await expect(
        service.start(CHAPTER, RUNNER, 'until', '2027-02-01T01:00:00Z'),
      ).rejects.toThrow(refusal);
      expect(notifyMembers).not.toHaveBeenCalled();
    });

    it.each([
      ['already_running', 'A vote is already running.'],
      ['nobody_ready', 'Nobody is Bid ready.'],
      [
        'no_voters',
        'There’s nobody who can vote. Who votes is set in Recruitment settings.',
      ],
    ])('says why it didn’t start: %s', async (reason, message) => {
      const { service, votes } = setup({ permissions: RUNS });
      votes.start.mockResolvedValue({ ok: false, reason });
      await expect(
        service.start(CHAPTER, RUNNER, 'room', null),
      ).rejects.toThrow(new ConflictError(message));
    });
  });

  describe('running a vote', () => {
    it('closes what is due before each write, then answers the whole vote', async () => {
      const { service, votes } = setup({ permissions: RUNS });
      const writes = [
        () => service.recordResults(CHAPTER, RUNNER, []),
        () => service.openName(CHAPTER, 'n1', RUNNER),
        () => service.closeName(CHAPTER, 'n1', RUNNER),
        () => service.skipName(CHAPTER, 'n1', RUNNER),
        () => service.closeDay(CHAPTER, VOTE, RUNNER),
        () => service.extend(CHAPTER, VOTE, RUNNER),
        () => service.end(CHAPTER, VOTE, RUNNER),
      ];
      for (const [i, write] of writes.entries()) {
        await expect(write()).resolves.toMatchObject({ id: VOTE });
        expect(votes.settleDue).toHaveBeenCalledTimes(i + 1);
      }
      expect(votes.settleDue.mock.invocationCallOrder[0]).toBeLessThan(
        votes.recordResults.mock.invocationCallOrder[0],
      );
    });

    it('says what a close did, and not what was closed before it', async () => {
      const { service, votes } = setup({
        names: [passed('n1'), passed('n2'), name('n3', { status: 'too_few' })],
        permissions: RUNS,
      });
      const done = { ok: true, vote_id: VOTE, ended: false };
      votes.closeDay.mockResolvedValue({ ...done, settled: 1, short: 1 });
      const closed = await service.closeDay(CHAPTER, VOTE, RUNNER);
      expect(closed).toMatchObject({ settled_count: 1, short_count: 1 });
      expect(closed.names).toHaveLength(3);

      votes.closeName.mockResolvedValue({ ...done, settled: 0, short: 0 });
      await expect(
        service.closeName(CHAPTER, 'n1', RUNNER),
      ).resolves.toMatchObject({ settled_count: 0, short_count: 0 });
    });

    it.each([
      ['not_ready', 'One of these prospects isn’t Bid ready anymore.'],
      ['ended', 'This vote has ended.'],
      ['wrong_mode', 'That isn’t part of this kind of vote.'],
      ['prospect_closed', 'This prospect isn’t up for a bid anymore.'],
      ['another_open', 'Voting is open on another name.'],
      ['not_open', 'Voting on this name isn’t open.'],
      ['too_few', 'Too few members have voted to close this name.'],
      ['nothing_short', 'No name in this vote is short of votes.'],
      ['still_open', 'Voting is still open.'],
    ])('says why it did nothing: %s', async (reason, message) => {
      const { service, votes } = setup({ permissions: RUNS });
      votes.closeName.mockResolvedValue({ ok: false, reason });
      await expect(service.closeName(CHAPTER, 'n1', RUNNER)).rejects.toThrow(
        new ConflictError(message),
      );
    });

    it('answers 404 for a name that isn’t there', async () => {
      const { service, votes } = setup({ permissions: RUNS });
      votes.openName.mockResolvedValue({ ok: false, reason: 'not_found' });
      await expect(service.openName(CHAPTER, 'n9', RUNNER)).rejects.toThrow(
        new NotFoundError('Vote not found'),
      );
    });
  });

  describe('closing at its time', () => {
    const due = (over: object = {}) => ({
      vote_id: VOTE,
      chapter_id: CHAPTER,
      mode: 'until',
      started_by: RUNNER,
      settled: 4,
      short: 2,
      ...over,
    });

    it('tells whoever started it how many closed, and never a result', async () => {
      const { service, votes, notifyMembers } = setup();
      votes.settleDue.mockResolvedValue([
        due({ short: 0 }),
        due({ settled: 1, short: 0 }),
        due(),
        due({ settled: 5, short: 1 }),
        due({ settled: 0, short: 6 }),
        due({ settled: 0, short: 1 }),
      ]);
      await service.settleDue(null);
      expect(votes.settleDue).toHaveBeenCalledWith(null);
      expect(
        notifyMembers.mock.calls.map(([, to, notice]) => [to, notice.body]),
      ).toEqual([
        [[RUNNER], 'Voting closed on 4 names'],
        [[RUNNER], 'Voting closed on 1 name'],
        [[RUNNER], '2 of 6 names had too few votes'],
        [[RUNNER], '1 of 6 names had too few votes'],
        [[RUNNER], '6 of 6 names had too few votes'],
        [[RUNNER], 'Too few voted'],
      ]);
      expect(notifyMembers.mock.calls[0][2]).toMatchObject({
        title: 'Bid vote',
        data: { target: { screen: 'bid_vote', voteId: VOTE } },
      });
    });

    it('says nothing about a room, an empty vote, or to someone who has left', async () => {
      const { service, votes, members, notifyMembers } = setup();
      votes.settleDue.mockResolvedValue([
        due({ mode: 'room' }),
        due({ settled: 0, short: 0 }),
        due({ started_by: null }),
      ]);
      await service.settleDue(null);
      votes.settleDue.mockResolvedValue([due()]);
      members.findByUserAndChapter.mockResolvedValue(null);
      await service.settleDue(null);
      expect(notifyMembers).not.toHaveBeenCalled();
    });
  });
});
