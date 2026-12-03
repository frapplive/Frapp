import { SupabaseMeetingActionItemMessageRepository } from './supabase-meeting-action-item-message.repository';
import type { FrappSupabaseClient } from '../database.types';
import {
  CHAPTER_A,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
} from '#test/helpers/tenant-scope.harness';

/**
 * `meeting_action_item_messages` (#6689): the claim that keeps an action item
 * to one message. Its key is `(meeting_id, item_key)`; the harness tracks rows
 * by `id`, so the seed gives each twin one. The A/B twins agree on everything
 * but their chapter, so a query that drops the chapter predicate reaches the
 * other chapter's twin. The unique violation a second claim meets is pinned
 * with a fake below, since the harness doesn't enforce the primary key.
 */

const T_MINUTES = '0f000000-0000-4000-8000-000000006689';
const T_KEY_SENT = 'a'.repeat(32);
const T_KEY_CLAIMED = 'b'.repeat(32);
const T_CHANNEL = '0c000000-0000-4000-8000-000000006689';
const T_MESSAGE = '0d000000-0000-4000-8000-000000006689';

const seeded = (key: string, over: Record<string, unknown> = {}) => ({
  meeting_id: T_MINUTES,
  item_key: key,
  channel_id: null,
  message_id: null,
  sent_by: USER_SHARED,
  created_at: '2026-12-03T00:00:00.000Z',
  ...over,
});

const sent = { channel_id: T_CHANNEL, message_id: T_MESSAGE };

describe('SupabaseMeetingActionItemMessageRepository — tenant scope', () => {
  const build = () => {
    const harness = createTenantHarness({
      tables: {
        meeting_action_item_messages: [
          inA({ id: 'sent-a', ...seeded(T_KEY_SENT, sent) }),
          inB({ id: 'sent-b', ...seeded(T_KEY_SENT, sent) }),
          inA({ id: 'claimed-a', ...seeded(T_KEY_CLAIMED) }),
          inB({ id: 'claimed-b', ...seeded(T_KEY_CLAIMED) }),
        ],
      },
    });
    return {
      harness,
      repo: new SupabaseMeetingActionItemMessageRepository(harness.client),
      row: (id: string) =>
        harness.rows('meeting_action_item_messages').find((r) => r.id === id),
    };
  };

  it('lists only the chapter’s messages for the minutes', async () => {
    const { harness, repo } = build();
    const rows = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.listForMeeting(CHAPTER_A, T_MINUTES),
    );
    expect(rows.map((r) => (r as { id?: string }).id).sort()).toEqual([
      'claimed-a',
      'sent-a',
    ]);
  });

  it('records the message on only the chapter’s claim', async () => {
    const { harness, repo, row } = build();
    await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.setMessage(CHAPTER_A, T_MINUTES, T_KEY_CLAIMED, sent),
    );
    expect(row('claimed-a')?.message_id).toBe(T_MESSAGE);
    expect(row('claimed-b')?.message_id).toBeNull();
  });

  it('gives back only the chapter’s unsent claim, never one with its message', async () => {
    const { harness, repo, row } = build();
    await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.release(CHAPTER_A, T_MINUTES, T_KEY_CLAIMED),
    );
    expect(row('claimed-a')).toBeUndefined();
    expect(row('claimed-b')).toBeDefined();
    await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.release(CHAPTER_A, T_MINUTES, T_KEY_SENT),
    );
    expect(row('sent-a')).toBeDefined();
  });
});

describe('SupabaseMeetingActionItemMessageRepository — the claim', () => {
  const claimWith = (error: { code: string; message: string } | null) => {
    const client = {
      from: () => ({ insert: async () => ({ error }) }),
    } as unknown as FrappSupabaseClient;
    return new SupabaseMeetingActionItemMessageRepository(client).claim({
      meeting_id: T_MINUTES,
      item_key: T_KEY_SENT,
      chapter_id: CHAPTER_A,
      sent_by: USER_SHARED,
    });
  };

  it('claims a free item, and answers a taken one (unique violation) with false', async () => {
    await expect(claimWith(null)).resolves.toBe(true);
    await expect(
      claimWith({ code: '23505', message: 'duplicate' }),
    ).resolves.toBe(false);
  });

  it('throws any other insert error', async () => {
    await expect(
      claimWith({ code: '42501', message: 'denied' }),
    ).rejects.toThrow();
  });
});
