import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  inA,
  inB,
} from '#test/helpers/tenant-scope.harness';
import { SupabasePlanCreditRepository } from './supabase-plan-credit.repository';

const open = {
  months: 2,
  reason: 'brought',
  other_chapter_id: null,
  created_at: '2027-11-10T12:00:00.000Z',
  claimed_at: null,
  applied_at: null,
  active_through: null,
  told_at: null,
};
const applied = { ...open, applied_at: '2027-11-10T13:00:00.000Z' };

const seeded = () => {
  const harness = createTenantHarness({
    tables: {
      plan_credits: [
        inA({ id: 'a', ...open }),
        inB({ id: 'b', ...open }),
        inA({ id: 'a-applied', ...applied }),
        inB({ id: 'b-applied', ...applied }),
      ],
    },
  });
  return { harness, repo: new SupabasePlanCreditRepository(harness.client) };
};

describe('SupabasePlanCreditRepository', () => {
  it("lists only the chapter's own", async () => {
    const { harness, repo } = seeded();
    const found = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findByChapter(CHAPTER_A),
    );
    expect(found.map(({ id }) => id).sort()).toEqual(['a', 'a-applied']);
  });

  it('sweeps every chapter for what is not in Stripe yet', async () => {
    const found = await seeded().repo.findUnapplied();
    expect(found.map(({ id, chapter_id }) => [id, chapter_id])).toEqual([
      ['a', CHAPTER_A],
      ['b', CHAPTER_B],
    ]);
  });

  it('finds what is in Stripe and nobody was told about', async () => {
    const { repo } = seeded();
    const since = new Date('2027-11-09T00:00:00.000Z');
    await expect(repo.claimTelling('a-applied')).resolves.toBe(true);
    await expect(repo.claimTelling('a-applied')).resolves.toBe(false);
    expect((await repo.findUntold(since)).map(({ id }) => id)).toEqual([
      'b-applied',
    ]);
    await repo.releaseTelling('a-applied');
    expect(await repo.findUntold(since)).toHaveLength(2);
  });

  it('never hands out one that was applied', async () => {
    const { repo } = seeded();
    await expect(repo.claim('a')).resolves.toBe(true);
    await repo.markApplied('a', '2028-01-31');
    await expect(repo.claim('a')).resolves.toBe(false);
  });
});
