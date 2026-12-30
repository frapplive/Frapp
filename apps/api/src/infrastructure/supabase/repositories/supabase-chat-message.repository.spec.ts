import {
  ChatFirstTextError,
  ChatMessageCursorNotFoundError,
} from '#domain/repositories/chat.repository.interface';
import { SupabaseChatMessageRepository } from './supabase-chat-message.repository';
import type { FrappSupabaseClient } from '../database.types';
import {
  readEarly,
  runWithEarlyReads,
  runWithRequestReads,
} from '../request-reads';
import { sharedReadKeys } from '../shared-read-keys';
import { SupabaseQueryError } from '../supabase-query-error';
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
 * Tenant scope for `chat_messages`.
 *
 * The table has no `chapter_id`. Most methods are channel-scoped and rely on
 * `ChannelAccessService.assertChannelAccess`, which loads the channel with
 * `findById(channelId, chapterId)` — so the chapter check happens one table
 * over.
 *
 * `findPollsByChapter` is the exception: it takes a `chapterId` and applies it
 * through a PostgREST inner join (`.eq('chat_channels.chapter_id', …)`), and no
 * other test in the suite exercises that path.
 *
 * What that assertion does *not* cover, because the harness records the
 * `select()` string without parsing it: dropping `!inner` from
 * `chat_channels!chat_messages_channel_id_fkey!inner(chapter_id)`. Against real PostgREST that turns the
 * embed filter into a non-filter — the row comes back with a nulled embed
 * instead of being excluded — and every chapter's polls leak. That is query
 * shape, and it belongs to the live-PostgREST integration suite
 * (`test/integration/`), not here.
 */

const CHANNEL_A = '0a000000-0000-4000-8000-000000000160';
const CHANNEL_B = '0b000000-0000-4000-8000-000000000160';
// A second channel per chapter, kept apart from CHANNEL_A/CHANNEL_B so the
// extra fixture rows below don't perturb `findByChannel`/`findPollsByChapter`'s
// existing single-message assertions. Seeded as an A/B pair (CHANNEL_A2 empty)
// because the tenant harness requires every table seeded evenly across both
// chapters to keep its cross-tenant collision guard meaningful.
const CHANNEL_A2 = '0a000000-0000-4000-8000-000000000170';
const CHANNEL_B2 = '0b000000-0000-4000-8000-000000000170';
const POLL_A = '0a000000-0000-4000-8000-000000000161';
const POLL_B = '0b000000-0000-4000-8000-000000000161';

const message = (
  id: string,
  channelId: string,
  chapterId: string,
  authorAvatarPath: string | null = null,
  type: string = 'POLL',
  metadata: Record<string, unknown> = { expires_at: null },
) => ({
  id,
  channel_id: channelId,
  sender_id: USER_SHARED,
  content: 'Are you coming to formal?',
  type,
  reply_to_id: null,
  metadata,
  is_pinned: false,
  pinned_at: null,
  edited_at: null,
  is_deleted: false,
  created_at: '2026-01-01T00:00:00.000Z',
  author_avatar_path: authorAvatarPath,
  // How PostgREST projects the `chat_channels` embed back onto the row.
  chat_channels: { chapter_id: chapterId },
});

const AVATAR_A =
  'chapters/ch-a/chat-archive/imports/import-a/media/aaa-avatar.png';
const AVATAR_B =
  'chapters/ch-b/chat-archive/imports/import-b/media/bbb-avatar.png';
const SHARED_AVATAR_B =
  'chapters/ch-b/chat-archive/imports/import-b/media/shared.png';
const WITH_SHARED_AVATAR_1 = '0b000000-0000-4000-8000-000000000162';
const WITH_SHARED_AVATAR_2 = '0b000000-0000-4000-8000-000000000163';
const WITHOUT_AVATAR = '0b000000-0000-4000-8000-000000000164';

// `active` filter fixtures (#379), in CHANNEL_A2 — a channel no other test
// queries `findPollsByChapter` against, so these can't perturb the CHAPTER_B
// assertions elsewhere in this file.
const POLL_A_OPEN = '0a000000-0000-4000-8000-000000000171';
const POLL_A_CLOSED_EARLY = '0a000000-0000-4000-8000-000000000172';
const POLL_A_EXPIRED = '0a000000-0000-4000-8000-000000000173';

// Poll cards (`kind: 'poll'`), one per chapter. `type` is TEXT, as a card's
// is, so `findPollsByChapter` never sees them.
const CARD_A = '0a000000-0000-4000-8000-000000000181';
const CARD_B = '0b000000-0000-4000-8000-000000000181';
const CARD_B_DELETED = '0b000000-0000-4000-8000-000000000182';
const CARD_A_DELETED = '0a000000-0000-4000-8000-000000000182';
// A sign-up card beside them.
const SIGNUP_B = '0b000000-0000-4000-8000-000000000184';
const pollCard = (
  id: string,
  channelId: string,
  chapterId: string,
  overrides: Record<string, unknown> = {},
) => ({
  ...message(id, channelId, chapterId, null, 'TEXT'),
  kind: 'poll',
  ...overrides,
});

// Event cards (#8279), one per chapter, naming the same event id so only the
// chapter filter can tell them apart, and one deleted.
const EVENT_ID = '0e000000-0000-4000-8000-000000000190';
const EVENT_CARD_A = '0a000000-0000-4000-8000-000000000191';
const EVENT_CARD_B = '0b000000-0000-4000-8000-000000000191';
const EVENT_CARD_B_DELETED = '0b000000-0000-4000-8000-000000000192';
const eventCard = (
  id: string,
  channelId: string,
  chapterId: string,
  overrides: Record<string, unknown> = {},
) =>
  pollCard(id, channelId, chapterId, {
    kind: 'event',
    payload: { event_id: EVENT_ID, name: 'Officers dinner' },
    ...overrides,
  });

const seed = () => ({
  chat_channels: [
    inA({ id: CHANNEL_A, name: 'general', type: 'PUBLIC' }),
    inB({ id: CHANNEL_B, name: 'general', type: 'PUBLIC' }),
    inA({ id: CHANNEL_A2, name: 'random', type: 'PUBLIC' }),
    inB({ id: CHANNEL_B2, name: 'random', type: 'PUBLIC' }),
  ],
  chat_messages: [
    message(POLL_A, CHANNEL_A, CHAPTER_A, AVATAR_A),
    message(POLL_B, CHANNEL_B, CHAPTER_B, AVATAR_B),
    message(
      WITH_SHARED_AVATAR_1,
      CHANNEL_B2,
      CHAPTER_B,
      SHARED_AVATAR_B,
      'TEXT',
    ),
    message(
      WITH_SHARED_AVATAR_2,
      CHANNEL_B2,
      CHAPTER_B,
      SHARED_AVATAR_B,
      'TEXT',
    ),
    message(WITHOUT_AVATAR, CHANNEL_B2, CHAPTER_B, null, 'TEXT'),
    message(POLL_A_OPEN, CHANNEL_A2, CHAPTER_A, null, 'POLL', {
      expires_at: null,
    }),
    // Manually closed well before its (still-future) deadline — the case the
    // old expires_at-only SQL filter couldn't see.
    message(POLL_A_CLOSED_EARLY, CHANNEL_A2, CHAPTER_A, null, 'POLL', {
      expires_at: '2099-01-01T00:00:00.000Z',
      closed_at: '2026-01-01T00:00:00.000Z',
      closed_by: USER_SHARED,
    }),
    message(POLL_A_EXPIRED, CHANNEL_A2, CHAPTER_A, null, 'POLL', {
      expires_at: '2020-01-01T00:00:00.000Z',
    }),
    pollCard(CARD_A, CHANNEL_A2, CHAPTER_A),
    pollCard(CARD_B, CHANNEL_B2, CHAPTER_B),
    pollCard(CARD_A_DELETED, CHANNEL_A2, CHAPTER_A, { is_deleted: true }),
    pollCard(CARD_B_DELETED, CHANNEL_B2, CHAPTER_B, { is_deleted: true }),
    pollCard(SIGNUP_B, CHANNEL_B2, CHAPTER_B, { kind: 'signup' }),
    eventCard(EVENT_CARD_A, CHANNEL_A2, CHAPTER_A),
    eventCard(EVENT_CARD_B, CHANNEL_B2, CHAPTER_B),
    eventCard(EVENT_CARD_B_DELETED, CHANNEL_B2, CHAPTER_B, {
      is_deleted: true,
    }),
  ],
});

describe('SupabaseChatMessageRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseChatMessageRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      tables: seed(),
      // `chat_messages` has no `chapter_id`, so the predicate check cannot run.
      // Resolving the chapter through the channel — the way production does —
      // keeps the foreign-write check alive for it.
      untenantedTables: ['chat_messages'],
      parentTenant: {
        chat_messages: { column: 'channel_id', table: 'chat_channels' },
      },
    });
    repo = new SupabaseChatMessageRepository(harness.client);
  });

  it('findLiveEventCards reads only the chapter’s own live cards (#8279)', async () => {
    const cards = await repo.findLiveEventCards(CHAPTER_B, [EVENT_ID]);
    expect(cards.map((row) => row.id)).toEqual([EVENT_CARD_B]);
    await expect(repo.findLiveEventCards(CHAPTER_B, [])).resolves.toEqual([]);
  });

  it('findByChannel narrows to the channel, which is what carries the chapter', async () => {
    // Both messages are identical apart from `channel_id`; that predicate is
    // the only thing separating them, and `assertChannelAccess` is what makes
    // the channel id itself trustworthy.
    const messages = await repo.findByChannel(CHANNEL_B);

    expect(messages.map((m) => m.id)).toEqual([POLL_B]);
  });

  it('findByChannel reads the timeline only, never a thread reply (#3785)', async () => {
    await repo.findByChannel(CHANNEL_B);

    expect(
      harness.ops[0].filters.map((f) => [f.column, f.value]),
    ).toContainEqual(['thread_root_id', null]);
  });

  it('findImportantInChannel reads one channel’s live, recent, Important timeline messages (#4186)', async () => {
    await repo.findImportantInChannel(CHANNEL_A, '2026-10-28T00:00:00.000Z', {
      offset: 0,
      limit: 200,
    });

    const op = harness.ops[0];
    expect(op.filters.map((f) => [f.column, f.op, f.value])).toEqual(
      expect.arrayContaining([
        ['channel_id', 'eq', CHANNEL_A],
        ['flag', 'eq', 'important'],
        ['is_deleted', 'eq', false],
        ['thread_root_id', 'is', null],
        ['flagged_at', 'gte', '2026-10-28T00:00:00.000Z'],
      ]),
    );
  });

  it('findImportantInChannel drops what left the window since an open read it (#8804)', async () => {
    const read = (flaggedSince: string) =>
      repo.findImportantInChannel(CHANNEL_A, flaggedSince, {
        offset: 0,
        limit: 200,
      });
    const flagged = (id: string, flagged_at: string) => ({
      id,
      sender_id: null,
      author_name: null,
      content: id,
      flagged_by: null,
      flagged_at,
      created_at: flagged_at,
    });
    // As the early read leaves them: read against a window that began earlier.
    const early = new Map([
      [
        sharedReadKeys.importantMessages(CHANNEL_A, 200),
        [
          flagged('in', '2026-10-28T00:00:00.5+00:00'),
          flagged('out', '2026-10-28T00:00:00.1+00:00'),
        ],
      ],
    ]);

    const rows = await runWithRequestReads('GET', () => {
      readEarly(() => Promise.resolve(early));
      return runWithEarlyReads(() => read('2026-10-28T00:00:00.200Z'));
    });

    expect(rows.map((row) => row.id)).toEqual(['in']);
    expect(harness.ops).toEqual([]);
  });

  it('findImportantInChannel pages newest flag first, ties by id', async () => {
    const order = jest.fn().mockReturnThis();
    const range = jest.fn().mockResolvedValue({ data: [], error: null });
    const builder = {
      select: jest.fn().mockReturnThis(),
      eq: jest.fn().mockReturnThis(),
      is: jest.fn().mockReturnThis(),
      gte: jest.fn().mockReturnThis(),
      order,
      range,
    };
    const client = { from: jest.fn(() => builder) };
    const paged = new SupabaseChatMessageRepository(
      client as unknown as ConstructorParameters<
        typeof SupabaseChatMessageRepository
      >[0],
    );

    await paged.findImportantInChannel(CHANNEL_A, '2026-10-28T00:00:00.000Z', {
      offset: 200,
      limit: 200,
    });

    expect(order.mock.calls).toEqual([
      ['flagged_at', { ascending: false }],
      ['id', { ascending: false }],
    ]);
    expect(range).toHaveBeenCalledWith(200, 399);
  });

  it('update stays inside the caller chapter subtree', async () => {
    // `chat_messages` has no chapter, so the guard leans entirely on
    // `parentTenant` resolving through the channel. An edit matched on
    // something both twins share would reach chapter A and be caught here.
    await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.update(POLL_B, { content: 'Edited' }),
    );

    const rows = harness.rows('chat_messages');
    expect(rows.find((m) => m.id === POLL_B)?.content).toBe('Edited');
    expect(rows.find((m) => m.id === POLL_A)?.content).toBe(
      'Are you coming to formal?',
    );
  });

  it('findById filters on the message id alone', async () => {
    // Characterisation. `ChannelAccessService.assertMessageAccess` loads the message,
    // then runs `assertChannelAccess(message.channel_id, chapterId, …)` and
    // rewrites a cross-chapter miss as 404.
    const foreign = await repo.findById(POLL_A);

    expect(foreign?.id).toBe(POLL_A);
    expect(harness.ops[0].filters.map((f) => f.column)).toEqual(['id']);
  });

  it('findAuthorAvatarPaths ignores a message id belonging to another channel (#1231)', async () => {
    // `ChatAttachmentService.resolveAuthorAvatars` never trusts a caller-supplied
    // storage path — it derives the path set from message ids the caller
    // already proved access to via `channelId`. A POLL_A id handed to
    // channel B's lookup must contribute nothing, or that boundary is a lie.
    const paths = await repo.findAuthorAvatarPaths(CHANNEL_B, [POLL_A, POLL_B]);

    expect(paths).toEqual([AVATAR_B]);
  });

  it('findAuthorAvatarPaths dedupes repeated paths and drops nulls', async () => {
    const paths = await repo.findAuthorAvatarPaths(CHANNEL_B2, [
      WITH_SHARED_AVATAR_1,
      WITH_SHARED_AVATAR_2,
      WITHOUT_AVATAR,
    ]);

    expect(paths).toEqual([SHARED_AVATAR_B]);
  });
});

/**
 * The `since` read the chat backfill replays from (#2807). Its page is the
 * newest `limit` rows after the cursor, not the ones right after it, and a
 * cursor that finds nothing is refused: answered with the channel's newest
 * page instead, a client merged it as everything after its cursor.
 */
describe('SupabaseChatMessageRepository — findByChannel since (#2807)', () => {
  const SINCE_A = '0a000000-0000-4000-8000-000000000180';
  const SINCE_B = '0b000000-0000-4000-8000-000000000180';
  const inChannel = (channelId: string, prefix: '0a' | '0b', n: number) => ({
    id: `${prefix}000000-0000-4000-8000-00000000018${n}`,
    channel_id: channelId,
    sender_id: USER_SHARED,
    content: `message ${n}`,
    type: 'TEXT',
    is_deleted: false,
    created_at: `2026-01-01T00:00:0${n}.000Z`,
  });
  const a = (n: number) => inChannel(SINCE_A, '0a', n).id;

  let repo: SupabaseChatMessageRepository;

  beforeEach(() => {
    const harness = createTenantHarness({
      tables: {
        chat_channels: [
          inA({ id: SINCE_A, name: 'general', type: 'PUBLIC' }),
          inB({ id: SINCE_B, name: 'general', type: 'PUBLIC' }),
        ],
        chat_messages: [1, 2, 3, 4].flatMap((n) => [
          inChannel(SINCE_A, '0a', n),
          inChannel(SINCE_B, '0b', n),
        ]),
      },
      untenantedTables: ['chat_messages'],
      parentTenant: {
        chat_messages: { column: 'channel_id', table: 'chat_channels' },
      },
    });
    repo = new SupabaseChatMessageRepository(harness.client);
  });

  it('returns the newest rows after the cursor, newest first, not the ones right after it', async () => {
    const messages = await repo.findByChannel(SINCE_A, {
      since: a(1),
      limit: 2,
    });

    expect(messages.map((m) => m.id)).toEqual([a(4), a(3)]);
  });

  it('returns everything after the cursor when it fits the page', async () => {
    const messages = await repo.findByChannel(SINCE_A, {
      since: a(2),
      limit: 50,
    });

    expect(messages.map((m) => m.id)).toEqual([a(4), a(3)]);
  });

  it("refuses a cursor from another channel rather than answering with this channel's newest page", async () => {
    await expect(
      repo.findByChannel(SINCE_A, {
        since: inChannel(SINCE_B, '0b', 1).id,
        limit: 50,
      }),
    ).rejects.toBeInstanceOf(ChatMessageCursorNotFoundError);
  });

  it('refuses a cursor that names no message, such as one purged since', async () => {
    await expect(
      repo.findByChannel(SINCE_A, {
        since: '0a000000-0000-4000-8000-0000000001ff',
        limit: 50,
      }),
    ).rejects.toBeInstanceOf(ChatMessageCursorNotFoundError);
  });

  describe('for a reader whose view begins partway', () => {
    const notBefore = '2026-01-01T00:00:03.000Z';

    it('answers nothing older, that instant included, even when the newest page is held', async () => {
      await runWithRequestReads('GET', async () => {
        await repo.findByChannel(SINCE_A);
        const messages = await repo.findByChannel(SINCE_A, { notBefore });
        expect(messages.map((m) => m.id)).toEqual([a(4), a(3)]);
      });
    });

    it('refuses a cursor older than that, as it refuses one that is gone', async () => {
      await expect(
        repo.findByChannel(SINCE_A, { notBefore, since: a(2) }),
      ).rejects.toBeInstanceOf(ChatMessageCursorNotFoundError);
      const after = await repo.findByChannel(SINCE_A, {
        notBefore,
        since: a(3),
      });
      expect(after.map((m) => m.id)).toEqual([a(4)]);
    });
  });
});

/**
 * A pivot read that fails is a failure, not an unknown cursor (#2807). Read as
 * "no such message", it would answer `chat.since_not_found`, and the client
 * would drop a cursor that is still good and trim the thread behind it.
 */
describe('SupabaseChatMessageRepository — findByChannel since, a failed pivot read (#2807)', () => {
  it('throws the query error rather than refusing the cursor as unknown', async () => {
    const pivotError = { message: 'connection reset', code: '08006' };
    const chain: Record<string, jest.Mock> = {};
    for (const method of ['select', 'eq', 'is', 'order', 'limit', 'gt', 'lt']) {
      chain[method] = jest.fn(() => chain);
    }
    chain.maybeSingle = jest.fn(() =>
      Promise.resolve({ data: null, error: pivotError }),
    );
    const client = {
      from: jest.fn(() => chain),
    } as unknown as FrappSupabaseClient;

    const failure: unknown = await new SupabaseChatMessageRepository(client)
      .findByChannel('channel-1', { since: 'message-1', limit: 50 })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(SupabaseQueryError);
    expect(failure).not.toBeInstanceOf(ChatMessageCursorNotFoundError);
  });
});

describe('SupabaseChatMessageRepository — create', () => {
  const create = (error: unknown) => {
    const single = jest.fn(() => Promise.resolve({ data: null, error }));
    const client = {
      from: () => ({ insert: () => ({ select: () => ({ single }) }) }),
    } as unknown as FrappSupabaseClient;
    return new SupabaseChatMessageRepository(client)
      .create({ channel_id: 'channel-1', sender_id: 'sender-1' })
      .catch((caught: unknown) => caught);
  };

  // What the trigger on the table raises before the other person has written.
  it.each([
    ['FR404', 'closed'],
    ['FR001', 'text_only'],
    ['FR002', 'wait'],
  ])('reads %s as %s', async (code, reason) => {
    const refusal = await create({ code, message: 'refused' });
    expect(refusal).toBeInstanceOf(ChatFirstTextError);
    expect(refusal).toMatchObject({ reason });
  });

  it('leaves any other failure as it is', async () => {
    const failure = await create({ code: '57014', message: 'timeout' });
    expect(failure).toBeInstanceOf(SupabaseQueryError);
  });
});

describe('SupabaseChatMessageRepository — insertIdempotent', () => {
  function clientAnswering(error: unknown) {
    const insert = jest.fn(() => Promise.resolve({ error }));
    const client = {
      from: jest.fn(() => ({ insert })),
    } as unknown as FrappSupabaseClient;
    return { client, insert };
  }

  const row = {
    channel_id: 'channel-1',
    sender_id: 'sender-1',
    content: 'mirrored',
    client_message_id: 'audit:audit-1',
  };

  it('inserts without reading the row back', async () => {
    const { client, insert } = clientAnswering(null);

    await expect(
      new SupabaseChatMessageRepository(client).insertIdempotent(row),
    ).resolves.toBe('inserted');
    expect(insert).toHaveBeenCalledWith(row);
  });

  it('reports a unique violation as a duplicate rather than throwing', async () => {
    const { client } = clientAnswering({ code: '23505', message: 'dup' });

    await expect(
      new SupabaseChatMessageRepository(client).insertIdempotent(row),
    ).resolves.toBe('duplicate');
  });

  it('throws a unique violation on a row without the dedupe key', async () => {
    // Only the dedupe triple makes a 23505 mean "already landed"; without a
    // `client_message_id` it is some other unique index, and the row is lost.
    const { client } = clientAnswering({ code: '23505', message: 'dup' });
    const withoutKey = {
      channel_id: row.channel_id,
      sender_id: row.sender_id,
      content: row.content,
    };

    await expect(
      new SupabaseChatMessageRepository(client).insertIdempotent(withoutKey),
    ).rejects.toBeInstanceOf(SupabaseQueryError);
  });

  it('treats a null sender as part of the dedupe key, and a missing one as not', async () => {
    // The index is NULLS NOT DISTINCT, so a null-sender row collides on the
    // triple like any other; only an absent `sender_id` leaves the key unknown.
    const { client } = clientAnswering({ code: '23505', message: 'dup' });
    const repo = new SupabaseChatMessageRepository(client);
    const { sender_id: _omitted, ...withoutSender } = row;

    await expect(
      repo.insertIdempotent({ ...row, sender_id: null }),
    ).resolves.toBe('duplicate');
    await expect(repo.insertIdempotent(withoutSender)).rejects.toBeInstanceOf(
      SupabaseQueryError,
    );
  });

  it('throws any other error as a SupabaseQueryError', async () => {
    const { client } = clientAnswering({ code: '42501', message: 'denied' });

    await expect(
      new SupabaseChatMessageRepository(client).insertIdempotent(row),
    ).rejects.toBeInstanceOf(SupabaseQueryError);
  });
});

// #3921: the flag write is a compare-and-set. Who may change a flag depends
// on the flag and on who added it, and a deleted message must not take one,
// so each of those is part of the match, not just the flag's value.
describe('SupabaseChatMessageRepository — compareAndSetFlag', () => {
  const FLAGGED = 'c0ffee00-0000-4000-8000-0000000f1a90';
  const DELETED = 'c0ffee00-0000-4000-8000-0000000f1a91';
  const UNFLAGGED = 'c0ffee00-0000-4000-8000-0000000f1a92';
  const FLAGGER = 'c0ffee00-0000-4000-8000-0000000f1a93';
  const OTHER = 'c0ffee00-0000-4000-8000-0000000f1a94';
  let harness: TenantHarness;
  let repo: SupabaseChatMessageRepository;

  beforeEach(() => {
    harness = createTenantHarness({
      tables: {
        chat_channels: [
          inA({ id: CHANNEL_A, name: 'general', type: 'PUBLIC' }),
          inB({ id: CHANNEL_B, name: 'general', type: 'PUBLIC' }),
        ],
        chat_messages: [
          message(POLL_B, CHANNEL_B, CHAPTER_B, AVATAR_B),
          {
            ...message(FLAGGED, CHANNEL_A, CHAPTER_A, null, 'TEXT'),
            flag: 'important',
            flagged_by: FLAGGER,
            flagged_at: '2026-01-02T00:00:00.000Z',
          },
          {
            ...message(DELETED, CHANNEL_A, CHAPTER_A, null, 'TEXT'),
            is_deleted: true,
            flag: null,
            flagged_by: null,
            flagged_at: null,
          },
          {
            ...message(UNFLAGGED, CHANNEL_A, CHAPTER_A, null, 'TEXT'),
            flag: null,
            flagged_by: null,
            flagged_at: null,
          },
        ],
      },
      untenantedTables: ['chat_messages'],
      parentTenant: {
        chat_messages: { column: 'channel_id', table: 'chat_channels' },
      },
    });
    repo = new SupabaseChatMessageRepository(harness.client);
  });

  const stored = (id: string) =>
    harness.rows('chat_messages').find((row) => row.id === id);
  const replacement = {
    flag: 'funny' as const,
    flagged_by: OTHER,
    flagged_at: '2026-01-03T00:00:00.000Z',
  };

  it('writes when the flag and the flagger are still the ones read', async () => {
    const updated = await repo.compareAndSetFlag(
      FLAGGED,
      { flag: 'important', flagged_by: FLAGGER, requireLive: true },
      replacement,
    );

    expect(updated).toMatchObject(replacement);
    expect(stored(FLAGGED)).toMatchObject(replacement);
  });

  it('misses when the same flag was re-added by someone else', async () => {
    const updated = await repo.compareAndSetFlag(
      FLAGGED,
      { flag: 'important', flagged_by: OTHER, requireLive: true },
      replacement,
    );

    expect(updated).toBeNull();
    expect(stored(FLAGGED)).toMatchObject({
      flag: 'important',
      flagged_by: FLAGGER,
    });
  });

  it('misses when the flag changed', async () => {
    expect(
      await repo.compareAndSetFlag(
        UNFLAGGED,
        { flag: 'important', flagged_by: FLAGGER, requireLive: true },
        replacement,
      ),
    ).toBeNull();
    expect(stored(UNFLAGGED)).toMatchObject({ flag: null });
  });

  it('flags an unflagged live message, and refuses a deleted one when asked to', async () => {
    const unflagged = { flag: null, flagged_by: null, requireLive: true };

    expect(
      await repo.compareAndSetFlag(UNFLAGGED, unflagged, replacement),
    ).toMatchObject(replacement);
    expect(
      await repo.compareAndSetFlag(DELETED, unflagged, replacement),
    ).toBeNull();
    expect(stored(DELETED)).toMatchObject({ flag: null, is_deleted: true });
  });
});

describe('SupabaseChatMessageRepository — findLatestPerChannel read status (#5519)', () => {
  const row = (read_status: unknown) => ({
    channel_id: CHANNEL_A,
    message_id: POLL_A,
    sender_id: USER_SHARED,
    author_name: null,
    content: 'see you at 6',
    kind: 'text',
    payload: null,
    attachment_count: 0,
    created_at: '2026-11-18T18:00:00Z',
    forwarded_from: null,
    has_gif: false,
    ...(read_status === undefined ? {} : { read_status }),
  });
  const repoAnswering = (rows: unknown[], maxRows?: number) =>
    new SupabaseChatMessageRepository(
      createTenantHarness({
        tables: {},
        rpc: { get_channel_latest_messages: { data: rows } },
        maxRows,
      }).client,
    );

  it('reads a preview for every channel past the row cap (#6269)', async () => {
    // One row per channel; PostgREST answers at most `max_rows` of an RPC's
    // rows with no error, so an unpaged call dropped the rest.
    const rows = Array.from({ length: 5 }, (_, index) => ({
      ...row('sent'),
      channel_id: `0a000000-0000-4000-8000-00000000010${index}`,
    }));
    const latest = await repoAnswering(rows, 2).findLatestPerChannel(
      CHAPTER_A,
      USER_SHARED,
    );

    expect(latest.map((r) => r.channel_id)).toEqual(
      rows.map((r) => r.channel_id),
    );
  });

  it('serves sent and read as they come, and anything else as no status', async () => {
    const latest = await repoAnswering([
      row('sent'),
      row('read'),
      row(null),
      row('delivered'),
      // A database the migration hasn't reached has no column at all.
      row(undefined),
    ]).findLatestPerChannel(CHAPTER_A, USER_SHARED);

    expect(latest.map((r) => r.read_status)).toEqual([
      'sent',
      'read',
      null,
      null,
      null,
    ]);
  });
});

describe('SupabaseChatMessageRepository — Activity’s cards in one read (#6061)', () => {
  const READS = {
    polls: [{ id: 'poll-1' }],
    own_polls: [],
    signups: [],
    forms: [],
    votes: [],
    signup_claims: [],
    form_answers: [],
  };

  it('calls activity_card_reads once, inside the chapter, for the caller', async () => {
    const harness = createTenantHarness({
      tables: {},
      rpc: { activity_card_reads: { data: READS } },
    });
    const repo = new SupabaseChatMessageRepository(harness.client);

    const reads = await harness.expectTenantScoped(CHAPTER_B, () =>
      repo.readActivityCards(CHAPTER_B, USER_SHARED, {
        limit: 100,
        polls: true,
        cards: false,
      }),
    );

    expect(reads).toEqual(READS);
    expect(harness.ops).toHaveLength(0);
    expect(harness.rpcCalls).toEqual([
      {
        fn: 'activity_card_reads',
        args: {
          p_chapter_id: CHAPTER_B,
          p_user_id: USER_SHARED,
          p_limit: 100,
          p_polls: true,
          p_cards: false,
        },
      },
    ]);
  });

  it('throws on a database error rather than reading it as no cards', async () => {
    const harness = createTenantHarness({
      tables: {},
      rpc: {
        activity_card_reads: { error: { message: 'boom', code: 'XX000' } },
      },
    });
    const repo = new SupabaseChatMessageRepository(harness.client);

    await expect(
      repo.readActivityCards(CHAPTER_B, USER_SHARED, {
        limit: 100,
        polls: true,
        cards: false,
      }),
    ).rejects.toThrow('boom');
  });
});

describe('SupabaseChatMessageRepository — a deleted message is no pin (2026-12-01)', () => {
  const PINNED = 'c0ffee00-0000-4000-8000-0000000b1a01';
  const PINNED_DELETED = 'c0ffee00-0000-4000-8000-0000000b1a02';
  const PINNED_B = 'c0ffee00-0000-4000-8000-0000000b1a03';
  let repo: SupabaseChatMessageRepository;

  beforeEach(() => {
    const harness = createTenantHarness({
      tables: {
        chat_channels: [
          inA({ id: CHANNEL_A, name: 'general', type: 'PUBLIC' }),
          inB({ id: CHANNEL_B, name: 'general', type: 'PUBLIC' }),
        ],
        chat_messages: [
          {
            ...message(PINNED_B, CHANNEL_B, CHAPTER_B, null, 'TEXT'),
            is_pinned: true,
            pinned_at: '2026-01-02T00:00:00.000Z',
          },
          {
            ...message(PINNED, CHANNEL_A, CHAPTER_A, null, 'TEXT'),
            is_pinned: true,
            pinned_at: '2026-01-02T00:00:00.000Z',
          },
          {
            ...message(PINNED_DELETED, CHANNEL_A, CHAPTER_A, null, 'TEXT'),
            is_pinned: true,
            pinned_at: '2026-01-03T00:00:00.000Z',
            is_deleted: true,
          },
        ],
      },
      untenantedTables: ['chat_messages'],
      parentTenant: {
        chat_messages: { column: 'channel_id', table: 'chat_channels' },
      },
    });
    repo = new SupabaseChatMessageRepository(harness.client);
  });

  it('lists only pins whose message is still there', async () => {
    const pins = await repo.findPinnedByChannel(CHANNEL_A);
    expect(pins.map((pin) => pin.id)).toEqual([PINNED]);
  });

  it('counts only those toward the cap', async () => {
    await expect(repo.countPinnedByChannel(CHANNEL_A)).resolves.toBe(1);
  });
});

describe('SupabaseChatMessageRepository — findBegan', () => {
  it('dates a message by itself and a reply by its thread, and knows no other id', async () => {
    const at = (day: number) => `2026-01-0${day}T00:00:00.000Z`;
    const row = (id: string, day: number, root: string | null = null) => ({
      ...message(id, CHANNEL_A, CHAPTER_A, null, 'TEXT'),
      thread_root_id: root,
      created_at: at(day),
    });
    const harness = createTenantHarness({
      tables: {
        chat_channels: [
          inA({ id: CHANNEL_A, name: 'general', type: 'PUBLIC' }),
          inB({ id: CHANNEL_B, name: 'general', type: 'PUBLIC' }),
        ],
        chat_messages: [
          row('root', 1),
          row('reply', 5, 'root'),
          message(POLL_B, CHANNEL_B, CHAPTER_B),
        ],
      },
      untenantedTables: ['chat_messages'],
      parentTenant: {
        chat_messages: { column: 'channel_id', table: 'chat_channels' },
      },
    });
    const repo = new SupabaseChatMessageRepository(harness.client);

    await expect(repo.findBegan(['reply', 'root', 'gone'])).resolves.toEqual(
      new Map([
        ['reply', at(1)],
        ['root', at(1)],
      ]),
    );
  });
});

describe('SupabaseChatMessageRepository — findDeletedAmong (#5154)', () => {
  const LIVE = 'c0ffee00-0000-4000-8000-0000000d1e01';
  const GONE = 'c0ffee00-0000-4000-8000-0000000d1e02';
  const GONE_B = 'c0ffee00-0000-4000-8000-0000000d1e03';
  const UNKNOWN = 'c0ffee00-0000-4000-8000-0000000d1e04';
  let repo: SupabaseChatMessageRepository;

  beforeEach(() => {
    const harness = createTenantHarness({
      tables: {
        chat_channels: [
          inA({ id: CHANNEL_A, name: 'general', type: 'PUBLIC' }),
          inB({ id: CHANNEL_B, name: 'general', type: 'PUBLIC' }),
        ],
        chat_messages: [
          message(LIVE, CHANNEL_A, CHAPTER_A, null, 'TEXT'),
          {
            ...message(GONE, CHANNEL_A, CHAPTER_A, null, 'TEXT'),
            is_deleted: true,
          },
          {
            ...message(GONE_B, CHANNEL_B, CHAPTER_B, null, 'TEXT'),
            is_deleted: true,
          },
        ],
      },
      untenantedTables: ['chat_messages'],
      parentTenant: {
        chat_messages: { column: 'channel_id', table: 'chat_channels' },
      },
    });
    repo = new SupabaseChatMessageRepository(harness.client);
  });

  it('answers only the deleted ones, each with its channel', async () => {
    // The channel decides who may learn of it: the service drops channels
    // the caller can't read, another chapter's included.
    const rows = await repo.findDeletedAmong([LIVE, GONE, GONE_B, UNKNOWN]);
    expect(
      rows
        .map(({ id, channel_id }) => ({ id, channel_id }))
        .sort((a, b) => a.id.localeCompare(b.id)),
    ).toEqual([
      { id: GONE, channel_id: CHANNEL_A },
      { id: GONE_B, channel_id: CHANNEL_B },
    ]);
  });

  it('reads nothing for no ids', async () => {
    await expect(repo.findDeletedAmong([])).resolves.toEqual([]);
  });
});
