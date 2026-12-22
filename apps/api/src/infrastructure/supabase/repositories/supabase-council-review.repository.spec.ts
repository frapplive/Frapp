import { SupabaseCouncilReviewRepository } from './supabase-council-review.repository';
import {
  CHAPTER_A as COUNCIL_A,
  CHAPTER_B as COUNCIL_B,
  createTenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for council reviews (#8756). A review is its council's, keyed
 * by `council_id`; the twins collide on every other column, so only that
 * filter tells them apart. `openLink`, `decide` and a sweep's
 * `claimMail` name no council by design: the first two take the link's hash,
 * and the sweep serves them all.
 */
const review = (councilId: string) => ({
  // The harness tells rows apart by `id`; this table's key is its council.
  id: `r-${councilId.slice(-4)}`,
  council_id: councilId,
  status: 'asked',
  started_by: 'u-shared',
  started_title: 'President',
  reference: null,
  proof: null,
  link_hash: null,
  link_expires_at: null,
  decided_by: null,
  decided_at: null,
  mail_due_at: null,
  mail_attempts: 0,
  created_at: '2026-12-22T00:00:00Z',
});

function setup() {
  const harness = createTenantHarness({
    tables: { council_reviews: [review(COUNCIL_A), review(COUNCIL_B)] },
    tenantColumns: { council_reviews: 'council_id' },
    rpc: {
      council_review_facts: { data: null },
      claim_council_review_mail: { data: [] },
    },
    rpcChapterArg: 'p_council_id',
  });
  return {
    harness,
    repo: new SupabaseCouncilReviewRepository(harness.client),
  };
}

describe('SupabaseCouncilReviewRepository tenant scope', () => {
  it.each<
    [string, (repo: SupabaseCouncilReviewRepository) => Promise<unknown>]
  >([
    ['find', (repo) => repo.find(COUNCIL_A)],
    ['findFacts', (repo) => repo.findFacts(COUNCIL_A)],
    [
      'saveStart',
      (repo) =>
        repo.saveStart(COUNCIL_A, {
          started_title: 'President',
          reference: null,
        }),
    ],
    [
      'settleMail with a new link',
      (repo) =>
        repo.settleMail(COUNCIL_A, 'asked', new Date(), {
          hash: 'hash',
          expiresAt: new Date(),
        }),
    ],
    ['settleMail', (repo) => repo.settleMail(COUNCIL_A, 'asked', null)],
    ['claimMail for one council', (repo) => repo.claimMail(1, COUNCIL_A)],
  ])('%s names its council', async (_, call) => {
    const { harness, repo } = setup();
    await harness.expectTenantScoped(COUNCIL_A, () => call(repo));
  });

  it('answer changes only an asked council, and says whether it did', async () => {
    const { harness, repo } = setup();
    const answer = () =>
      harness.expectTenantScoped(COUNCIL_A, () =>
        repo.answer(COUNCIL_A, 'advisor@northfield.edu'),
      );
    expect(await answer()).toBe(true);
    expect(await answer()).toBe(false);
    expect((await repo.find(COUNCIL_B))?.status).toBe('asked');
  });
});
