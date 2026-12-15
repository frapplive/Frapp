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
 * Since 2026-12-10 every account may preview, so the write is an upsert that
 * adds the account's row on its first press.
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
            notice_seen_at: null,
            new_look: null,
            new_look_at: null,
            announcement_seen_at: null,
          },
          {
            user_id: USER_SHARED,
            switched_on: false,
            added_at: ADDED,
            switched_at: null,
            notice_seen_at: null,
            new_look: null,
            new_look_at: null,
            announcement_seen_at: null,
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

  it('setLook changes only that person’s row', async () => {
    await expect(repo.setLook(USER_A, { switched_on: true })).resolves.toEqual(
      expect.objectContaining({ user_id: USER_A, switched_on: true }),
    );
    const rows = harness.rows('new_frapp_preview');
    expect(rows.find((row) => row.user_id === USER_SHARED)).toEqual(
      expect.objectContaining({ switched_on: false, switched_at: null }),
    );
  });

  it('setLook adds the row on a person’s first press, and only theirs', async () => {
    await expect(repo.setLook(USER_B, { switched_on: true })).resolves.toEqual(
      expect.objectContaining({ user_id: USER_B, switched_on: true }),
    );
    const rows = harness.rows('new_frapp_preview');
    expect(rows.filter((row) => row.user_id === USER_B)).toHaveLength(1);
    expect(rows.find((row) => row.user_id === USER_A)).toEqual(
      expect.objectContaining({ switched_on: false, switched_at: null }),
    );
  });

  it('markNoticeSeen sets only that person’s mark and keeps their switch (#6484)', async () => {
    await repo.setLook(USER_A, { switched_on: true });
    await expect(repo.markNoticeSeen(USER_A)).resolves.toEqual(
      expect.objectContaining({
        user_id: USER_A,
        switched_on: true,
        notice_seen_at: expect.any(String),
      }),
    );
    const rows = harness.rows('new_frapp_preview');
    expect(rows.find((row) => row.user_id === USER_SHARED)).toEqual(
      expect.objectContaining({ notice_seen_at: null }),
    );
  });

  it('setLook writes only the columns given, each with its time (#8023)', async () => {
    await expect(repo.setLook(USER_A, { new_look: false })).resolves.toEqual(
      expect.objectContaining({
        user_id: USER_A,
        new_look: false,
        new_look_at: expect.any(String),
        switched_on: false,
        switched_at: null,
      }),
    );
  });

  it('markAnnouncementSeen sets only that person’s mark and keeps their look (#8023)', async () => {
    await repo.setLook(USER_A, { new_look: false });
    await expect(repo.markAnnouncementSeen(USER_A)).resolves.toEqual(
      expect.objectContaining({
        user_id: USER_A,
        new_look: false,
        announcement_seen_at: expect.any(String),
      }),
    );
    const rows = harness.rows('new_frapp_preview');
    expect(rows.find((row) => row.user_id === USER_SHARED)).toEqual(
      expect.objectContaining({ announcement_seen_at: null }),
    );
  });
});
