import { SupabaseCouncilChapterInviteRepository } from './supabase-council-chapter-invite.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for a council's invites to chapters that aren't on Frapp
 * (#9071). `findByEmail` is scoped by the caller's verified address and spans
 * councils by design; `claimDue` and `settleSent` are the sweep's.
 */
const invite = (id: string, councilId: string) => ({
  id,
  council_id: councilId,
  directory_id: 'beta',
  email: 'morgan@example.com',
  invited_by: 'jordan',
  created_at: '2026-12-24T18:00:00Z',
  sent_at: null,
  notice_due_at: '2026-12-24T18:05:00Z',
  notice_sent: 0,
  notice_attempts: 0,
});

function setup() {
  const harness = createTenantHarness({
    tables: {
      council_chapter_invites: [
        invite('invite-a', CHAPTER_A),
        invite('invite-b', CHAPTER_B),
      ],
    },
    tenantColumns: { council_chapter_invites: 'council_id' },
    rpc: { accept_council_chapter_invites: { data: [] } },
    rpcChapterArg: 'p_chapter_id',
  });
  return {
    harness,
    repo: new SupabaseCouncilChapterInviteRepository(harness.client),
  };
}

describe("the reader's own invites", () => {
  it('finds only the address asked for, at any council', async () => {
    const harness = createTenantHarness({
      tables: {
        council_chapter_invites: [
          invite('mine', CHAPTER_A),
          invite('mine-too', CHAPTER_B),
          { ...invite('theirs', CHAPTER_A), email: 'casey@example.com' },
          { ...invite('theirs-too', CHAPTER_B), email: 'casey@example.com' },
        ],
      },
      tenantColumns: { council_chapter_invites: 'council_id' },
    });
    const repo = new SupabaseCouncilChapterInviteRepository(harness.client);
    const found = await repo.findByEmail('morgan@example.com');
    expect(found.map((row) => row.id).sort()).toEqual(['mine', 'mine-too']);
  });
});

describe("a council's invites to chapters not on Frapp", () => {
  it('lists its own', async () => {
    const { harness, repo } = setup();
    const found = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findByCouncil(CHAPTER_A),
    );
    expect(found.map((row) => row.id)).toEqual(['invite-a']);
  });

  it("cancels its own and never another council's", async () => {
    const { repo } = setup();
    await expect(repo.delete(CHAPTER_A, 'invite-b')).resolves.toBe(false);
    await expect(repo.delete(CHAPTER_A, 'invite-a')).resolves.toBe(true);
    await expect(repo.findByCouncil(CHAPTER_B)).resolves.toHaveLength(1);
  });

  it('claims for the chapter the founder just made', async () => {
    const { harness, repo } = setup();
    await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.acceptForFounder(CHAPTER_A, 'morgan@example.com'),
    );
  });
});
