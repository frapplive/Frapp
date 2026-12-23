import { SupabaseRushMarkRepository } from './supabase-rush-mark.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

const CAND_A = '0a000000-0000-4000-8000-000000000094';
const CAND_B = '0b000000-0000-4000-8000-000000000094';

const bid = {
  bid_state: 'extended',
  bid_status: 'extended',
  user_id: null,
};

describe('SupabaseRushMarkRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseRushMarkRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      tables: {
        rush_candidates: [
          inA({ id: CAND_A, ...bid }),
          inB({ id: CAND_B, ...bid }),
        ],
        pnm_interests: [
          inA({ id: 'i-a', pnm_id: 'pnm-1', withdrawn_at: '2026-12-01' }),
          inB({ id: 'i-b', pnm_id: 'pnm-1', withdrawn_at: null }),
        ],
      },
      // Whether they withdrew is what the read answers, per chapter.
      collisionExempt: { pnm_interests: ['withdrawn_at'] },
    });
    repo = new SupabaseRushMarkRepository(harness.client);
  });

  it("marks only the caller chapter's prospect", async () => {
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.mark(CAND_A, CHAPTER_B, 'extended', { bid_state: 'accepted' }),
      ),
    ).resolves.toBeNull();
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.mark(CAND_B, CHAPTER_B, 'extended', { bid_state: 'none' }),
      ),
    ).resolves.toMatchObject({ bid_state: 'none', bid_status: 'none' });
  });

  it('writes nothing once the state has moved on', async () => {
    await expect(
      repo.mark(CAND_B, CHAPTER_B, 'none', { bid_state: 'accepted' }),
    ).resolves.toBeNull();
  });

  it('leaves bid_status alone in a write that moves no state', async () => {
    await expect(
      repo.mark(CAND_B, CHAPTER_B, 'extended', { user_id: 'user-1' }),
    ).resolves.toMatchObject({ bid_status: 'extended', user_id: 'user-1' });
  });

  it('reads a withdrawal from the caller chapter alone', async () => {
    await expect(
      harness.expectTenantScoped(CHAPTER_B, () =>
        repo.hasWithdrawnInterest('pnm-1', CHAPTER_B),
      ),
    ).resolves.toBe(false);
    await expect(repo.hasWithdrawnInterest('pnm-1', CHAPTER_A)).resolves.toBe(
      true,
    );
  });
});
