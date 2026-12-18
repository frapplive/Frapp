import { SupabaseMemberNudgeRepository } from './supabase-member-nudge.repository';
import {
  USER_A,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * `member_nudges` (#4781) after the feature was taken out: the only writes
 * left clear the AI's words. Neither is scoped to a chapter, by design (a No
 * on the AI sheet covers every chapter, and the sweep closes every card), so
 * these specs check that each reaches exactly the rows it should and keeps
 * the table's check: a closed row holds no words.
 */

const TASK = '0c000000-0000-4000-8000-000000004781';
const NOW = '2026-12-18T15:00:00.000Z';

const card = (overrides: Record<string, unknown> = {}) => ({
  user_id: USER_SHARED,
  kind: 'task_due_soon',
  task_id: TASK,
  subject_key: TASK,
  title: 'A good day to start',
  body: 'A call today keeps Monday calm.',
  start_here: 'Call the first venue.',
  written_by: 'ai',
  status: 'showing',
  dismiss_reason: null,
  seen_at: null,
  created_at: '2026-12-12T15:00:00.000Z',
  expires_at: '2027-01-17T00:00:00.000Z',
  closed_at: null,
  ...overrides,
});

const CLOSED = {
  status: 'dismissed',
  kind: 'mention_unread',
  task_id: null,
  subject_key: 'ch:m',
  written_by: 'plain',
  title: null,
  body: null,
  start_here: null,
  closed_at: '2026-12-01T00:00:00.000Z',
};

const seed = () => ({
  member_nudges: [
    inA({ id: 'card-a', ...card() }),
    inB({ id: 'card-b', ...card() }),
    inA({ id: 'card-a-other', ...card({ user_id: USER_A }) }),
    inB({ id: 'card-b-other', ...card({ user_id: USER_A }) }),
    inA({ id: 'closed-a', ...card(CLOSED) }),
    inB({ id: 'closed-b', ...card(CLOSED) }),
  ],
});

describe('SupabaseMemberNudgeRepository', () => {
  let harness: TenantHarness;
  let repo: SupabaseMemberNudgeRepository;

  beforeEach(() => {
    harness = createTenantHarness({ tables: seed() });
    repo = new SupabaseMemberNudgeRepository(harness.client);
  });

  it('on a No, deletes only that member’s showing AI-written cards, in every chapter', async () => {
    const plain = seed();
    plain.member_nudges.push(
      inA({
        id: 'plain-a',
        ...card({ written_by: 'plain', subject_key: 'x' }),
      }),
      inB({
        id: 'plain-b',
        ...card({ written_by: 'plain', subject_key: 'x' }),
      }),
    );
    harness = createTenantHarness({ tables: plain });
    repo = new SupabaseMemberNudgeRepository(harness.client);

    await repo.deleteWrittenByUser(USER_SHARED);

    expect(
      harness
        .rows('member_nudges')
        .map((row) => row.id)
        .sort(),
    ).toEqual(
      [
        'card-a-other',
        'card-b-other',
        'closed-a',
        'closed-b',
        'plain-a',
        'plain-b',
      ].sort(),
    );
  });

  it('closes every showing card in every chapter and deletes its words', async () => {
    await expect(repo.closeAllShowing(NOW)).resolves.toBe(4);

    const rows = harness.rows('member_nudges');
    expect(rows.filter((row) => row.status === 'showing')).toEqual([]);
    for (const id of ['card-a', 'card-b', 'card-a-other', 'card-b-other']) {
      expect(rows.find((row) => row.id === id)).toEqual(
        expect.objectContaining({
          status: 'expired',
          closed_at: NOW,
          title: null,
          body: null,
          start_here: null,
        }),
      );
    }
    // A card closed before keeps its own record.
    expect(rows.find((row) => row.id === 'closed-a')).toEqual(
      expect.objectContaining({
        status: 'dismissed',
        closed_at: '2026-12-01T00:00:00.000Z',
      }),
    );
  });

  it('closes nothing when nothing shows', async () => {
    await repo.closeAllShowing(NOW);
    await expect(repo.closeAllShowing(NOW)).resolves.toBe(0);
  });
});
