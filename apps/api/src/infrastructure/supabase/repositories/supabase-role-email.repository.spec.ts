import { SupabaseRoleEmailRepository } from './supabase-role-email.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/** Tenant scope for `role_emails` (#6598). */

const ROLE = '0c000000-0000-4000-8000-000000000001';
const email = { role_id: ROLE, email: 'president@example.com' };

describe('SupabaseRoleEmailRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseRoleEmailRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      // The table has no id of its own; the harness tells rows apart by one.
      tables: {
        role_emails: [inA({ id: 'a', ...email }), inB({ id: 'b', ...email })],
      },
      rpc: {
        confirm_role_email_code: { data: { ok: false, reason: 'incorrect' } },
      },
    });
    repo = new SupabaseRoleEmailRepository(harness.client);
  });

  it('reads the chapter’s own', async () => {
    const all = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findByChapter(CHAPTER_A),
    );
    expect(all).toHaveLength(1);
    const one = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.find(CHAPTER_B, ROLE),
    );
    expect(one).toMatchObject({ chapter_id: CHAPTER_B });
  });

  it('removes the chapter’s own, and answers with what it was', async () => {
    const removed = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.remove(CHAPTER_A, ROLE),
    );
    expect(removed).toMatchObject({ ...email, chapter_id: CHAPTER_A });
    await expect(repo.remove(CHAPTER_A, ROLE)).resolves.toBeNull();
    expect(harness.rows('role_emails')).toHaveLength(1);
  });

  // The function finds the chapter through the role, which the service has
  // already placed in the caller's chapter.
  it('confirms a code for the role and person given', async () => {
    await expect(
      repo.confirmCode({
        userId: 'user',
        roleId: ROLE,
        codeId: 'code',
        codeHash: 'hash',
        maxAttempts: 5,
        mailbox: 'president@school.test',
      }),
    ).resolves.toEqual({ ok: false, reason: 'incorrect' });
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'confirm_role_email_code',
        args: {
          p_user_id: 'user',
          p_role_id: ROLE,
          p_code_id: 'code',
          p_code_hash: 'hash',
          p_max_attempts: 5,
          p_mailbox: 'president@school.test',
        },
      },
    ]);
  });
});
