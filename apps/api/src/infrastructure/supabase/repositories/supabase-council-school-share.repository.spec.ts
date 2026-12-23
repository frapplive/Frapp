import { SupabaseCouncilSchoolShareRepository } from './supabase-council-school-share.repository';
import {
  CHAPTER_A as COUNCIL_A,
  CHAPTER_B as COUNCIL_B,
  createTenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for school shares (#8827). The twins hold the same address and
 * the same pieces. `findByEmail` and `markOpened` (the reader's own shares)
 * and the sweep's `claimMail` and `markMailed` name no council by design.
 */
const share = (id: string, councilId: string) => ({
  id,
  council_id: councilId,
  email: 'fsl@northfield.edu',
  pieces: ['numbers'],
  created_by: null,
  opened_by: null,
  opened_at: null,
  mail_due_at: null,
  mail_attempts: 0,
  created_at: '2026-12-22T00:00:00Z',
  updated_at: '2026-12-22T00:00:00Z',
});

function setup() {
  const harness = createTenantHarness({
    tables: {
      council_school_shares: [
        share('share-a', COUNCIL_A),
        share('share-b', COUNCIL_B),
      ],
    },
    tenantColumns: { council_school_shares: 'council_id' },
    rpc: { council_school_list: { data: null } },
    rpcChapterArg: 'p_council_id',
  });
  return {
    harness,
    repo: new SupabaseCouncilSchoolShareRepository(harness.client),
  };
}

describe("the reader's own shares", () => {
  it('finds only the address asked for, at councils Frapp approved', async () => {
    const council = (verified: string | null) => ({
      council_verified_at: verified,
    });
    const harness = createTenantHarness({
      tables: {
        council_school_shares: [
          { ...share('mine', COUNCIL_A), council: council('2026-12-22') },
          { ...share('waiting', COUNCIL_B), council: council(null) },
          {
            ...share('theirs', COUNCIL_A),
            email: 'other@northfield.edu',
            council: council('2026-12-22'),
          },
          {
            ...share('theirs-waiting', COUNCIL_B),
            email: 'other@northfield.edu',
            council: council(null),
          },
        ],
      },
      tenantColumns: { council_school_shares: 'council_id' },
      collisionExempt: { council_school_shares: ['council'] },
    });
    const repo = new SupabaseCouncilSchoolShareRepository(harness.client);
    const found = await repo.findByEmail('fsl@northfield.edu');
    expect(found.map((row) => row.id)).toEqual(['mine']);
  });
});

describe('SupabaseCouncilSchoolShareRepository tenant scope', () => {
  it("lists one council's addresses", async () => {
    const { harness, repo } = setup();
    const found = await harness.expectTenantScoped(COUNCIL_A, () =>
      repo.findByCouncil(COUNCIL_A),
    );
    expect(found.map((row) => row.id)).toEqual(['share-a']);
  });

  it("reads one council's list", async () => {
    const { harness, repo } = setup();
    await harness.expectTenantScoped(COUNCIL_A, () =>
      repo.readList(COUNCIL_A, 'u-shared', []),
    );
  });

  it.each<
    [
      string,
      (
        repo: SupabaseCouncilSchoolShareRepository,
        id: string,
      ) => Promise<boolean>,
    ]
  >([
    ['setPieces', (repo, id) => repo.setPieces(COUNCIL_A, id, ['officers'])],
    ['delete', (repo, id) => repo.delete(COUNCIL_A, id)],
  ])("%s takes a council's own share, never another's", async (_, call) => {
    const { harness, repo } = setup();
    const run = (id: string) =>
      harness.expectTenantScoped(COUNCIL_A, () => call(repo, id));
    await expect(run('share-b')).resolves.toBe(false);
    await expect(run('share-a')).resolves.toBe(true);
  });
});
