import { SupabaseJoinRequestRepository } from './supabase-join-request.repository';
import {
  CHAPTER_A as COUNCIL_A,
  CHAPTER_B as COUNCIL_B,
  createTenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for join requests (#8757): a write is given the other
 * council's row to try, so only the `chapter_id` filter stops it.
 * `schoolCouncils` names a school, not a council, by design.
 */
const requestIn = (councilId: string) => `request-${councilId.slice(-4)}`;
const request = (councilId: string) => ({
  id: requestIn(councilId),
  chapter_id: councilId,
  user_id: 'u-shared',
  status: 'open',
  asked_at: '2026-12-22T00:00:00Z',
  decided_by: null,
  decided_at: null,
});

function setup() {
  const harness = createTenantHarness({
    tables: { join_requests: [request(COUNCIL_A), request(COUNCIL_B)] },
    rpc: {
      ask_to_join: { data: true },
      open_join_requests: { data: [] },
    },
  });
  return { harness, repo: new SupabaseJoinRequestRepository(harness.client) };
}

describe('SupabaseJoinRequestRepository tenant scope', () => {
  it.each<[string, (repo: SupabaseJoinRequestRepository) => Promise<unknown>]>([
    ['ask', (repo) => repo.ask(COUNCIL_A, 'u-shared')],
    ['findOpen', (repo) => repo.findOpen(COUNCIL_A)],
    [
      'decide',
      (repo) =>
        repo.decide(COUNCIL_A, requestIn(COUNCIL_B), {
          status: 'accepted',
          decidedBy: 'u-officer',
        }),
    ],
    ['reopen', (repo) => repo.reopen(COUNCIL_A, requestIn(COUNCIL_B))],
  ])('%s names its council', async (_, call) => {
    const { harness, repo } = setup();
    await harness.expectTenantScoped(COUNCIL_A, () => call(repo));
  });

  it('decide answers an open ask once, and says whose it was', async () => {
    const { repo } = setup();
    const dismiss = () =>
      repo.decide(COUNCIL_A, requestIn(COUNCIL_A), {
        status: 'dismissed',
        decidedBy: 'u-officer',
      });
    await expect(dismiss()).resolves.toBe('u-shared');
    await expect(dismiss()).resolves.toBeNull();
  });
});
