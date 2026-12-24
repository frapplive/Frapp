import { SupabaseBillingReminderRepository } from './supabase-billing-reminder.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  createTenantHarness,
  inA,
  inB,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for `billing_reminders` (#8877), the claims behind the officers'
 * reminders. The seeds carry an `id` only so the harness can tell rows apart;
 * the table is keyed by (chapter_id, kind, due_on).
 */

const DUE = { kind: 'free_ending', due_on: '2027-08-18' } as const;
const EARLIER = { kind: 'free_ending', due_on: '2027-04-12' } as const;

const seeded = (row: typeof DUE | typeof EARLIER) =>
  createTenantHarness({
    tables: {
      billing_reminders: [inA({ id: 'a', ...row }), inB({ id: 'b', ...row })],
    },
  });

describe('SupabaseBillingReminderRepository — tenant scope', () => {
  it('claims a reminder once, in its own chapter', async () => {
    const harness = seeded(EARLIER);
    const repo = new SupabaseBillingReminderRepository(harness.client);

    await expect(
      harness.expectTenantScoped(CHAPTER_A, () => repo.claim(CHAPTER_A, DUE)),
    ).resolves.toBe(true);
    // Another replica's sweep finds the claim and doesn't send.
    await expect(repo.claim(CHAPTER_A, DUE)).resolves.toBe(false);
    await expect(repo.claim(CHAPTER_B, DUE)).resolves.toBe(true);
  });

  it("gives back only the chapter's own claim", async () => {
    const harness = seeded(DUE);
    const repo = new SupabaseBillingReminderRepository(harness.client);

    await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.release(CHAPTER_A, DUE),
    );
    await expect(repo.claim(CHAPTER_A, DUE)).resolves.toBe(true);
    await expect(repo.claim(CHAPTER_B, DUE)).resolves.toBe(false);
  });
});
