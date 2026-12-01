import { SupabaseNewFrappPreviewRepository } from './supabase-new-frapp-preview.repository';
import {
  USER_A,
  USER_B,
  USER_SHARED,
  createTenantHarness,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * `new_frapp_preview` (#6443) is per person, not per chapter: the switch shows
 * one account the new app in every chapter it is in, so the table is
 * untenanted here and every read and write is pinned to the person instead.
 * The write is an update, never an upsert, so it can't put an account on the
 * allowlist.
 */

const ADDED = '2026-12-01T10:00:00.000Z';

describe('SupabaseNewFrappPreviewRepository — keyed by the person', () => {
  let harness: TenantHarness;
  let repo: SupabaseNewFrappPreviewRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      tables: {
        new_frapp_preview: [
          {
            user_id: USER_A,
            switched_on: false,
            added_at: ADDED,
            switched_at: null,
          },
          {
            user_id: USER_SHARED,
            switched_on: false,
            added_at: ADDED,
            switched_at: null,
          },
        ],
      },
      untenantedTables: ['new_frapp_preview'],
    });
    repo = new SupabaseNewFrappPreviewRepository(harness.client);
  });

  it('findByUser reads only that person’s row', async () => {
    await expect(repo.findByUser(USER_A)).resolves.toEqual(
      expect.objectContaining({ user_id: USER_A, switched_on: false }),
    );
    await expect(repo.findByUser(USER_B)).resolves.toBeNull();
  });

  it('setSwitchedOn changes only that person’s row', async () => {
    await expect(repo.setSwitchedOn(USER_A, true)).resolves.toEqual(
      expect.objectContaining({ user_id: USER_A, switched_on: true }),
    );
    const rows = harness.rows('new_frapp_preview');
    expect(rows.find((row) => row.user_id === USER_SHARED)).toEqual(
      expect.objectContaining({ switched_on: false, switched_at: null }),
    );
  });

  it('setSwitchedOn adds no row for someone not on the allowlist', async () => {
    await expect(repo.setSwitchedOn(USER_B, true)).resolves.toBeNull();
    expect(
      harness.rows('new_frapp_preview').some((row) => row.user_id === USER_B),
    ).toBe(false);
  });
});
