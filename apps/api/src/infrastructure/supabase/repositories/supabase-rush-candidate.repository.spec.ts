import { SupabaseRushCandidateRepository } from './supabase-rush-candidate.repository';
import {
  CHAPTER_B,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

const CANDIDATE_A = '0a000000-0000-4000-8000-000000000094';
const CANDIDATE_B = '0b000000-0000-4000-8000-000000000094';

const seed = () => ({
  rush_candidates: [
    inA({
      id: CANDIDATE_A,
      display_name: 'Jane Doe',
      name_key: 'jane doe',
      user_id: null,
      stage: 'new',
      bid_status: 'none',
      created_by: USER_SHARED,
      created_at: '2026-01-01T00:00:00.000Z',
    }),
    inB({
      id: CANDIDATE_B,
      display_name: 'Jane Doe',
      name_key: 'jane doe',
      user_id: null,
      stage: 'new',
      bid_status: 'none',
      created_by: USER_SHARED,
      created_at: '2026-01-01T00:00:00.000Z',
    }),
  ],
});

describe('SupabaseRushCandidateRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseRushCandidateRepository;

  beforeEach(() => {
    harness = createTenantHarness({ tables: seed() });
    repo = new SupabaseRushCandidateRepository(harness.client);
  });

  it('findById returns only the caller chapter candidate', async () => {
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findById(CANDIDATE_B, CHAPTER_B),
    );
    expect(found?.id).toBe(CANDIDATE_B);

    const leaked = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findById(CANDIDATE_A, CHAPTER_B),
    );
    expect(leaked).toBeNull();
  });

  it('findByNameKey returns only the caller chapter candidate', async () => {
    const found = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.findByNameKey(CHAPTER_B, 'jane doe'),
    );
    expect(found.map((row) => row.id)).toEqual([CANDIDATE_B]);
  });

  it('create stamps the caller chapter and does not write a twin', async () => {
    const created = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.create({
        chapter_id: CHAPTER_B,
        display_name: 'Pat Lee',
        user_id: null,
        stage: 'new',
        closed_reason: null,
        bid_status: 'none',
        bid_state: 'none',
        created_by: USER_SHARED,
      }),
    );
    expect(created.chapter_id).toBe(CHAPTER_B);
    expect(
      harness
        .rows('rush_candidates')
        .filter((r) => r.display_name === 'Pat Lee'),
    ).toHaveLength(1);
  });
});
