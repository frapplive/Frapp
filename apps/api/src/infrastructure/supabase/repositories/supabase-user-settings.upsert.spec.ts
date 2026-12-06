import { SupabaseUserSettingsRepository } from './supabase-user-settings.repository';
import type { FrappSupabaseClient } from '../database.types';

/**
 * What `upsert` sends to `user_settings` (#3845, #3924). A column goes out
 * only when the caller names it: PostgREST's upsert updates only the columns
 * in the payload, so leaving them out is what keeps a status another device
 * set while this save was in flight.
 *
 * Not a tenant-scope spec, so not named `*.repository.spec.ts`: `user_settings`
 * is per user and has no chapter (`tenant-scope-coverage.spec.ts`'s backlog).
 */
function harness() {
  const upsert = jest.fn().mockReturnValue({
    select: () => ({
      single: () => Promise.resolve({ data: { id: 'us-1' }, error: null }),
    }),
  });
  const client = {
    from: jest.fn().mockReturnValue({ upsert }),
  } as unknown as FrappSupabaseClient;
  return {
    repo: new SupabaseUserSettingsRepository(client),
    written: () => upsert.mock.calls[0][0] as Record<string, unknown>,
  };
}

describe('SupabaseUserSettingsRepository.upsert', () => {
  it('writes a null it is given, as a clear', async () => {
    const { repo, written } = harness();

    await repo.upsert({ user_id: 'u-1', quiet_hours_start: null });

    expect(written()).toMatchObject({ quiet_hours_start: null });
  });

  it('writes the status columns it is given', async () => {
    const { repo, written } = harness();

    await repo.upsert({
      user_id: 'u-1',
      status: 'dnd',
      status_expires_at: '2027-11-09T10:00:00.000Z',
      custom_status: 'At practice',
      custom_status_expires_at: null,
    });

    expect(written()).toMatchObject({
      user_id: 'u-1',
      status: 'dnd',
      status_expires_at: '2027-11-09T10:00:00.000Z',
      custom_status: 'At practice',
      custom_status_expires_at: null,
    });
  });

  // #5519: the switch is an allow-listed column like the rest; left off the
  // list, a PATCH answered 200 and the switch never saved.
  it('writes the read-receipts switch it is given, false included', async () => {
    const { repo, written } = harness();

    await repo.upsert({ user_id: 'u-1', read_receipts: false });

    expect(written()).toMatchObject({ user_id: 'u-1', read_receipts: false });
  });

  it('writes the Play GIFs automatically switch it is given, false included', async () => {
    const { repo, written } = harness();

    await repo.upsert({ user_id: 'u-1', autoplay_gifs: false });

    expect(written()).toMatchObject({ user_id: 'u-1', autoplay_gifs: false });
  });

  it('writes the corners-and-spacing set it is given (#6720)', async () => {
    const { repo, written } = harness();

    await repo.upsert({ user_id: 'u-1', shape: 'balanced' });

    expect(written()).toMatchObject({ user_id: 'u-1', shape: 'balanced' });
  });

  it('writes a desktop app flag it is given', async () => {
    const { repo, written } = harness();

    await repo.upsert({ user_id: 'u-1', desktop_app_mac: true });

    expect(written()).toMatchObject({ user_id: 'u-1', desktop_app_mac: true });
  });

  it('leaves out every column it is not given', async () => {
    const { repo, written } = harness();

    await repo.upsert({ user_id: 'u-1', theme: 'dark' });

    const row = written();
    expect(row).toMatchObject({ user_id: 'u-1', theme: 'dark' });
    for (const key of [
      'quiet_hours_start',
      'quiet_hours_end',
      'quiet_hours_tz',
      'status',
      'status_expires_at',
      'custom_status',
      'custom_status_expires_at',
      'read_receipts',
      'autoplay_gifs',
      'shape',
      'desktop_app_windows',
      'desktop_app_mac',
    ]) {
      expect(row).not.toHaveProperty(key);
    }
  });
});
