import { SupabaseChatMuteRepository } from './supabase-chat-mute.repository';
import type { FrappSupabaseClient } from '../database.types';
import {
  CHAPTER_A,
  CHAPTER_B,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope for `chat_mutes` (#6334). The table carries its own
 * `chapter_id`, and each chapter-A row has a chapter-B twin with the same
 * channel and member ids, so a query that dropped the chapter predicate
 * would read or delete the other chapter's mute.
 */

const CHANNEL = '0a000000-0000-4000-8000-000000000330';
const OTHER_CHANNEL = '0a000000-0000-4000-8000-000000000331';
const ELSEWHERE = '0a000000-0000-4000-8000-000000000334';
const MEMBER = '0a000000-0000-4000-8000-000000000332';
const EVERYWHERE_MEMBER = '0a000000-0000-4000-8000-000000000335';

const mute = (channel: string | null, member = MEMBER) => ({
  channel_id: channel,
  member_id: member,
  reason: 'Spamming',
  muted_by: USER_SHARED,
  created_at: '2026-11-01T00:00:00.000Z',
});
const later = (channel: string | null, member = MEMBER) => ({
  ...mute(channel, member),
  created_at: '2026-11-02T00:00:00.000Z',
});

const seed = () => ({
  chat_mutes: [
    inA({ id: 'a1', ...mute(CHANNEL) }),
    inA({ id: 'a2', ...later(OTHER_CHANNEL) }),
    inA({ id: 'a3', ...mute(null, EVERYWHERE_MEMBER) }),
    inB({ id: 'b1', ...mute(CHANNEL) }),
    inB({ id: 'b2', ...later(OTHER_CHANNEL) }),
    inB({ id: 'b3', ...mute(null, EVERYWHERE_MEMBER) }),
  ],
});

describe('SupabaseChatMuteRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseChatMuteRepository;

  beforeEach(() => {
    harness = createTenantHarness({ tables: seed() });
    repo = new SupabaseChatMuteRepository(harness.client);
  });

  it('findApplying is scoped to the chapter, and finds the channel mute', async () => {
    const found = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findApplying(CHAPTER_A, CHANNEL, MEMBER),
    );
    expect(found?.chapter_id).toBe(CHAPTER_A);
    await expect(
      repo.findApplying(CHAPTER_A, ELSEWHERE, MEMBER),
    ).resolves.toBeNull();
  });

  it('findApplying finds a mute on every channel from any channel', async () => {
    const found = await repo.findApplying(
      CHAPTER_A,
      ELSEWHERE,
      EVERYWHERE_MEMBER,
    );
    expect(found).toMatchObject({ chapter_id: CHAPTER_A, channel_id: null });
  });

  it('listForMember is scoped to the chapter, oldest first', async () => {
    const rows = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.listForMember(CHAPTER_A, MEMBER),
    );
    expect(rows.map((r) => r.channel_id)).toEqual([CHANNEL, OTHER_CHANNEL]);
  });

  it('upsert writes into the given chapter only', async () => {
    const created = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.upsert({
        chapterId: CHAPTER_B,
        channelId: ELSEWHERE,
        memberId: MEMBER,
        reason: null,
        mutedBy: USER_SHARED,
      }),
    );
    expect(created).toMatchObject({
      created: true,
      mute: { chapter_id: CHAPTER_B },
    });
  });

  it('delete removes only this chapter’s mute and says whether one was there', async () => {
    await expect(
      harness.expectTenantScoped(CHAPTER_A, () =>
        repo.delete(CHAPTER_A, CHANNEL, MEMBER),
      ),
    ).resolves.toBe(true);
    const left = harness
      .rows('chat_mutes')
      .filter((r) => r.channel_id === CHANNEL);
    expect(left.map((r) => r.chapter_id)).toEqual([CHAPTER_B]);
    await expect(repo.delete(CHAPTER_A, CHANNEL, MEMBER)).resolves.toBe(false);
  });

  it('delete with no channel removes only the every-channel mute', async () => {
    await expect(repo.delete(CHAPTER_A, null, EVERYWHERE_MEMBER)).resolves.toBe(
      true,
    );
    await expect(repo.delete(CHAPTER_A, null, MEMBER)).resolves.toBe(false);
    expect(
      harness
        .rows('chat_mutes')
        .filter((r) => r.chapter_id === CHAPTER_A && r.member_id === MEMBER),
    ).toHaveLength(2);
  });
});

describe('SupabaseChatMuteRepository — a mute already there', () => {
  /** A client whose insert hits the unique index, then whose update returns the row. */
  function clashingClient(updated: Record<string, unknown>) {
    const calls: { op: string; filters: [string, string, unknown][] }[] = [];
    const chain = (op: string, result: unknown) => {
      const call = { op, filters: [] as [string, string, unknown][] };
      calls.push(call);
      const builder: Record<string, unknown> = {
        eq: (c: string, v: unknown) => (
          call.filters.push(['eq', c, v]),
          builder
        ),
        is: (c: string, v: unknown) => (
          call.filters.push(['is', c, v]),
          builder
        ),
        select: () => builder,
        single: () => Promise.resolve(result),
        maybeSingle: () => Promise.resolve(result),
      };
      return builder;
    };
    const client = {
      from: () => ({
        insert: () =>
          chain('insert', {
            data: null,
            error: { code: '23505', message: 'duplicate key' },
          }),
        update: () => chain('update', { data: updated, error: null }),
      }),
    };
    return { client: client as unknown as FrappSupabaseClient, calls };
  }

  it('updates the every-channel mute in place and says it made nothing', async () => {
    const row = { ...mute(null), id: 'x', chapter_id: CHAPTER_A };
    const { client, calls } = clashingClient(row);
    const result = await new SupabaseChatMuteRepository(client).upsert({
      chapterId: CHAPTER_A,
      channelId: null,
      memberId: MEMBER,
      reason: 'Spamming',
      mutedBy: USER_SHARED,
    });
    expect(result).toEqual({ mute: row, created: false });
    expect(calls[1].filters).toEqual([
      ['eq', 'chapter_id', CHAPTER_A],
      ['eq', 'member_id', MEMBER],
      ['is', 'channel_id', null],
    ]);
  });
});
