import { SupabaseChatCatchUpRepository } from './supabase-chat-catch-up.repository';
import {
  CHAPTER_A,
  CHAPTER_B,
  USER_A,
  USER_SHARED,
  createTenantHarness,
  inA,
  inB,
  type TenantHarness,
} from '#test/helpers/tenant-scope.harness';

/**
 * Tenant scope and channel scope for Catch me up's reads (#3946).
 *
 * `chat_messages` has no `chapter_id`: every read here is scoped through the
 * inner join on the message's channel, and the same join refuses a direct
 * message, a group DM and the audit-log channel. The harness does not resolve
 * joins (the embed is whatever the seed row carries), so what this pins is
 * that each read carries all three channel filters and returns nothing when
 * the seed's embed fails them. The join itself is `!inner` by the shared
 * projection, which `chat-message-channel-embed.spec.ts` reads.
 */

const CHANNEL_A = '0a000000-0000-4000-8000-000000003946';
const CHANNEL_B = '0b000000-0000-4000-8000-000000003946';
const DM_A = '0a000000-0000-4000-8000-000000003947';
const AUDIT_A = '0a000000-0000-4000-8000-000000003948';
const ROOT_A = '0a000000-0000-4000-8000-0000000039a1';

const message = (
  id: string,
  channelId: string,
  chapterId: string,
  overrides: Record<string, unknown> = {},
) => ({
  id,
  channel_id: channelId,
  sender_id: USER_SHARED,
  content: 'Formal is at the boathouse.',
  kind: 'text',
  is_deleted: false,
  thread_root_id: null,
  mentions: [],
  created_at: '2026-11-10T18:00:00.000Z',
  chat_channels: { chapter_id: chapterId, type: 'PUBLIC', is_audit_log: false },
  ...overrides,
});

const seed = () => ({
  chat_channels: [
    inA({ id: CHANNEL_A, name: 'general', type: 'PUBLIC' }),
    inB({ id: CHANNEL_B, name: 'general', type: 'PUBLIC' }),
  ],
  chat_messages: [
    message('a-1', CHANNEL_A, CHAPTER_A),
    message('b-1', CHANNEL_B, CHAPTER_B),
    message('a-2', CHANNEL_A, CHAPTER_A, {
      created_at: '2026-11-10T19:00:00.000Z',
      sender_id: USER_A,
      mentions: [USER_SHARED],
      kind: 'announcement',
    }),
    message('a-old', CHANNEL_A, CHAPTER_A, {
      created_at: '2026-11-01T19:00:00.000Z',
    }),
    message('a-deleted', CHANNEL_A, CHAPTER_A, {
      created_at: '2026-11-10T19:30:00.000Z',
      is_deleted: true,
    }),
    message('a-card', CHANNEL_A, CHAPTER_A, {
      created_at: '2026-11-10T19:40:00.000Z',
      kind: 'event',
    }),
    message('a-empty', CHANNEL_A, CHAPTER_A, {
      created_at: '2026-11-10T19:45:00.000Z',
      content: '',
    }),
    message(ROOT_A, CHANNEL_A, CHAPTER_A, {
      created_at: '2026-11-10T20:00:00.000Z',
    }),
    message('a-reply', CHANNEL_A, CHAPTER_A, {
      created_at: '2026-11-10T21:00:00.000Z',
      thread_root_id: ROOT_A,
    }),
    message('a-card-reply', CHANNEL_A, CHAPTER_A, {
      created_at: '2026-11-10T22:00:00.000Z',
      thread_root_id: 'a-card',
    }),
    // A recruitment candidate's card and the talk under it, weeks earlier.
    message('a-rush', CHANNEL_A, CHAPTER_A, {
      created_at: '2026-10-01T10:00:00.000Z',
      kind: 'rush',
    }),
    message('a-rush-reply', CHANNEL_A, CHAPTER_A, {
      created_at: '2026-10-01T11:00:00.000Z',
      thread_root_id: 'a-rush',
    }),
    message('dm-1', DM_A, CHAPTER_A, {
      created_at: '2026-11-10T19:00:00.000Z',
      chat_channels: { chapter_id: CHAPTER_A, type: 'DM', is_audit_log: false },
    }),
    message('audit-1', AUDIT_A, CHAPTER_A, {
      created_at: '2026-11-10T19:00:00.000Z',
      chat_channels: {
        chapter_id: CHAPTER_A,
        type: 'PUBLIC',
        is_audit_log: true,
      },
    }),
  ],
});

const SINCE = '2026-11-10T00:00:00.000Z';

describe('SupabaseChatCatchUpRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseChatCatchUpRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      tables: seed(),
      untenantedTables: ['chat_messages'],
      parentTenant: {
        chat_messages: { column: 'channel_id', table: 'chat_channels' },
      },
    });
    repo = new SupabaseChatCatchUpRepository(harness.client);
  });

  const filtersOf = (index: number) =>
    harness.ops[index].filters.map((f) => [f.column, f.value]);

  it('readChannelWindow returns the written, live messages since then, oldest first, replies included', async () => {
    const stretch = await repo.readChannelWindow({
      chapterId: CHAPTER_A,
      channelId: CHANNEL_A,
      from: SINCE,
      limit: 50,
      keep: 'newest',
    });

    expect(stretch.messages.map((m) => m.id)).toEqual([
      'a-1',
      'a-2',
      ROOT_A,
      'a-reply',
      'a-card-reply',
    ]);
    expect(stretch.total).toBe(5);
    expect(stretch.messages[1]).toEqual({
      id: 'a-2',
      sender_id: USER_A,
      content: 'Formal is at the boathouse.',
      created_at: '2026-11-10T19:00:00.000Z',
      thread_root_id: null,
      mentions: [USER_SHARED],
      // Selected since #4915, so a line can say it was an announcement.
      kind: 'announcement',
    });
    expect(filtersOf(0)).toContainEqual([
      'chat_channels.chapter_id',
      CHAPTER_A,
    ]);
    expect(filtersOf(0)).toContainEqual(['chat_channels.is_audit_log', false]);
    expect(filtersOf(0)).toContainEqual([
      'chat_channels.type',
      ['PUBLIC', 'PRIVATE', 'ROLE_GATED'],
    ]);
  });

  it('readChannelWindow keeps the newest under the limit and still counts the stretch', async () => {
    const stretch = await repo.readChannelWindow({
      chapterId: CHAPTER_A,
      channelId: CHANNEL_A,
      from: SINCE,
      limit: 2,
      keep: 'newest',
    });
    expect(stretch.messages.map((m) => m.id)).toEqual([
      'a-reply',
      'a-card-reply',
    ]);
    expect(stretch.total).toBe(5);
  });

  it("readChannelWindow returns nothing for another chapter's channel", async () => {
    const stretch = await repo.readChannelWindow({
      chapterId: CHAPTER_A,
      channelId: CHANNEL_B,
      from: SINCE,
      limit: 50,
      keep: 'newest',
    });
    expect(stretch).toEqual({ messages: [], total: 0 });
  });

  it('never reads a direct message or the audit log, whatever channel is passed', async () => {
    for (const channelId of [DM_A, AUDIT_A]) {
      await expect(
        repo.readChannelWindow({
          chapterId: CHAPTER_A,
          channelId,
          from: SINCE,
          limit: 50,
          keep: 'newest',
        }),
      ).resolves.toEqual({ messages: [], total: 0 });
    }
  });

  it('readThread returns the first message and its replies, in this chapter only', async () => {
    const thread = await repo.readThread({
      chapterId: CHAPTER_A,
      channelId: CHANNEL_A,
      rootId: ROOT_A,
      limit: 50,
    });
    expect(thread?.messages.map((m) => m.id)).toEqual([ROOT_A, 'a-reply']);
    expect(thread?.total).toBe(2);
    for (const index of [0, 1]) {
      expect(filtersOf(index)).toContainEqual([
        'chat_channels.chapter_id',
        CHAPTER_A,
      ]);
    }

    await expect(
      repo.readThread({
        chapterId: CHAPTER_B,
        channelId: CHANNEL_A,
        rootId: ROOT_A,
        limit: 50,
      }),
    ).resolves.toBeNull();
    // A thread hanging off a card: its replies are read, the card is not.
    const underCard = await repo.readThread({
      chapterId: CHAPTER_A,
      channelId: CHANNEL_A,
      rootId: 'a-card',
      limit: 50,
    });
    expect(underCard?.messages.map((m) => m.id)).toEqual(['a-card-reply']);
    expect(underCard?.total).toBe(1);
    // A reply is not a thread.
    await expect(
      repo.readThread({
        chapterId: CHAPTER_A,
        channelId: CHANNEL_A,
        rootId: 'a-reply',
        limit: 50,
      }),
    ).resolves.toBeNull();
  });

  it("never reads the thread under a recruitment candidate's card", async () => {
    await expect(
      repo.readThread({
        chapterId: CHAPTER_A,
        channelId: CHANNEL_A,
        rootId: 'a-rush',
        limit: 50,
      }),
    ).resolves.toBeNull();
    const stretch = await repo.readChannelWindow({
      chapterId: CHAPTER_A,
      channelId: CHANNEL_A,
      from: '2026-09-30T00:00:00.000Z',
      limit: 50,
      keep: 'newest',
    });
    const ids = stretch.messages.map((m) => m.id);
    expect(ids).toContain('a-old');
    expect(ids).not.toContain('a-rush-reply');
    expect(stretch.total).toBe(ids.length);
  });

  it('readChannelWindow reads a stretch from either end, between two times', async () => {
    const window = {
      chapterId: CHAPTER_A,
      channelId: CHANNEL_A,
      from: SINCE,
      before: '2026-11-10T20:30:00.000Z',
    };
    // Written and live in that stretch: a-1 (18:00), a-2 (19:00), the root
    // (20:00). The reply at 21:00 is past `before`.
    const oldest = await repo.readChannelWindow({
      ...window,
      limit: 2,
      keep: 'oldest',
    });
    expect(oldest.messages.map((m) => m.id)).toEqual(['a-1', 'a-2']);
    expect(oldest.total).toBe(3);
    const newest = await repo.readChannelWindow({
      ...window,
      limit: 2,
      keep: 'newest',
    });
    expect(newest.messages.map((m) => m.id)).toEqual(['a-2', ROOT_A]);
    await expect(
      repo.readChannelWindow({
        ...window,
        chapterId: CHAPTER_B,
        limit: 5,
        keep: 'oldest',
      }),
    ).resolves.toEqual({ messages: [], total: 0 });
  });

  it('locateMessage finds a written message of a chapter channel, in this chapter only', async () => {
    await expect(
      repo.locateMessage({ chapterId: CHAPTER_A, messageId: 'a-reply' }),
    ).resolves.toEqual({
      channel_id: CHANNEL_A,
      created_at: '2026-11-10T21:00:00.000Z',
      thread_root_id: ROOT_A,
    });
    expect(filtersOf(0)).toEqual(
      expect.arrayContaining([
        ['id', ['a-reply']],
        ['chat_channels.chapter_id', CHAPTER_A],
        ['chat_channels.type', ['PUBLIC', 'PRIVATE', 'ROLE_GATED']],
        ['chat_channels.is_audit_log', false],
        ['is_deleted', false],
      ]),
    );
    for (const [chapterId, messageId] of [
      // Another chapter's message, and this chapter's from the other side.
      [CHAPTER_A, 'b-1'],
      [CHAPTER_B, 'a-1'],
      // A direct message, the audit log, a deleted row, a card.
      [CHAPTER_A, 'dm-1'],
      [CHAPTER_A, 'audit-1'],
      [CHAPTER_A, 'a-deleted'],
      [CHAPTER_A, 'a-card'],
      // Talk under a recruitment candidate's card.
      [CHAPTER_A, 'a-rush-reply'],
      [CHAPTER_A, 'nowhere'],
    ]) {
      await expect(
        repo.locateMessage({ chapterId, messageId }),
      ).resolves.toBeNull();
    }
  });

  it('locateMessages finds each written message of a chapter channel, in this chapter only, in one read', async () => {
    const found = await repo.locateMessages({
      chapterId: CHAPTER_A,
      messageIds: [
        'a-reply',
        'a-1',
        'a-1',
        // Each of these finds nothing, as for locateMessage.
        'b-1',
        'dm-1',
        'audit-1',
        'a-deleted',
        'a-card',
        'a-rush-reply',
        'a-empty',
        'nowhere',
      ],
    });
    expect([...found.keys()].sort()).toEqual(['a-1', 'a-reply']);
    expect(found.get('a-reply')).toEqual({
      channel_id: CHANNEL_A,
      created_at: '2026-11-10T21:00:00.000Z',
      thread_root_id: ROOT_A,
    });
    expect(filtersOf(0)).toEqual(
      expect.arrayContaining([
        ['chat_channels.chapter_id', CHAPTER_A],
        ['chat_channels.type', ['PUBLIC', 'PRIVATE', 'ROLE_GATED']],
        ['chat_channels.is_audit_log', false],
        ['is_deleted', false],
      ]),
    );
    // From the other chapter, this chapter's messages find nothing.
    await expect(
      repo.locateMessages({ chapterId: CHAPTER_B, messageIds: ['a-1'] }),
    ).resolves.toEqual(new Map());
    await expect(
      repo.locateMessages({ chapterId: CHAPTER_A, messageIds: [] }),
    ).resolves.toEqual(new Map());
  });

  describe('readConversationFrom', () => {
    it('scopes every channel query by chapter, chapter channel type and not the audit log, filters replies by is_deleted = false, and drops rush roots without a separate query', async () => {
      const stretch = await repo.readConversationFrom({
        chapterId: CHAPTER_A,
        channelId: CHANNEL_A,
        anchorId: 'a-1',
        anchorAt: '2026-11-10T18:00:00.000Z',
        limit: 50,
      });

      expect(stretch.messages.length).toBeGreaterThan(0);
      // locateMessages, roots read, first root replies, later roots replies —
      // no separate findRushRootIds round trip.
      expect(harness.ops).toHaveLength(4);
      for (const op of harness.ops) {
        const filters = op.filters.map((f) => [f.column, f.value]);
        expect(filters).toContainEqual(['chat_channels.chapter_id', CHAPTER_A]);
        expect(filters).toContainEqual([
          'chat_channels.type',
          ['PUBLIC', 'PRIVATE', 'ROLE_GATED'],
        ]);
        expect(filters).toContainEqual(['chat_channels.is_audit_log', false]);
      }
      // Both reply queries filter is_deleted = false.
      for (const replyOp of [harness.ops[2], harness.ops[3]]) {
        const replyFilters = replyOp.filters.map((f) => [f.column, f.value]);
        expect(replyFilters).toContainEqual(['is_deleted', false]);
      }

      // Other chapter, DM and audit log return nothing.
      await expect(
        repo.readConversationFrom({
          chapterId: CHAPTER_B,
          channelId: CHANNEL_A,
          anchorId: 'a-1',
          anchorAt: '2026-11-10T18:00:00.000Z',
          limit: 50,
        }),
      ).resolves.toEqual({ messages: [], total: 0 });
      for (const channelId of [DM_A, AUDIT_A]) {
        await expect(
          repo.readConversationFrom({
            chapterId: CHAPTER_A,
            channelId,
            anchorId: null,
            anchorAt: SINCE,
            limit: 50,
          }),
        ).resolves.toEqual({ messages: [], total: 0 });
      }
    });

    it('scopes the root-position and anchor-thread queries by channel and chapter for a reply anchor', async () => {
      const stretch = await repo.readConversationFrom({
        chapterId: CHAPTER_A,
        channelId: CHANNEL_A,
        anchorId: 'a-reply',
        anchorAt: '2026-11-10T21:00:00.000Z',
        limit: 50,
      });

      expect(stretch.messages.map((m) => m.id)).toEqual(['a-reply']);
      // locateMessages, root position lookup, timeline roots, anchor thread replies.
      // (locateMessages also runs findRushRootIds on the reply's thread_root_id.)
      const rootPosOp = harness.ops.find((op) =>
        op.filters.some((f) => f.column === 'id' && f.value === ROOT_A),
      );
      expect(rootPosOp).toBeDefined();
      const rootPosFilters = rootPosOp!.filters.map((f) => [f.column, f.value]);
      expect(rootPosFilters).toContainEqual(['channel_id', CHANNEL_A]);
      expect(rootPosFilters).toContainEqual([
        'chat_channels.chapter_id',
        CHAPTER_A,
      ]);
      expect(rootPosFilters).toContainEqual([
        'chat_channels.type',
        ['PUBLIC', 'PRIVATE', 'ROLE_GATED'],
      ]);
      expect(rootPosFilters).toContainEqual([
        'chat_channels.is_audit_log',
        false,
      ]);
      const anchorThreadOp = harness.ops.find((op) =>
        op.filters.some(
          (f) => f.column === 'thread_root_id' && f.value === ROOT_A,
        ),
      );
      expect(anchorThreadOp).toBeDefined();
      const anchorThreadFilters = anchorThreadOp!.filters.map((f) => [
        f.column,
        f.value,
      ]);
      expect(anchorThreadFilters).toContainEqual(['channel_id', CHANNEL_A]);
      expect(anchorThreadFilters).toContainEqual([
        'chat_channels.chapter_id',
        CHAPTER_A,
      ]);
      expect(anchorThreadFilters).toContainEqual(['is_deleted', false]);
    });

    it('keeps a reply anchor deep in a long thread when limit is smaller than the thread', async () => {
      const replies = Array.from({ length: 8 }, (_, index) =>
        message(`r-${index + 1}`, CHANNEL_A, CHAPTER_A, {
          created_at: `2026-11-10T21:0${index}:00.000Z`,
          thread_root_id: ROOT_A,
        }),
      );
      const extraHarness = createTenantHarness({
        tables: {
          chat_channels: seed().chat_channels,
          chat_messages: [
            message(ROOT_A, CHANNEL_A, CHAPTER_A, {
              created_at: '2026-11-10T20:00:00.000Z',
            }),
            ...replies,
            message('later-root', CHANNEL_A, CHAPTER_A, {
              created_at: '2026-11-10T20:30:00.000Z',
            }),
          ],
        },
        untenantedTables: ['chat_messages'],
        parentTenant: {
          chat_messages: { column: 'channel_id', table: 'chat_channels' },
        },
      });
      const extraRepo = new SupabaseChatCatchUpRepository(extraHarness.client);

      const stretch = await extraRepo.readConversationFrom({
        chapterId: CHAPTER_A,
        channelId: CHANNEL_A,
        anchorId: 'r-6',
        anchorAt: '2026-11-10T21:05:00.000Z',
        limit: 3,
      });

      expect(stretch.messages.map((m) => m.id)).toEqual(['r-6', 'r-7', 'r-8']);
    });

    it('keeps a late reply on the anchor root when later roots have more replies than limit', async () => {
      const otherReplies = Array.from({ length: 6 }, (_, index) =>
        message(`other-${index + 1}`, CHANNEL_A, CHAPTER_A, {
          created_at: `2026-11-10T12:0${index}:00.000Z`,
          thread_root_id: 'later-root',
        }),
      );
      const extraHarness = createTenantHarness({
        tables: {
          chat_channels: seed().chat_channels,
          chat_messages: [
            message(ROOT_A, CHANNEL_A, CHAPTER_A, {
              created_at: '2026-11-10T10:00:00.000Z',
            }),
            message('late-reply', CHANNEL_A, CHAPTER_A, {
              created_at: '2026-11-10T23:00:00.000Z',
              thread_root_id: ROOT_A,
            }),
            message('later-root', CHANNEL_A, CHAPTER_A, {
              created_at: '2026-11-10T11:00:00.000Z',
            }),
            ...otherReplies,
          ],
        },
        untenantedTables: ['chat_messages'],
        parentTenant: {
          chat_messages: { column: 'channel_id', table: 'chat_channels' },
        },
      });
      const extraRepo = new SupabaseChatCatchUpRepository(extraHarness.client);

      const stretch = await extraRepo.readConversationFrom({
        chapterId: CHAPTER_A,
        channelId: CHANNEL_A,
        anchorId: ROOT_A,
        anchorAt: '2026-11-10T10:00:00.000Z',
        limit: 5,
      });

      expect(stretch.messages.map((m) => m.id)).toEqual([
        ROOT_A,
        'late-reply',
        'later-root',
        'other-1',
        'other-2',
      ]);
    });

    it('orders each root followed by its replies, then the next root; includes replies under deleted or card roots without returning the root; excludes rush root replies', async () => {
      const extraHarness = createTenantHarness({
        tables: {
          ...seed(),
          chat_messages: [
            ...seed().chat_messages,
            // A reply under the deleted root, posted hours later.
            message('a-deleted-reply', CHANNEL_A, CHAPTER_A, {
              created_at: '2026-11-10T23:00:00.000Z',
              thread_root_id: 'a-deleted',
            }),
            // A second reply under ROOT_A, posted even later than a-card-reply.
            message('a-reply-2', CHANNEL_A, CHAPTER_A, {
              created_at: '2026-11-10T23:30:00.000Z',
              thread_root_id: ROOT_A,
            }),
            // A later timeline root after ROOT_A.
            message('a-3', CHANNEL_A, CHAPTER_A, {
              created_at: '2026-11-10T20:30:00.000Z',
            }),
          ],
        },
        untenantedTables: ['chat_messages'],
        parentTenant: {
          chat_messages: { column: 'channel_id', table: 'chat_channels' },
        },
      });
      const extraRepo = new SupabaseChatCatchUpRepository(extraHarness.client);

      const stretch = await extraRepo.readConversationFrom({
        chapterId: CHAPTER_A,
        channelId: CHANNEL_A,
        anchorId: null,
        anchorAt: '2026-09-30T00:00:00.000Z',
        limit: 50,
      });

      // Conversation order:
      // - a-rush (10-01) dropped along with a-rush-reply
      // - a-old (11-01)
      // - a-1 (18:00), a-2 (19:00)
      // - a-deleted (19:30): root not returned, reply a-deleted-reply IS returned
      // - a-card (19:40): root not returned, reply a-card-reply IS returned
      // - a-empty (19:45): not returned
      // - ROOT_A (20:00), then its replies a-reply (21:00), a-reply-2 (23:30)
      // - a-3 (20:30) comes AFTER ROOT_A's replies despite earlier send time
      expect(stretch.messages.map((m) => m.id)).toEqual([
        'a-old',
        'a-1',
        'a-2',
        'a-deleted-reply',
        'a-card-reply',
        ROOT_A,
        'a-reply',
        'a-reply-2',
        'a-3',
      ]);
      expect(stretch.total).toBe(9);
    });

    it('starts at the root when the anchor is a reply and drops everything ordered before the anchor', async () => {
      const extraHarness = createTenantHarness({
        tables: {
          ...seed(),
          chat_messages: [
            ...seed().chat_messages,
            message('a-reply-2', CHANNEL_A, CHAPTER_A, {
              created_at: '2026-11-10T21:30:00.000Z',
              thread_root_id: ROOT_A,
            }),
            message('a-reply-3', CHANNEL_A, CHAPTER_A, {
              created_at: '2026-11-10T22:30:00.000Z',
              thread_root_id: ROOT_A,
            }),
            // A timeline message sent BEFORE a-reply-2 (21:30) but AFTER ROOT_A (20:00).
            message('a-after-root', CHANNEL_A, CHAPTER_A, {
              created_at: '2026-11-10T20:30:00.000Z',
            }),
          ],
        },
        untenantedTables: ['chat_messages'],
        parentTenant: {
          chat_messages: { column: 'channel_id', table: 'chat_channels' },
        },
      });
      const extraRepo = new SupabaseChatCatchUpRepository(extraHarness.client);

      const stretch = await extraRepo.readConversationFrom({
        chapterId: CHAPTER_A,
        channelId: CHANNEL_A,
        anchorId: 'a-reply-2',
        anchorAt: '2026-11-10T21:30:00.000Z',
        limit: 50,
      });

      // ROOT_A and a-reply (21:00) are before a-reply-2 so they are dropped.
      // a-after-root (20:30) is included after ROOT_A's thread because we started
      // at ROOT_A (20:00), not at a-reply-2's own time (21:30).
      expect(stretch.messages.map((m) => m.id)).toEqual([
        'a-reply-2',
        'a-reply-3',
        'a-after-root',
      ]);
      expect(stretch.total).toBe(3);
    });

    it('falls back to anchorAt when the anchor is missing or deleted', async () => {
      const stretch = await repo.readConversationFrom({
        chapterId: CHAPTER_A,
        channelId: CHANNEL_A,
        anchorId: 'a-deleted',
        anchorAt: '2026-11-10T19:30:00.000Z',
        limit: 50,
      });

      expect(stretch.messages.map((m) => m.id)).toEqual([
        'a-card-reply',
        ROOT_A,
        'a-reply',
      ]);
    });

    it('ignores a located anchor whose channel differs from channelId', async () => {
      const OTHER_CHANNEL = '0a000000-0000-4000-8000-000000003999';
      const OTHER_CHANNEL_B = '0b000000-0000-4000-8000-000000003999';
      const extraHarness = createTenantHarness({
        tables: {
          chat_channels: [
            ...seed().chat_channels,
            inA({ id: OTHER_CHANNEL, name: 'other', type: 'PUBLIC' }),
            inB({ id: OTHER_CHANNEL_B, name: 'other', type: 'PUBLIC' }),
          ],
          chat_messages: [
            ...seed().chat_messages,
            // Exists in CHAPTER_A, but in OTHER_CHANNEL at a much earlier time.
            message('other-early', OTHER_CHANNEL, CHAPTER_A, {
              created_at: '2026-11-01T00:00:00.000Z',
            }),
          ],
        },
        untenantedTables: ['chat_messages'],
        parentTenant: {
          chat_messages: { column: 'channel_id', table: 'chat_channels' },
        },
      });
      const extraRepo = new SupabaseChatCatchUpRepository(extraHarness.client);

      const stretch = await extraRepo.readConversationFrom({
        chapterId: CHAPTER_A,
        channelId: CHANNEL_A,
        anchorId: 'other-early',
        anchorAt: '2026-11-10T20:00:00.000Z',
        limit: 50,
      });

      // Must start at anchorAt (20:00), not other-early's 11-01 timestamp.
      expect(stretch.messages.map((m) => m.id)).toEqual([ROOT_A, 'a-reply']);
    });
  });

  describe('files posted in chat (#9330)', () => {
    /** An attachment with the two rows its read embeds. */
    const attachment = (
      posted: ReturnType<typeof message>,
      filename: string,
      over: Record<string, unknown> = {},
    ) => ({
      id: `${posted.id}-${filename}`,
      message_id: posted.id,
      channel_id: posted.channel_id,
      filename,
      content_type: 'application/octet-stream',
      storage_path: `chat/${filename}`,
      created_at: posted.created_at,
      chat_channels: posted.chat_channels,
      message: posted,
      ...over,
    });
    const at = (day: string) => ({
      created_at: `2026-11-${day}T12:00:00.000Z`,
    });
    const file1 = message('f-1', CHANNEL_A, CHAPTER_A, {
      ...at('01'),
      content: '',
    });
    const file2 = message('f-2', CHANNEL_A, CHAPTER_A, at('02'));
    const files = () => [
      attachment(file1, 'Parking roster.xlsx'),
      attachment(file2, 'soccer_Roster.pdf'),
      attachment(file2, 'Notes.docx'),
      // Not files anyone names: a photo, a voice message, an import whose
      // type was never recorded.
      attachment(file2, 'roster.jpg', { content_type: 'image/jpeg' }),
      attachment(file2, 'roster.m4a', { content_type: 'audio/mp4' }),
      attachment(file2, 'roster.png', { content_type: null }),
      attachment(file2, 'roster.mp4', { content_type: null }),
      attachment(file2, 'roster.ogg', { content_type: null }),
      attachment(file2, 'Old roster.pdf', { content_type: null }),
      // Out of reach: the other chapter, a direct message, the audit log, a
      // deleted message, a card.
      attachment(
        message('f-b', CHANNEL_B, CHAPTER_B, at('03')),
        'Parking roster.xlsx',
      ),
      ...[
        { chat_channels: { chapter_id: CHAPTER_A, type: 'DM' } },
        { chat_channels: { chapter_id: CHAPTER_A, is_audit_log: true } },
        { is_deleted: true },
        { kind: 'event' },
      ].map((over, index) =>
        attachment(
          message(`f-out-${index}`, CHANNEL_A, CHAPTER_A, {
            ...at('04'),
            ...over,
            chat_channels: {
              chapter_id: CHAPTER_A,
              type: 'PUBLIC',
              is_audit_log: false,
              ...over.chat_channels,
            },
          }),
          'Parking roster.xlsx',
        ),
      ),
    ];
    const withFiles = (more: ReturnType<typeof attachment>[] = []) =>
      new SupabaseChatCatchUpRepository(
        createTenantHarness({
          tables: {
            chat_channels: seed().chat_channels,
            chat_messages: [
              ...seed().chat_messages,
              { ...file1, chat_message_attachments: [{ id: 'x' }] },
            ],
            chat_message_attachments: [...files(), ...more],
          },
          untenantedTables: ['chat_messages', 'chat_message_attachments'],
          parentTenant: {
            chat_messages: { column: 'channel_id', table: 'chat_channels' },
            chat_message_attachments: {
              column: 'channel_id',
              table: 'chat_channels',
            },
          },
        }).client,
      );

    it('findFileMessages finds the messages whose file has every word, then those with one of them', async () => {
      const found = await withFiles().findFileMessages({
        chapterId: CHAPTER_A,
        channelIds: [CHANNEL_A, CHANNEL_B, DM_A],
        words: ['parking', 'roster'],
        limit: 60,
      });
      expect(found.messages.map(({ id, files: names }) => [id, names])).toEqual(
        [
          ['f-1', ['Parking roster.xlsx']],
          ['f-2', ['soccer_Roster.pdf', 'Old roster.pdf']],
        ],
      );
      expect(found.cut).toBe(false);
      expect(found.messages[0]).toMatchObject({
        channel_id: CHANNEL_A,
        sender_id: USER_SHARED,
        content: '',
        kind: 'text',
      });
    });

    it('findFileMessages lists the newest files when no word is asked for, and reads no channel it was not given', async () => {
      const read = async (channelIds: string[], limit = 60) => {
        const { messages, cut } = await withFiles().findFileMessages({
          chapterId: CHAPTER_A,
          channelIds,
          words: [],
          limit,
        });
        return { ids: messages.map(({ id }) => id), cut };
      };
      expect(await read([CHANNEL_A])).toEqual({
        ids: ['f-2', 'f-1'],
        cut: false,
      });
      expect(await read([CHANNEL_A], 1)).toEqual({ ids: ['f-2'], cut: true });
      expect(await read([CHANNEL_B])).toEqual({ ids: [], cut: false });
      expect(await read([])).toEqual({ ids: [], cut: false });
    });

    it('findFileMessages finds an old file with the whole name behind many that share one word', async () => {
      const found = await withFiles(
        Array.from({ length: 8 }, (_, index) =>
          attachment(
            message(`f-new-${index}`, CHANNEL_A, CHAPTER_A, at('05')),
            `Roster ${index}.xlsx`,
          ),
        ),
      ).findFileMessages({
        chapterId: CHAPTER_A,
        channelIds: [CHANNEL_A],
        words: ['parking', 'roster'],
        limit: 5,
      });
      expect(found.messages[0].id).toBe('f-1');
      expect(found.cut).toBe(true);
    });

    it('findFileMessages takes any number of channels, and any characters in a word', async () => {
      const read = async (words: string[], channelIds = [CHANNEL_A]) =>
        (
          await withFiles([
            attachment(
              message('f-tax', CHANNEL_A, CHAPTER_A, at('05')),
              'W-9.pdf',
            ),
          ]).findFileMessages({
            chapterId: CHAPTER_A,
            channelIds,
            words,
            limit: 60,
          })
        ).messages.map(({ id }) => id);
      expect(await read(['w-9'])).toEqual(['f-tax']);
      expect(await read(['parking,(roster)'])).toEqual([]);
      const others = Array.from(
        { length: 250 },
        (_, index) =>
          `0c000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
      );
      expect(await read(['parking'], [...others, CHANNEL_A])).toEqual(['f-1']);
    });

    it("fileNames gives each message's files by name, photos left out, in this chapter only", async () => {
      const names = (chapterId: string) =>
        withFiles().fileNames({
          chapterId,
          messageIds: ['f-1', 'f-2', 'f-b', 'f-out-0', 'f-out-2', 'a-1'],
        });
      expect([...(await names(CHAPTER_A))].sort()).toEqual([
        ['f-1', ['Parking roster.xlsx']],
        ['f-2', ['soccer_Roster.pdf', 'Notes.docx', 'Old roster.pdf']],
      ]);
      expect([...(await names(CHAPTER_B)).keys()]).toEqual(['f-b']);
    });

    it('locateMessages opens a message that is only a file', async () => {
      const found = await withFiles().locateMessages({
        chapterId: CHAPTER_A,
        messageIds: ['f-1', 'a-empty'],
      });
      expect([...found.keys()]).toEqual(['f-1']);
    });

    it('a window keeps a message that is only a file when it is the one asked about', async () => {
      const read = async (including?: string) =>
        (
          await withFiles().readChannelWindow({
            chapterId: CHAPTER_A,
            channelId: CHANNEL_A,
            from: '2026-11-01T00:00:00.000Z',
            limit: 50,
            keep: 'oldest',
            including,
          })
        ).messages.map(({ id }) => id);
      const plain = await read();
      expect(plain).not.toContain('f-1');
      expect(await read('f-1')).toEqual(['f-1', ...plain]);
    });

    it('a thread reads a first message that is only a file', async () => {
      const thread = await withFiles().readThread({
        chapterId: CHAPTER_A,
        channelId: CHANNEL_A,
        rootId: 'f-1',
        limit: 50,
      });
      expect(thread).toMatchObject({ messages: [{ id: 'f-1' }], total: 1 });
    });
  });
});
