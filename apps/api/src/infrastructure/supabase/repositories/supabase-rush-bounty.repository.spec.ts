import { SupabaseRushBountyRepository } from './supabase-rush-bounty.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  inA,
  inB,
  USER_SHARED,
  USER_A,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

const SEASON_A = '0a000000-0000-4000-8000-000000009507';
const SEASON_B = '0b000000-0000-4000-8000-000000009507';
const BOUNTY_A = '0a000000-0000-4000-8000-000000000011';
const BOUNTY_B = '0b000000-0000-4000-8000-000000000011';
const CLAIM_A = '0a000000-0000-4000-8000-000000000021';
const CLAIM_B = '0b000000-0000-4000-8000-000000000021';
const CAND_A = '0a000000-0000-4000-8000-000000000031';
const CAND_B = '0b000000-0000-4000-8000-000000000031';

const season = (id: string) => ({
  id,
  started_at: '2027-01-01T12:00:00.000Z',
  started_by: USER_SHARED,
  ended_at: null,
});
const bounty = (id: string, season_id: string) => ({
  id,
  season_id,
  title: 'Bring a prospect to the cookout',
  points: 100,
  seats: null,
  per_member: null,
  ended_at: null,
  posted_by: USER_SHARED,
  created_at: '2027-01-01T12:00:00.000Z',
});
const claim = (id: string, bounty_id: string) => ({
  id,
  bounty_id,
  member_id: USER_SHARED,
  status: 'turned_in',
  proof_note: 'Brought Sam',
  created_at: '2027-01-01T13:00:00.000Z',
});
const entry = (id: string, season_id: string) => ({
  id,
  season_id,
  member_id: USER_SHARED,
  amount: 100,
});

describe('SupabaseRushBountyRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseRushBountyRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      tables: {
        rush_bounty_seasons: [inA(season(SEASON_A)), inB(season(SEASON_B))],
        rush_bounties: [
          inA(bounty(BOUNTY_A, SEASON_A)),
          inB(bounty(BOUNTY_B, SEASON_B)),
        ],
        rush_bounty_claims: [
          inA(claim(CLAIM_A, BOUNTY_A)),
          inB(claim(CLAIM_B, BOUNTY_B)),
        ],
        rush_point_entries: [
          inA(entry('0a000000-0000-4000-8000-000000000041', SEASON_A)),
          inB(entry('0b000000-0000-4000-8000-000000000041', SEASON_B)),
        ],
        rush_candidates: [
          inA({ id: CAND_A, display_name: 'Sam', user_id: null }),
          inB({ id: CAND_B, display_name: 'Sam', user_id: null }),
        ],
      },
      // Each row points at its own chapter's parent.
      collisionExempt: {
        rush_bounties: ['season_id'],
        rush_bounty_claims: ['bounty_id'],
        rush_point_entries: ['season_id'],
      },
      rpc: {
        take_rush_bounty: { data: [] },
        confirm_rush_bounty_claim: { data: [] },
      },
    });
    repo = new SupabaseRushBountyRepository(harness.client);
  });

  it('finds only the caller chapter’s open season', async () => {
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.findOpenSeason(CHAPTER_B),
      ),
    ).resolves.toMatchObject({ id: SEASON_B });
  });

  it('lists and finds bounties within the chapter', async () => {
    const listed = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.listBounties(CHAPTER_B, SEASON_B),
    );
    expect(listed.map((row) => row.id)).toEqual([BOUNTY_B]);
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.findBounty(CHAPTER_B, BOUNTY_A),
      ),
    ).resolves.toBeNull();
  });

  it('changes and takes down only the chapter’s own bounty', async () => {
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.updateBounty(CHAPTER_B, BOUNTY_A, { points: 5 }),
      ),
    ).resolves.toBeNull();
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.endBounty(CHAPTER_B, BOUNTY_A),
      ),
    ).resolves.toBeNull();
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.endBounty(CHAPTER_B, BOUNTY_B),
      ),
    ).resolves.toMatchObject({ id: BOUNTY_B });
  });

  it('posts into the caller’s chapter', async () => {
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.createBounty(CHAPTER_B, {
        season_id: SEASON_B,
        title: 'Work the tabling table',
        details: null,
        points: 80,
        per_member: null,
        seats: 3,
        needs_prospect: false,
        ends_on: null,
        posted_by: USER_SHARED,
      }),
    );
  });

  it('lists and finds claims within the chapter', async () => {
    const listed = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.listClaims(CHAPTER_B, [BOUNTY_A, BOUNTY_B]),
    );
    expect(listed.map((row) => row.id)).toEqual([CLAIM_B]);
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.findClaim(CHAPTER_B, CLAIM_A),
      ),
    ).resolves.toBeNull();
  });

  it('moves only the chapter’s own claims', async () => {
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.sendBack(CHAPTER_B, CLAIM_A, USER_A, 'Which prospect?'),
      ),
    ).resolves.toBeNull();
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.sendBack(CHAPTER_B, CLAIM_B, USER_A, 'Which prospect?'),
      ),
    ).resolves.toMatchObject({ id: CLAIM_B, status: 'sent_back' });
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.giveBack(CHAPTER_B, CLAIM_A, USER_SHARED),
      ),
    ).resolves.toBeNull();
  });

  it('never lets the claim’s member send it back', async () => {
    await expect(
      repo.sendBack(CHAPTER_B, CLAIM_B, USER_SHARED, 'No'),
    ).resolves.toBeNull();
  });

  it('sums rush points within the chapter and season', async () => {
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.earnedInSeason(CHAPTER_B, SEASON_B),
      ),
    ).resolves.toEqual([{ member_id: USER_SHARED, earned: 100 }]);
  });

  it('finds only the chapter’s prospects', async () => {
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.findProspects(CHAPTER_B, [CAND_A, CAND_B]),
      ),
    ).resolves.toEqual([
      expect.objectContaining({ id: CAND_B, display_name: 'Sam' }),
    ]);
  });

  it('takes and confirms through functions that take the chapter', async () => {
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.take(CHAPTER_B, BOUNTY_B, USER_SHARED, 'working', null, null),
    );
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.confirm(CHAPTER_B, CLAIM_B, USER_A),
    );
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'take_rush_bounty',
        args: {
          p_bounty_id: BOUNTY_B,
          p_chapter_id: CHAPTER_B,
          p_member_id: USER_SHARED,
          p_status: 'working',
          p_proof_note: null,
          p_candidate_id: null,
        },
      },
      {
        fn: 'confirm_rush_bounty_claim',
        args: {
          p_claim_id: CLAIM_B,
          p_chapter_id: CHAPTER_B,
          p_decided_by: USER_A,
        },
      },
    ]);
  });
});
