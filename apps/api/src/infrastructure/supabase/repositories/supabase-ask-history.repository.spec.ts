import { SupabaseAskHistoryRepository } from './supabase-ask-history.repository';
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
 * Tenant scope for Ask History (#7363). The same member owns a chat in each
 * chapter, so a read or write that drops the chapter predicate reaches the
 * other chapter's chat.
 *
 * Three calls cross chapters on purpose and are pinned as such below: a No
 * on the AI sheet deletes the person's chats everywhere, the sweep deletes
 * whatever has gone 90 days unopened wherever it is, and an author who stops
 * sharing chat is taken out of every turn that read them. The by-id calls on
 * one chat (`listTurns`, `markOpened`, `findTurn`, `replaceTurn`,
 * `deleteTurn`) run only after an owner-and-chapter-scoped
 * `findConversation`, or from the sweep; `AskHistoryService` is where that
 * order is held.
 */

const OPENED = '2026-12-08T10:00:00.000Z';
const OWNER_A = { userId: USER_SHARED, chapterId: CHAPTER_A };

const seed = () => ({
  ai_ask_conversations: [
    inA({
      id: 'chat-a',
      member_id: 'member',
      user_id: USER_SHARED,
      sealed_title: 'v1.k.n.t.c',
      created_at: OPENED,
      updated_at: OPENED,
      last_opened_at: OPENED,
    }),
    inB({
      id: 'chat-b',
      member_id: 'member',
      user_id: USER_SHARED,
      sealed_title: 'v1.k.n.t.c',
      created_at: OPENED,
      updated_at: OPENED,
      last_opened_at: OPENED,
    }),
  ],
  ai_suggestions: [
    { id: 'sg-a', chapter_id: CHAPTER_A, kind: 'task', status: 'accepted' },
    { id: 'sg-b', chapter_id: CHAPTER_B, kind: 'task', status: 'accepted' },
  ],
  ai_ask_conversation_turns: [
    inA({
      id: 'turn-a',
      conversation_id: 'chat',
      user_id: USER_SHARED,
      position: 0,
      sealed: 'v1.k.n.t.c',
      chat_author_ids: ['author'],
      created_at: OPENED,
    }),
    inB({
      id: 'turn-b',
      conversation_id: 'chat',
      user_id: USER_SHARED,
      position: 0,
      sealed: 'v1.k.n.t.c',
      chat_author_ids: ['author'],
      created_at: OPENED,
    }),
  ],
});

describe('SupabaseAskHistoryRepository — tenant scope', () => {
  let harness: TenantHarness;
  let repo: SupabaseAskHistoryRepository;
  const before = new Date('2026-09-01T00:00:00.000Z');

  beforeEach(() => {
    harness = createTenantHarness({ tables: seed() });
    repo = new SupabaseAskHistoryRepository(harness.client);
  });

  it('findConversation reads only the owner’s chat in the chapter', async () => {
    const found = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.findConversation('chat-a', OWNER_A, before),
    );
    expect(found).toEqual(expect.objectContaining({ chapter_id: CHAPTER_A }));
    await expect(
      repo.findConversation('chat-b', OWNER_A, before),
    ).resolves.toBeNull();
  });

  it('treats a chat last opened exactly at the cutoff as gone', async () => {
    const cutoff = new Date(OPENED);
    await expect(
      repo.findConversation('chat-a', OWNER_A, cutoff),
    ).resolves.toBeNull();
    await expect(repo.listConversations(OWNER_A, cutoff)).resolves.toEqual([]);
  });

  it('listConversations lists only the chapter’s chats', async () => {
    const listed = await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.listConversations(OWNER_A, before),
    );
    expect(listed.map((row) => row.id)).toEqual(['chat-a']);
  });

  it('listConversations lists every chat past the server’s row cap, the last opened first (#8548)', async () => {
    const at = (minute: number) =>
      new Date(Date.parse(OPENED) + minute * 60_000).toISOString();
    const chat = (i: number) => ({
      member_id: 'member',
      user_id: USER_SHARED,
      sealed_title: 'v1.k.n.t.c',
      created_at: OPENED,
      // The newest question sits in the chat opened longest ago.
      updated_at: at(-i),
      last_opened_at: at(i),
    });
    const five = [0, 1, 2, 3, 4];
    const capped = createTenantHarness({
      tables: {
        ...seed(),
        ai_ask_conversations: [
          ...five.map((i) => inA({ id: `chat-${i}`, ...chat(i) })),
          ...five.map((i) => inB({ id: `other-${i}`, ...chat(i) })),
        ],
      },
      maxRows: 2,
    });
    const listed = await new SupabaseAskHistoryRepository(
      capped.client,
    ).listConversations(OWNER_A, before);
    expect(listed.map((row) => row.id)).toEqual([
      'chat-4',
      'chat-3',
      'chat-2',
      'chat-1',
      'chat-0',
    ]);
  });

  it('rename renames only the chapter’s chat', async () => {
    await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.rename('chat-a', OWNER_A, 'v1.k.n.t.renamed'),
    );
    // Its place in the member's list is by `updated_at`, which stays.
    expect(
      harness.rows('ai_ask_conversations').find((row) => row.id === 'chat-a'),
    ).toEqual(
      expect.objectContaining({
        sealed_title: 'v1.k.n.t.renamed',
        updated_at: OPENED,
      }),
    );
    await expect(
      repo.rename('chat-b', OWNER_A, 'v1.k.n.t.renamed'),
    ).resolves.toBe(false);
  });

  it('deleteConversation and deleteConversations delete only in the chapter', async () => {
    await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.deleteConversation('chat-a', OWNER_A),
    );
    await harness.expectTenantScoped(CHAPTER_A, () =>
      repo.deleteConversations(OWNER_A),
    );
    expect(
      harness.rows('ai_ask_conversations').map((row) => row.chapter_id),
    ).toEqual([CHAPTER_B]);
  });

  it('createConversation writes the chat under the chapter it was given', async () => {
    const created = await repo.createConversation({
      owner: OWNER_A,
      memberId: 'member',
      sealedTitle: 'v1.k.n.t.new',
      now: new Date(OPENED),
    });
    expect(created).toEqual(
      expect.objectContaining({ chapter_id: CHAPTER_A, user_id: USER_SHARED }),
    );
  });

  it('appendTurn writes the turn under its chat’s chapter', async () => {
    await expect(
      repo.appendTurn({
        conversation: {
          id: 'chat-a',
          chapter_id: CHAPTER_A,
          user_id: USER_SHARED,
        },
        sealed: 'v1.k.n.t.next',
        chatAuthorIds: [],
        suggestionIds: ['sg-1', 'sg-1'],
        now: new Date(OPENED),
      }),
    ).resolves.toBe(true);
    expect(
      harness
        .rows('ai_ask_conversation_turns')
        .filter((row) => row.conversation_id === 'chat-a'),
    ).toEqual([
      expect.objectContaining({
        chapter_id: CHAPTER_A,
        position: 0,
        suggestion_ids: ['sg-1'],
      }),
    ]);
  });

  it('findSuggestionOutcomes reads only the chapter’s suggestions', async () => {
    await expect(
      repo.findSuggestionOutcomes(CHAPTER_A, ['sg-a', 'sg-b']),
    ).resolves.toEqual([
      expect.objectContaining({ id: 'sg-a', kind: 'task', status: 'accepted' }),
    ]);
  });

  it('deleteConversationsByUser deletes the person’s chats in every chapter', async () => {
    await expect(repo.deleteConversationsByUser(USER_SHARED)).resolves.toBe(2);
    expect(harness.rows('ai_ask_conversations')).toHaveLength(0);
  });

  it('deleteConversationsOpenedBefore deletes every chat past the cutoff, wherever it is', async () => {
    await expect(repo.deleteConversationsOpenedBefore(before)).resolves.toBe(0);
    await expect(
      repo.deleteConversationsOpenedBefore(new Date(OPENED)),
    ).resolves.toBe(2);
  });

  it('findTurnsReadingAuthor finds the author’s turns in every chapter', async () => {
    const turns = await repo.findTurnsReadingAuthor('author', 100);
    expect(turns.map((turn) => turn.chapter_id).sort()).toEqual(
      [CHAPTER_A, CHAPTER_B].sort(),
    );
  });
});
