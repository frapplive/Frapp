import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  inA,
  inB,
} from '#test/helpers/tenant-scope.harness';
import { SupabasePlanCancellationRepository } from './supabase-plan-cancellation.repository';

const said = {
  reason: 'missing_something',
  comment: 'A budget',
  created_at: '2027-10-10T12:00:00.000Z',
  emailed_at: null,
} as const;

const seeded = () => {
  const harness = createTenantHarness({
    tables: {
      plan_cancellations: [
        inA({ id: 'a', ...said }),
        inB({ id: 'b', ...said }),
        inA({ id: 'a-price', ...said, reason: 'too_expensive' }),
        inB({ id: 'b-price', ...said, reason: 'too_expensive' }),
      ],
    },
  });
  return new SupabasePlanCancellationRepository(harness.client);
};

describe('SupabasePlanCancellationRepository', () => {
  it('finds only what says something is missing', async () => {
    const found = await seeded().findUnsent(
      new Date('2027-10-09T00:00:00.000Z'),
    );
    expect(found.map(({ id, chapter_id }) => [id, chapter_id])).toEqual([
      ['a', CHAPTER_A],
      ['b', CHAPTER_B],
    ]);
  });

  it('lets one caller email it, and the next only once it is given back', async () => {
    const repo = seeded();
    await expect(repo.claimEmail('a')).resolves.toBe(true);
    await expect(repo.claimEmail('a')).resolves.toBe(false);
    await repo.releaseEmail('a');
    await expect(repo.claimEmail('a')).resolves.toBe(true);
  });
});
