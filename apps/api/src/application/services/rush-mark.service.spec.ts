import {
  ConflictError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import type {
  RushBidState,
  RushCandidateTableRow,
} from '#domain/entities/rush-candidate.entity';
import type { RushStage } from '#domain/entities/rush-pipeline.entity';
import type { IRushMarkRepository } from '#domain/repositories/rush-mark.repository.interface';
import type { IRushPipelineRepository } from '#domain/repositories/rush-pipeline.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import { RushMarkService } from './rush-mark.service';
import type { RushPipelineService } from './rush-pipeline.service';

const CHAPTER = 'ch-1';
const CAND = 'cand-1';
const ACTOR = 'user-a';
const JOINER = 'user-j';
const NOW = '2026-12-23T17:00:00.000Z';
const BEFORE = '2026-12-20T17:00:00.000Z';

const stage = (
  key: string,
  category: RushStage['category'],
  hidden = false,
): RushStage => ({
  id: key,
  chapter_id: CHAPTER,
  key,
  label: key,
  category,
  position: 0,
  hidden,
  created_at: BEFORE,
  updated_at: BEFORE,
});

const STAGES = [
  stage('new', 'new'),
  stage('met', 'met'),
  stage('ready-old', 'bid_ready', true),
  stage('ready', 'bid_ready'),
  stage('closed-old', 'closed', true),
  stage('closed', 'closed'),
];

const FROM: Record<RushBidState, Partial<RushCandidateTableRow>> = {
  none: { bid_state: 'none' },
  extended: {
    bid_state: 'extended',
    bid_extended_at: BEFORE,
    bid_extended_by: 'user-b',
  },
  accepted: {
    bid_state: 'accepted',
    bid_extended_at: BEFORE,
    bid_extended_by: 'user-b',
    bid_answered_at: BEFORE,
    bid_answered_by: 'user-b',
    bid_answered_via: 'member',
  },
  declined: {
    bid_state: 'declined',
    bid_extended_at: BEFORE,
    bid_extended_by: 'user-b',
    bid_answered_at: BEFORE,
    bid_answered_by: 'user-b',
    bid_answered_via: 'member',
    stage: 'closed',
    closed_reason: 'not_interested',
  },
};

describe('RushMarkService', () => {
  let row: RushCandidateTableRow | null;
  let mark: jest.Mock;
  let stages: RushStage[];
  let service: RushMarkService;

  const start = (
    state: RushBidState,
    over: Partial<RushCandidateTableRow> = {},
  ) => {
    row = {
      id: CAND,
      chapter_id: CHAPTER,
      user_id: null,
      pnm_id: null,
      withdrew_at: null,
      stage: 'met',
      closed_reason: null,
      bid_extended_at: null,
      bid_extended_by: null,
      bid_answered_at: null,
      bid_answered_by: null,
      bid_answered_via: null,
      follow_up_on: '2026-12-30',
      follow_up_note: 'Dinner',
      follow_up_user_id: 'user-b',
      ...FROM[state],
      ...over,
    } as RushCandidateTableRow;
  };

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(NOW) });
    start('none');
    stages = STAGES;
    // The repository's own rule: it writes only while the state is `from`.
    mark = jest.fn((_id, _chapter, from: RushBidState, write: object) => {
      if (row?.bid_state !== from) return Promise.resolve(null);
      row = { ...row, ...write };
      return Promise.resolve(row);
    });
    service = new RushMarkService(
      { mark },
      {
        findCandidate: jest.fn((id: string, chapter: string) =>
          Promise.resolve(id === CAND && chapter === CHAPTER ? row : null),
        ),
      } as unknown as IRushPipelineRepository,
      {
        findDisplayIdentitiesByIds: jest.fn((ids: string[]) =>
          Promise.resolve(ids.map((id) => ({ id, display_name: `N ${id}` }))),
        ),
      } as unknown as IUserRepository,
      {
        listStages: jest.fn(() => Promise.resolve(stages)),
      } as unknown as RushPipelineService,
    );
  });

  afterEach(() => jest.useRealTimers());

  type Mark =
    'giveBid' | 'undoBid' | 'markSaidNo' | 'markJoined' | 'undoJoined';
  /** What each mark does from each state: `same` writes nothing. */
  const TABLE: Record<
    Mark,
    Record<RushBidState, RushBidState | 'same' | RegExp>
  > = {
    giveBid: {
      none: 'extended',
      extended: 'same',
      accepted: /already joined/,
      declined: 'extended',
    },
    undoBid: {
      none: 'same',
      extended: 'none',
      accepted: /already joined/,
      declined: /already said no/,
    },
    markSaidNo: {
      none: /haven't been given a bid/,
      extended: 'declined',
      accepted: /already joined/,
      declined: 'same',
    },
    markJoined: {
      none: 'accepted',
      extended: 'accepted',
      accepted: 'same',
      declined: 'accepted',
    },
    undoJoined: {
      none: 'same',
      extended: 'same',
      accepted: 'extended',
      declined: 'same',
    },
  };

  describe.each(Object.keys(TABLE) as Mark[])('%s', (name) => {
    it.each(Object.entries(TABLE[name]) as [RushBidState, string | RegExp][])(
      'from %s',
      async (from, expected) => {
        start(from);
        const act = service[name](CAND, CHAPTER, ACTOR);
        if (expected instanceof RegExp) {
          const refusal: unknown = await act.catch((error: unknown) => error);
          expect(refusal).toBeInstanceOf(ConflictError);
          expect((refusal as Error).message).toMatch(expected);
          expect(mark).not.toHaveBeenCalled();
        } else {
          await act;
          expect(row?.bid_state).toBe(expected === 'same' ? from : expected);
          expect(mark).toHaveBeenCalledTimes(expected === 'same' ? 0 : 1);
        }
      },
    );

    it("refuses the prospect's own account, and one that isn't the chapter's", async () => {
      start('extended', { user_id: ACTOR });
      await expect(service[name](CAND, CHAPTER, ACTOR)).rejects.toThrow(
        NotAllowedError,
      );
      await expect(service[name](CAND, 'ch-2', ACTOR)).rejects.toThrow(
        NotFoundError,
      );
      expect(mark).not.toHaveBeenCalled();
    });
  });

  describe('bid given', () => {
    it('says who and when, and clears an earlier no', async () => {
      start('declined');
      await service.giveBid(CAND, CHAPTER, ACTOR);
      expect(row).toMatchObject({
        bid_extended_at: NOW,
        bid_extended_by: ACTOR,
        bid_answered_at: null,
        bid_answered_by: null,
        bid_answered_via: null,
      });
    });

    it('brings a closed prospect back to the first visible Bid ready stage', async () => {
      start('declined');
      await service.giveBid(CAND, CHAPTER, ACTOR);
      expect(row).toMatchObject({ stage: 'ready', closed_reason: null });
    });

    it('falls back to the first visible stage that is not closed', async () => {
      stages = STAGES.filter((s) => s.key !== 'ready');
      start('none', { stage: 'closed', closed_reason: 'no_response' });
      await service.giveBid(CAND, CHAPTER, ACTOR);
      expect(row).toMatchObject({ stage: 'new', closed_reason: null });
    });

    it('leaves an open prospect in their stage', async () => {
      await service.giveBid(CAND, CHAPTER, ACTOR);
      expect(row).toMatchObject({ stage: 'met' });
      expect(mark.mock.calls[0][3]).not.toHaveProperty('stage');
    });

    it('leaves nothing for the old hourly expiry to match', async () => {
      start('none', { bid_expires_at: BEFORE });
      await service.giveBid(CAND, CHAPTER, ACTOR);
      expect(row).toMatchObject({ bid_expires_at: null });
    });
  });

  it('bid not given forgets who gave it', async () => {
    start('extended');
    await expect(service.undoBid(CAND, CHAPTER, ACTOR)).resolves.toMatchObject({
      bid_state: 'none',
      bid_extended_at: null,
      bid_extended_by_name: null,
    });
    expect(row).toMatchObject({ bid_extended_at: null, bid_extended_by: null });
  });

  it('said no closes the prospect and clears the follow-up in the same write', async () => {
    start('extended');
    await expect(
      service.markSaidNo(CAND, CHAPTER, ACTOR),
    ).resolves.toMatchObject({
      bid_state: 'declined',
      bid_extended_at: BEFORE,
      bid_answered_at: NOW,
      bid_answered_by_name: `N ${ACTOR}`,
      bid_answered_via: 'member',
    });
    expect(mark).toHaveBeenCalledTimes(1);
    expect(row).toMatchObject({
      stage: 'closed',
      closed_reason: 'not_interested',
      follow_up_on: null,
      follow_up_note: null,
      follow_up_user_id: null,
    });
  });

  describe('undoSaidNo', () => {
    it('goes back to the bid as it was given, and reopens them', async () => {
      start('declined');
      await expect(
        service.undoSaidNo(CAND, CHAPTER, ACTOR),
      ).resolves.toMatchObject({
        bid_state: 'extended',
        bid_extended_at: BEFORE,
        bid_extended_by_name: 'N user-b',
        bid_answered_at: null,
        bid_answered_by_name: null,
        bid_answered_via: null,
      });
      expect(row).toMatchObject({ stage: 'ready', closed_reason: null });
    });

    it('answers a bid given as it stands, and refuses one who joined', async () => {
      start('extended');
      await service.undoSaidNo(CAND, CHAPTER, ACTOR);
      expect(mark).not.toHaveBeenCalled();
      start('accepted');
      await expect(service.undoSaidNo(CAND, CHAPTER, ACTOR)).rejects.toThrow(
        ConflictError,
      );
    });
  });

  describe('joined', () => {
    it('leaves the stage and the bid alone', async () => {
      start('extended');
      await expect(
        service.markJoined(CAND, CHAPTER, ACTOR),
      ).resolves.toMatchObject({
        bid_state: 'accepted',
        bid_extended_at: BEFORE,
        bid_extended_by_name: 'N user-b',
        bid_answered_by_name: `N ${ACTOR}`,
        bid_answered_via: 'member',
      });
      expect(row).toMatchObject({ stage: 'met', follow_up_on: '2026-12-30' });
    });

    it('undoes to the bid when one was given', async () => {
      start('accepted');
      await service.undoJoined(CAND, CHAPTER, ACTOR);
      expect(row).toMatchObject({
        bid_state: 'extended',
        bid_extended_at: BEFORE,
        bid_answered_at: null,
        bid_answered_by: null,
        bid_answered_via: null,
      });
    });

    it('undoes to no bid when marked with none given, whatever date an old row held', async () => {
      start('none', { bid_extended_at: BEFORE, bid_extended_by: 'user-b' });
      await service.markJoined(CAND, CHAPTER, ACTOR);
      await service.undoJoined(CAND, CHAPTER, ACTOR);
      expect(row).toMatchObject({ bid_state: 'none', bid_extended_at: null });
    });
  });

  describe('two people at once', () => {
    /** Someone else's mark lands between this one's read and its write. */
    const meanwhile = (state: RushBidState) =>
      mark.mockImplementationOnce(() => {
        start(state);
        return Promise.resolve(null);
      });

    it('answers the same when the other made the same mark', async () => {
      start('extended');
      meanwhile('accepted');
      await expect(
        service.markJoined(CAND, CHAPTER, ACTOR),
      ).resolves.toMatchObject({
        bid_state: 'accepted',
        bid_answered_by_name: 'N user-b',
      });
    });

    it('refuses when the other made a different one', async () => {
      start('extended');
      meanwhile('declined');
      await expect(service.markJoined(CAND, CHAPTER, ACTOR)).rejects.toThrow(
        'Someone else just marked them',
      );
      expect(row?.bid_state).toBe('declined');
    });
  });

  describe('markJoinedWith', () => {
    const invite = { rush_candidate_id: CAND, chapter_id: CHAPTER };

    it('marks them joined by themselves and links their account', async () => {
      start('extended');
      await expect(service.markJoinedWith(invite, JOINER)).resolves.toBe(true);
      expect(row).toMatchObject({
        bid_state: 'accepted',
        bid_answered_at: NOW,
        bid_answered_by: null,
        bid_answered_via: 'pnm',
        user_id: JOINER,
        bid_extended_at: BEFORE,
      });
    });

    it('only links one already marked by hand, whose marker stays', async () => {
      start('accepted');
      await expect(service.markJoinedWith(invite, JOINER)).resolves.toBe(false);
      expect(row).toMatchObject({
        bid_answered_by: 'user-b',
        bid_answered_via: 'member',
        user_id: JOINER,
      });
    });

    it('keeps an account already linked', async () => {
      start('extended', { user_id: 'user-linked' });
      await expect(service.markJoinedWith(invite, JOINER)).resolves.toBe(true);
      expect(row).toMatchObject({ user_id: 'user-linked' });
    });

    it('does nothing for any other invite, or a prospect since deleted', async () => {
      await expect(
        service.markJoinedWith({ ...invite, rush_candidate_id: null }, JOINER),
      ).resolves.toBe(false);
      row = null;
      await expect(service.markJoinedWith(invite, JOINER)).resolves.toBe(false);
      expect(mark).not.toHaveBeenCalled();
    });

    it('tries again when a member marks them at the same moment', async () => {
      start('extended');
      mark.mockImplementationOnce(() => {
        start('declined');
        return Promise.resolve(null);
      });
      await expect(service.markJoinedWith(invite, JOINER)).resolves.toBe(true);
      expect(row).toMatchObject({ bid_state: 'accepted', user_id: JOINER });
    });
  });

  describe('requireInvitable', () => {
    it('lets any of the chapter’s other prospects through', async () => {
      start('declined', { pnm_id: 'pnm-1' });
      await expect(
        service.requireInvitable(CAND, CHAPTER),
      ).resolves.toBeUndefined();
    });

    it('refuses one who withdrew, still after a bid given reopened them', async () => {
      start('none', {
        stage: 'closed',
        closed_reason: 'deleted_info',
        withdrew_at: BEFORE,
      });
      await service.giveBid(CAND, CHAPTER, ACTOR);
      expect(row).toMatchObject({ closed_reason: null });
      await expect(service.requireInvitable(CAND, CHAPTER)).rejects.toThrow(
        new ConflictError('They asked not to be contacted.'),
      );
    });

    it("answers another chapter's prospect as missing", async () => {
      await expect(service.requireInvitable(CAND, 'ch-2')).rejects.toThrow(
        NotFoundError,
      );
    });
  });
});
