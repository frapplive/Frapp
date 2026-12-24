import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
} from '#test/helpers/tenant-scope.harness';
import { SupabaseCouncilOfficerRepository } from './supabase-council-officer.repository';

/** Tenant scope for a council's officers (#8921): each call names its own. */
const JOBS = ['President'];

function setup(rpcChapterArg: string) {
  // The harness tells rows apart by `id`; the table's key is the pair.
  const off = (chapter_id: string) => ({
    id: `off-${chapter_id}`,
    chapter_id,
    user_id: 'user-1',
    created_at: '2026-12-24T00:00:00Z',
  });
  const harness = createTenantHarness({
    tables: { chapter_council_email_off: [off(CHAPTER_A), off(CHAPTER_B)] },
    tenantColumns: { chapter_council_email_off: 'chapter_id' },
    rpc: {
      council_officers: { data: null },
      council_job_roles: { data: null },
      chapter_council_matches: { data: null },
      match_chapter_council_role: { data: null },
      council_officer_self: { data: null },
    },
    rpcChapterArg,
  });
  return {
    harness,
    repo: new SupabaseCouncilOfficerRepository(harness.client),
  };
}

it("a council's list names the council", async () => {
  const { harness, repo } = setup('p_council_id');
  await harness.expectTenantScoped(CHAPTER_A, async () => {
    expect(await repo.officers(CHAPTER_A, JOBS)).toEqual([]);
  });
});

it.each<[string, (repo: SupabaseCouncilOfficerRepository) => Promise<unknown>]>(
  [
    ['matches', (r) => r.matches(CHAPTER_A, JOBS)],
    [
      'match',
      (r) =>
        r.match(CHAPTER_A, 'President', { role_ids: [], none: true }, 'me'),
    ],
    ['self', (r) => r.self(CHAPTER_A, 'user-1', JOBS)],
    ['setEmailShared on', (r) => r.setEmailShared(CHAPTER_A, 'user-1', true)],
    ['setEmailShared off', (r) => r.setEmailShared(CHAPTER_A, 'user-1', false)],
  ],
)('%s stays in the chapter', async (_, call) => {
  const { harness, repo } = setup('p_chapter_id');
  await harness.expectTenantScoped(CHAPTER_A, () => call(repo));
});

it('asks about one chapter alone', async () => {
  const rpc = jest.fn().mockResolvedValue({ data: [], error: null });
  const repo = new SupabaseCouncilOfficerRepository({ rpc } as never);
  await repo.jobRoles(CHAPTER_A, JOBS);
  expect(rpc).toHaveBeenCalledWith('council_job_roles', {
    p_chapter_ids: [CHAPTER_A],
    p_labels: JOBS,
  });
});
