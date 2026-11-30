import { SupabaseChatChannelMuteRepository } from './supabase-chat-channel-mute.repository';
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
 * Tenant scope for `chat_channel_mutes` (#6334). The table carries its own
 * `chapter_id`, and each chapter-A row has a chapter-B twin with the same
 * channel and member ids, so a query that dropped the chapter predicate
 * would read or delete the other chapter's mute.
 */

const CHANNEL = '0a000000-0000-4000-8000-000000000330';
const OTHER_CHANNEL = '0a000000-0000-4000-8000-000000000331';
const MEMBER = '0a000000-0000-4000-8000-000000000332';

const mute = (channel: string) => ({
  channel_id: channel,
  member_id: MEMBER,
  reason: 'Spamming',
  muted_by: USER_SHARED,
  created_at: '2026-11-01T00:00:00.000Z',
});

const later = (channel: string) => ({
  ...mute(channel),
  created_at: '2026-11-02T00:00:00.000Z',
});

const seed = () => ({
  chat_channel_mutes: [
    // `id` is the harness's row handle only: the table's key is
    // `(channel_id, member_id)`.
    inA({ id: 'a1', ...mute(CHANNEL) }),
    inA({ id: 'a2', ...later(OTHER_CHANNEL) }),
    inB({ id: 'b1', ...mute(CHANNEL) }),
    inB({ id: 'b2', ...later(OTHER_CHANNEL) }),
  ],
});

describe('SupabaseChatChannelMuteRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseChatChannelMuteRepository;

  beforeEach(() => {
    harness = createTenantHarness({ tables: seed() });
    repo = new SupabaseChatChannelMuteRepository(harness.client);
  });

  it('find is scoped to the chapter', async () => {
    const found = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.find(CHAPTER_A, CHANNEL, MEMBER),
    );
    expect(found?.chapter_id).toBe(CHAPTER_A);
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
        channelId: '0b000000-0000-4000-8000-000000000333',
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

  it('upsert on a mute already there updates it and says it made nothing', async () => {
    const result = await repo.upsert({
      chapterId: CHAPTER_A,
      channelId: CHANNEL,
      memberId: MEMBER,
      reason: 'Still spamming',
      mutedBy: USER_SHARED,
    });
    expect(result.created).toBe(false);
    expect(result.mute.reason).toBe('Still spamming');
    expect(result.mute.created_at).toBe('2026-11-01T00:00:00.000Z');
  });

  it('delete removes only this chapter’s mute and says whether one was there', async () => {
    await expect(
      harness.expectTenantScoped(CHAPTER_A, () =>
        repo.delete(CHAPTER_A, CHANNEL, MEMBER),
      ),
    ).resolves.toBe(true);
    const left = harness
      .rows('chat_channel_mutes')
      .filter((r) => r.channel_id === CHANNEL);
    expect(left.map((r) => r.chapter_id)).toEqual([CHAPTER_B]);
    await expect(repo.delete(CHAPTER_A, CHANNEL, MEMBER)).resolves.toBe(false);
  });
});
