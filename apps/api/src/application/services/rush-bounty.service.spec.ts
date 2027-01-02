import type {
  RushBounty,
  RushBountyClaim,
  RushBountySeason,
} from '#domain/entities/rush-bounty.entity';
import type { IRushBountyRepository } from '#domain/repositories/rush-bounty.repository.interface';
import type { IUserRepository } from '#domain/repositories/user.repository.interface';
import {
  ConflictError,
  InvalidInputError,
  NotAllowedError,
  NotFoundError,
} from '#domain/errors/domain-error';
import type { NotificationService } from './notification.service';
import type { RbacService } from './rbac.service';
import { RushBountyService } from './rush-bounty.service';

const CHAPTER = 'ch-1';
const SEASON = 'season-1';
const CHAIR = 'chair-1';
const MEMBER = 'member-1';
const OTHER = 'member-2';

const season: RushBountySeason = {
  id: SEASON,
  chapter_id: CHAPTER,
  started_at: '2027-01-01T12:00:00.000Z',
  started_by: CHAIR,
  ended_at: null,
};

const bounty = (over: Partial<RushBounty> = {}): RushBounty => ({
  id: 'b-1',
  chapter_id: CHAPTER,
  season_id: SEASON,
  title: 'Bring a prospect to the cookout',
  details: null,
  points: 100,
  per_member: null,
  seats: null,
  needs_prospect: false,
  ends_on: null,
  posted_by: CHAIR,
  created_at: '2027-01-01T12:00:00.000Z',
  updated_at: '2027-01-01T12:00:00.000Z',
  ended_at: null,
  ...over,
});

const claim = (over: Partial<RushBountyClaim> = {}): RushBountyClaim => ({
  id: 'c-1',
  chapter_id: CHAPTER,
  bounty_id: 'b-1',
  member_id: MEMBER,
  status: 'turned_in',
  proof_note: 'Brought Sam',
  candidate_id: null,
  turned_in_at: '2027-01-01T13:00:00.000Z',
  sent_back_reason: null,
  sent_back_at: null,
  decided_by: null,
  confirmed_at: null,
  points_due: 100,
  points_paid: null,
  created_at: '2027-01-01T13:00:00.000Z',
  updated_at: '2027-01-01T13:00:00.000Z',
  ...over,
});

function setUp(keys: Record<string, string[]> = {}) {
  const repo: jest.Mocked<IRushBountyRepository> = {
    findOpenSeason: jest.fn().mockResolvedValue(season),
    openSeason: jest.fn().mockResolvedValue(season),
    listBounties: jest.fn().mockResolvedValue([bounty()]),
    findBounty: jest.fn().mockResolvedValue(bounty()),
    createBounty: jest.fn(async (_chapter, input) => bounty(input)),
    updateBounty: jest.fn().mockResolvedValue(bounty()),
    endBounty: jest.fn().mockResolvedValue(bounty()),
    listClaims: jest.fn().mockResolvedValue([]),
    findClaim: jest.fn().mockResolvedValue(claim()),
    take: jest.fn(
      async (_chapter, _bounty, member, status, proof, candidate) => ({
        ok: true as const,
        claim: claim({
          member_id: member,
          status,
          proof_note: proof,
          candidate_id: candidate,
        }),
      }),
    ),
    turnIn: jest.fn(async (_chapter, id, member, proof, candidate, due) =>
      claim({
        id,
        member_id: member,
        proof_note: proof,
        candidate_id: candidate,
        points_due: due,
      }),
    ),
    giveBack: jest.fn().mockResolvedValue(claim({ status: 'given_back' })),
    sendBack: jest.fn().mockResolvedValue(claim({ status: 'sent_back' })),
    confirm: jest
      .fn()
      .mockResolvedValue(claim({ status: 'confirmed', points_paid: 100 })),
    earnedInSeason: jest.fn().mockResolvedValue([]),
    findProspects: jest.fn().mockResolvedValue([]),
  };
  const users = {
    findDisplayIdentitiesByIds: jest.fn(async (ids: string[]) =>
      ids.map((id) => ({ id, display_name: `Name of ${id}` })),
    ),
  } as unknown as IUserRepository;
  const rbac = {
    memberHasAnyPermission: jest.fn(
      async (_chapter: string, user: string, wanted: string[]) =>
        wanted.some((key) => (keys[user] ?? []).includes(key)),
    ),
  } as unknown as RbacService;
  const notifications = {
    timeZonesFor: jest.fn(async () => new Map([[MEMBER, 'America/Chicago']])),
    notifyUser: jest.fn().mockResolvedValue(undefined),
  } as unknown as jest.Mocked<NotificationService>;
  const service = new RushBountyService(repo, users, rbac, notifications);
  return { service, repo, notifications };
}

describe('RushBountyService', () => {
  describe('posting', () => {
    it('opens the season with the first bounty', async () => {
      const { service, repo } = setUp();
      repo.findOpenSeason.mockResolvedValueOnce(null);
      await service.post(CHAPTER, CHAIR, {
        title: '  Work the tabling table  ',
        details: '   ',
        points: 80,
        per_member: null,
        seats: 3,
        needs_prospect: false,
        ends_on: null,
      });
      expect(repo.openSeason).toHaveBeenCalledWith(CHAPTER, CHAIR);
      expect(repo.createBounty).toHaveBeenCalledWith(
        CHAPTER,
        expect.objectContaining({
          season_id: SEASON,
          title: 'Work the tabling table',
          details: null,
          seats: 3,
          posted_by: CHAIR,
        }),
      );
    });

    it('says a bounty taken down can’t be changed', async () => {
      const { service, repo } = setUp();
      repo.updateBounty.mockResolvedValueOnce(null);
      repo.findBounty.mockResolvedValueOnce(
        bounty({ ended_at: '2027-01-02T00:00:00Z' }),
      );
      await expect(
        service.change(CHAPTER, 'b-1', { points: 5 }),
      ).rejects.toMatchObject({
        body: { code: 'rush_bounty.ended' },
      });
    });
  });

  describe('earning', () => {
    it('turns in a bounty without places as a new claim', async () => {
      const { service, repo } = setUp();
      const result = await service.turnIn(CHAPTER, MEMBER, 'b-1', {
        proof_note: ' Brought Sam ',
        candidate_id: null,
      });
      expect(repo.take).toHaveBeenCalledWith(
        CHAPTER,
        'b-1',
        MEMBER,
        'turned_in',
        'Brought Sam',
        null,
      );
      expect(result.status).toBe('turned_in');
    });

    it('turns in on the member’s own place when they hold one', async () => {
      const { service, repo } = setUp();
      repo.findBounty.mockResolvedValue(bounty({ seats: 3 }));
      repo.listClaims.mockResolvedValueOnce([
        claim({
          id: 'c-9',
          status: 'working',
          proof_note: null,
          turned_in_at: null,
        }),
      ]);
      await service.turnIn(CHAPTER, MEMBER, 'b-1', {
        proof_note: 'Two hours at the table',
        candidate_id: null,
      });
      expect(repo.turnIn).toHaveBeenCalledWith(
        CHAPTER,
        'c-9',
        MEMBER,
        'Two hours at the table',
        null,
        100,
      );
      expect(repo.take).not.toHaveBeenCalled();
    });

    it('asks for something new on a claim that was sent back', async () => {
      const { service, repo } = setUp();
      repo.listClaims.mockResolvedValueOnce([claim({ status: 'sent_back' })]);
      await expect(
        service.turnIn(CHAPTER, MEMBER, 'b-1', {
          proof_note: 'Brought Sam',
          candidate_id: null,
        }),
      ).rejects.toBeInstanceOf(InvalidInputError);
    });

    it('counts a new prospect as a change on a claim sent back', async () => {
      const { service, repo } = setUp();
      repo.findProspects.mockResolvedValueOnce([
        { id: 'cand-2', display_name: 'Sam', user_id: null },
      ]);
      repo.listClaims.mockResolvedValueOnce([
        claim({ status: 'sent_back', candidate_id: 'cand-1' }),
      ]);
      await service.turnIn(CHAPTER, MEMBER, 'b-1', {
        proof_note: 'Brought Sam',
        candidate_id: 'cand-2',
      });
      expect(repo.turnIn).toHaveBeenCalled();
    });

    it('turns a claim in again after the last day, but starts none', async () => {
      const { service, repo } = setUp();
      repo.findBounty.mockResolvedValue(bounty({ ends_on: '2000-01-01' }));
      repo.listClaims.mockResolvedValueOnce([
        claim({ status: 'sent_back', proof_note: 'Old' }),
      ]);
      await service.turnIn(CHAPTER, MEMBER, 'b-1', {
        proof_note: 'New',
        candidate_id: null,
      });
      expect(repo.turnIn).toHaveBeenCalled();
      await expect(
        service.turnIn(CHAPTER, MEMBER, 'b-1', {
          proof_note: 'New',
          candidate_id: null,
        }),
      ).rejects.toMatchObject({ body: { code: 'rush_bounty.ended' } });
    });

    it('says a claim started on another device has moved', async () => {
      const { service, repo } = setUp();
      repo.findBounty.mockResolvedValue(bounty({ seats: 3 }));
      repo.take.mockResolvedValueOnce({ ok: false, reason: 'taken' });
      await expect(service.take(CHAPTER, MEMBER, 'b-1')).rejects.toMatchObject({
        body: { code: 'rush_bounty.claim_moved' },
      });
    });

    it('needs the prospect a bounty asks for', async () => {
      const { service, repo } = setUp();
      repo.findBounty.mockResolvedValue(bounty({ needs_prospect: true }));
      await expect(
        service.turnIn(CHAPTER, MEMBER, 'b-1', {
          proof_note: 'Met',
          candidate_id: null,
        }),
      ).rejects.toMatchObject({ body: { code: 'rush_bounty.needs_prospect' } });
    });

    it('refuses a proof that names the member’s own prospect record', async () => {
      const { service, repo } = setUp();
      repo.findProspects.mockResolvedValueOnce([
        { id: 'cand-1', display_name: 'Me', user_id: MEMBER },
      ]);
      await expect(
        service.turnIn(CHAPTER, MEMBER, 'b-1', {
          proof_note: 'Met',
          candidate_id: 'cand-1',
        }),
      ).rejects.toBeInstanceOf(NotAllowedError);
    });

    it('refuses a bounty past its last day in the member’s own zone', async () => {
      const { service, repo } = setUp();
      repo.findBounty.mockResolvedValue(bounty({ ends_on: '2000-01-01' }));
      await expect(service.take(CHAPTER, MEMBER, 'b-1')).rejects.toMatchObject({
        body: { code: 'rush_bounty.ended' },
      });
      expect(repo.take).not.toHaveBeenCalled();
    });

    it('says a full bounty is full', async () => {
      const { service, repo } = setUp();
      repo.take.mockResolvedValueOnce({ ok: false, reason: 'full' });
      await expect(service.take(CHAPTER, MEMBER, 'b-1')).rejects.toMatchObject({
        body: { code: 'rush_bounty.full' },
      });
    });

    it('gives back only the member’s own claim', async () => {
      const { service, repo } = setUp();
      repo.giveBack.mockResolvedValueOnce(null);
      repo.findClaim.mockResolvedValueOnce(claim({ member_id: OTHER }));
      await expect(
        service.giveBack(CHAPTER, MEMBER, 'c-1'),
      ).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('checking', () => {
    it('never lets a member confirm their own claim, whatever its state', async () => {
      const { service, repo } = setUp();
      repo.findClaim.mockResolvedValueOnce(
        claim({ member_id: CHAIR, status: 'confirmed' }),
      );
      await expect(
        service.confirm(CHAPTER, CHAIR, 'c-1'),
      ).rejects.toBeInstanceOf(NotAllowedError);
      expect(repo.confirm).not.toHaveBeenCalled();
    });

    it('confirms, pays and tells the member, without their proof in the push', async () => {
      const { service, repo, notifications } = setUp();
      await service.confirm(CHAPTER, CHAIR, 'c-1');
      expect(repo.confirm).toHaveBeenCalledWith(CHAPTER, 'c-1', CHAIR);
      expect(notifications.notifyUser).toHaveBeenCalledWith(
        MEMBER,
        CHAPTER,
        expect.objectContaining({
          title: '+100 rush points',
          category: 'rush',
        }),
      );
      const [, , payload] = notifications.notifyUser.mock.calls[0];
      expect(JSON.stringify(payload)).not.toContain('Brought Sam');
    });

    it('says a claim another key holder decided first has moved', async () => {
      const { service, repo } = setUp();
      repo.confirm.mockResolvedValueOnce(null);
      await expect(
        service.confirm(CHAPTER, CHAIR, 'c-1'),
      ).rejects.toBeInstanceOf(ConflictError);
    });

    it('keeps the send-back reason out of the push', async () => {
      const { service, notifications } = setUp();
      await service.sendBack(CHAPTER, CHAIR, 'c-1', 'Which prospect was this?');
      const [, , payload] = notifications.notifyUser.mock.calls[0];
      expect(JSON.stringify(payload)).not.toContain('Which prospect');
    });

    it('keeps the decision when the push fails', async () => {
      const { service, notifications } = setUp();
      notifications.notifyUser.mockRejectedValueOnce(new Error('push down'));
      await expect(
        service.confirm(CHAPTER, CHAIR, 'c-1'),
      ).resolves.toMatchObject({
        status: 'confirmed',
      });
    });
  });

  describe('the board', () => {
    it('is empty before the first bounty', async () => {
      const { service, repo } = setUp({ [MEMBER]: ['rush:add'] });
      repo.findOpenSeason.mockResolvedValueOnce(null);
      await expect(service.board(CHAPTER, MEMBER)).resolves.toMatchObject({
        season_started_at: null,
        can_earn: true,
        can_run: false,
        bounties: [],
      });
    });

    it('counts places, hides others’ proof, and ranks ties together', async () => {
      const { service, repo } = setUp({ [MEMBER]: ['rush:add'] });
      repo.listBounties.mockResolvedValueOnce([bounty({ seats: 2 })]);
      repo.listClaims.mockResolvedValueOnce([
        claim({ id: 'c-1', member_id: OTHER, status: 'turned_in' }),
        claim({
          id: 'c-2',
          member_id: MEMBER,
          status: 'working',
          proof_note: null,
        }),
        claim({ id: 'c-3', member_id: 'member-3', status: 'given_back' }),
      ]);
      repo.earnedInSeason.mockResolvedValueOnce([
        { member_id: OTHER, earned: 300 },
        { member_id: MEMBER, earned: 300 },
        { member_id: 'member-3', earned: 50 },
      ]);
      const board = await service.board(CHAPTER, MEMBER);
      expect(board.bounties[0]).toMatchObject({
        seats_left: 0,
        mine: 1,
        can_start: false,
      });
      expect(board.mine.map((row) => row.id)).toEqual(['c-2']);
      expect(board.to_check).toEqual([]);
      expect(board.earned).toBe(300);
      expect(board.standings.map((row) => row.place)).toEqual([1, 1, 3]);
    });

    it('shows a key holder what waits, with proof, and never their own to decide', async () => {
      const { service, repo } = setUp({
        [CHAIR]: ['rush:bounties', 'rush:add'],
      });
      repo.listClaims.mockResolvedValueOnce([
        claim({ id: 'c-1', member_id: MEMBER }),
        claim({ id: 'c-2', member_id: CHAIR }),
      ]);
      const board = await service.board(CHAPTER, CHAIR);
      expect(board.to_check).toEqual([
        expect.objectContaining({
          id: 'c-1',
          proof_note: 'Brought Sam',
          can_decide: true,
        }),
        expect.objectContaining({ id: 'c-2', can_decide: false }),
      ]);
    });
  });
});
