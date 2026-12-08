import { randomBytes, randomUUID } from 'node:crypto';
import { NotFoundException } from '@nestjs/common';
import { ASK_HISTORY_COPY, type AskAnswer } from '@repo/validation';
import type {
  AskConversationRow,
  AskConversationTurnRow,
} from '#domain/entities/ask-history.entity';
import type {
  AskConversationOwner,
  IAskHistoryRepository,
} from '#domain/repositories/ask-history.repository.interface';
import { openAiText, parseAiTextKeyRing } from '#domain/utils/ai-text-cipher';
import {
  AskHistoryService,
  askHistoryTurnContext,
} from './ask-history.service';

const KEY = `hist1:${randomBytes(32).toString('base64')}`;
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-08T18:00:00.000Z');
const CHAPTER = 'chapter-a';
const OTHER_CHAPTER = 'chapter-b';
const ME: AskConversationOwner = { userId: 'user-1', chapterId: CHAPTER };
const THEM: AskConversationOwner = { userId: 'user-2', chapterId: CHAPTER };

const ANSWER: AskAnswer = {
  status: 'answered',
  reason: null,
  text: 'Dues are due Friday.',
  citations: [{ source: 1, at: 19, quote: 'due Friday' }],
  sources: [
    {
      id: 's1',
      kind: 'document',
      title: 'Bylaws',
      detail: null,
      date: null,
      target: null,
    },
    {
      id: 's2',
      kind: 'chat',
      title: '#general',
      detail: null,
      date: null,
      target: null,
    },
  ],
  left_out_messages: 0,
  unverified_citations: 0,
  truncated: false,
  saved: true,
  read_chat: true,
  report_receipt: 'v1.receipt',
  contacts: [{ user_id: 'u', name: 'N', email: 'e', phone: null }],
  proposal_notes: { s: [] },
  ask_id: 'ask-1',
};

/** The repository as the database behaves, in memory. */
function memoryStore() {
  const conversations: AskConversationRow[] = [];
  const turns: AskConversationTurnRow[] = [];
  const owns = (row: AskConversationRow, owner: AskConversationOwner) =>
    row.user_id === owner.userId && row.chapter_id === owner.chapterId;
  const dropTurnsOf = (ids: Set<string>) => {
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      if (ids.has(turns[i].conversation_id)) turns.splice(i, 1);
    }
  };
  const dropWhere = (keep: (row: AskConversationRow) => boolean): number => {
    const gone = new Set(
      conversations.filter((row) => !keep(row)).map((row) => row.id),
    );
    for (let i = conversations.length - 1; i >= 0; i -= 1) {
      if (gone.has(conversations[i].id)) conversations.splice(i, 1);
    }
    dropTurnsOf(gone);
    return gone.size;
  };
  const members = new Set(['user-1:chapter-a', 'user-2:chapter-a']);
  const store: IAskHistoryRepository = {
    createConversation: async ({ owner, memberId, sealedTitle, now }) => {
      if (!members.has(`${owner.userId}:${owner.chapterId}`)) return null;
      const at = now.toISOString();
      const row: AskConversationRow = {
        id: randomUUID(),
        chapter_id: owner.chapterId,
        member_id: memberId,
        user_id: owner.userId,
        sealed_title: sealedTitle,
        created_at: at,
        updated_at: at,
        last_opened_at: at,
      };
      conversations.push(row);
      return row;
    },
    findConversation: async (id, owner, after) =>
      conversations.find(
        (row) =>
          row.id === id &&
          owns(row, owner) &&
          new Date(row.last_opened_at).getTime() > after.getTime(),
      ) ?? null,
    listConversations: async (owner, after) =>
      conversations
        .filter(
          (row) =>
            owns(row, owner) &&
            new Date(row.last_opened_at).getTime() > after.getTime(),
        )
        .sort((a, b) => b.last_opened_at.localeCompare(a.last_opened_at)),
    appendTurn: async ({ conversation, sealed, chatAuthorIds, now }) => {
      const row = conversations.find((c) => c.id === conversation.id);
      if (!row) return false;
      const position = turns.filter((t) => t.conversation_id === row.id).length;
      turns.push({
        id: randomUUID(),
        conversation_id: row.id,
        chapter_id: row.chapter_id,
        user_id: row.user_id,
        position,
        sealed,
        chat_author_ids: [...new Set(chatAuthorIds)],
        created_at: now.toISOString(),
      });
      row.updated_at = now.toISOString();
      row.last_opened_at = now.toISOString();
      return true;
    },
    listTurns: async (id) =>
      turns
        .filter((t) => t.conversation_id === id)
        .sort((a, b) => a.position - b.position),
    markOpened: async (id, now) => {
      const row = conversations.find((c) => c.id === id);
      if (row) row.last_opened_at = now.toISOString();
    },
    rename: async (id, owner, sealedTitle, now) => {
      const row = conversations.find((c) => c.id === id && owns(c, owner));
      if (!row) return false;
      row.sealed_title = sealedTitle;
      row.updated_at = now.toISOString();
      return true;
    },
    deleteConversation: async (id, owner) =>
      dropWhere((row) => !(row.id === id && owns(row, owner))) > 0,
    deleteConversations: async (owner) => dropWhere((row) => !owns(row, owner)),
    deleteConversationsByUser: async (userId) =>
      dropWhere((row) => row.user_id !== userId),
    deleteConversationsOpenedBefore: async (cutoff) =>
      dropWhere(
        (row) => new Date(row.last_opened_at).getTime() > cutoff.getTime(),
      ),
    findTurnsReadingAuthor: async (author, limit) =>
      turns.filter((t) => t.chat_author_ids.includes(author)).slice(0, limit),
    listTurnsReadingChat: async (after, limit) =>
      turns
        .filter((t) => t.chat_author_ids.length > 0)
        .sort((a, b) => a.id.localeCompare(b.id))
        .filter((t) => after === null || t.id > after)
        .slice(0, limit),
    findTurn: async (id) => turns.find((t) => t.id === id) ?? null,
    deleteTurn: async (id) => {
      const at = turns.findIndex((t) => t.id === id);
      if (at >= 0) turns.splice(at, 1);
    },
    replaceTurn: async (id, sealed, authors) => {
      const turn = turns.find((t) => t.id === id);
      if (turn) {
        turn.sealed = sealed;
        turn.chat_author_ids = [...authors];
      }
    },
  };
  /** A membership row deleted: the cascade the database runs. */
  const leave = (owner: AskConversationOwner) => {
    members.delete(`${owner.userId}:${owner.chapterId}`);
    dropWhere((row) => !owns(row, owner));
  };
  return { store, conversations, turns, leave };
}

function build() {
  const memory = memoryStore();
  let withdrawn: ((userId: string) => Promise<void>) | null = null;
  const consent = {
    onConsentWithdrawn: jest.fn((fn: (userId: string) => Promise<void>) => {
      withdrawn = fn;
    }),
    getConsentState: jest.fn(async () => ({ answer: 'yes' as 'yes' | 'no' })),
    chatAuthorsWhoSaidYes: jest.fn(
      async (_chapter: string, authors: readonly string[]) => new Set(authors),
    ),
  };
  const members = {
    findByUserAndChapter: jest.fn(async (userId: string, chapterId: string) =>
      chapterId === CHAPTER ? { id: `member-${userId}` } : null,
    ),
  };
  const service = new AskHistoryService(
    memory.store,
    members as never,
    consent as never,
  );
  service.onModuleInit();
  const saveAnswer = (
    owner: AskConversationOwner,
    over: {
      conversationId?: string | null;
      question?: string;
      authors?: string[];
      at?: Date;
    } = {},
  ) =>
    service.save({
      owner,
      conversationId: over.conversationId ?? null,
      question: over.question ?? 'When are dues due?',
      outcome: { answer: ANSWER },
      chatAuthorIds: over.authors ?? [],
      now: over.at ?? NOW,
    });
  return {
    service,
    memory,
    consent,
    members,
    saveAnswer,
    sayNo: (userId: string) => withdrawn!(userId),
  };
}

describe('AskHistoryService', () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.AI_STORED_TEXT_KEY = KEY;
  });
  afterEach(() => {
    process.env = { ...env };
  });

  describe('saving a turn', () => {
    it('starts a chat named from the question, sealed, and reads it back to its owner', async () => {
      const { service, saveAnswer, memory } = build();
      const saved = await saveAnswer(ME, {
        question: 'When are dues due this semester?',
      });
      expect(saved).toEqual({
        id: expect.any(String),
        title: 'When are dues due this semester?',
      });
      // Nothing readable in the rows.
      const row = memory.conversations[0];
      expect(row.sealed_title.startsWith('v1.')).toBe(true);
      expect(memory.turns[0].sealed).not.toContain('dues');

      const chat = await service.read(saved!.id, ME, NOW);
      expect(chat.title).toBe('When are dues due this semester?');
      expect(chat.turns).toHaveLength(1);
      expect(chat.turns[0]).toEqual(
        expect.objectContaining({
          position: 0,
          question: 'When are dues due this semester?',
          removed: false,
          card: null,
        }),
      );
      // What is live only is not kept.
      expect(chat.turns[0].answer).toEqual({
        ...ANSWER,
        saved: false,
        report_receipt: null,
        contacts: null,
        proposal_notes: null,
        ask_id: null,
      });
    });

    it('adds the next turn to the chat it names, in order', async () => {
      const { service, saveAnswer } = build();
      const first = await saveAnswer(ME, { question: 'First?' });
      const second = await saveAnswer(ME, {
        conversationId: first!.id,
        question: 'Second?',
      });
      expect(second).toEqual({ id: first!.id, title: 'First?' });
      const chat = await service.read(first!.id, ME, NOW);
      expect(chat.turns.map((turn) => turn.question)).toEqual([
        'First?',
        'Second?',
      ]);
    });

    it('saves a card by its suggestion id', async () => {
      const { service } = build();
      const saved = await service.save({
        owner: ME,
        conversationId: null,
        question: 'Make a task',
        outcome: { card: { status: 'proposed', suggestion_id: 'sg-1' } },
        chatAuthorIds: [],
        now: NOW,
      });
      const chat = await service.read(saved!.id, ME, NOW);
      expect(chat.turns[0]).toEqual(
        expect.objectContaining({
          answer: null,
          card: { status: 'proposed', suggestion_id: 'sg-1' },
        }),
      );
    });

    it('starts a new chat when the one named is not the asker’s', async () => {
      const { saveAnswer } = build();
      const theirs = await saveAnswer(THEM);
      const mine = await saveAnswer(ME, { conversationId: theirs!.id });
      expect(mine!.id).not.toBe(theirs!.id);
    });

    it('saves nothing without a key, and never in the clear', async () => {
      delete process.env.AI_STORED_TEXT_KEY;
      const { saveAnswer, memory } = build();
      expect(await saveAnswer(ME)).toBeNull();
      expect(memory.conversations).toHaveLength(0);
    });

    it('saves nothing for someone who is not a member', async () => {
      const { saveAnswer, memory } = build();
      expect(
        await saveAnswer({ userId: 'user-1', chapterId: OTHER_CHAPTER }),
      ).toBeNull();
      expect(memory.conversations).toHaveLength(0);
    });

    it('lets a No that arrives while the answer is written win', async () => {
      const { saveAnswer, consent, memory } = build();
      consent.getConsentState.mockResolvedValueOnce({ answer: 'no' });
      expect(await saveAnswer(ME)).toBeNull();
      expect(memory.conversations).toHaveLength(0);
      expect(memory.turns).toHaveLength(0);
    });

    it('starts a new chat when the one named no longer opens (its key retired)', async () => {
      const { saveAnswer, memory } = build();
      const first = await saveAnswer(ME);
      memory.conversations[0].sealed_title = 'v1.gone.n.t.c';
      const next = await saveAnswer(ME, { conversationId: first!.id });
      expect(next).not.toBeNull();
      expect(next!.id).not.toBe(first!.id);
    });

    it('takes out an author who said No while the answer was written', async () => {
      const { saveAnswer, consent, service } = build();
      consent.chatAuthorsWhoSaidYes.mockImplementation(
        async (_chapter: string, authors: readonly string[]) =>
          new Set(authors.filter((author) => author !== 'user-2')),
      );
      const saved = await saveAnswer(ME, { authors: ['user-2', 'user-3'] });
      const chat = await service.read(saved!.id, ME, NOW);
      expect(chat.turns[0].removed).toBe(true);
    });

    it('never throws: a save that fails is reported and the turn goes on', async () => {
      const { service, memory } = build();
      memory.store.appendTurn = async () => {
        throw new Error('database is down');
      };
      await expect(
        service.save({
          owner: ME,
          conversationId: null,
          question: 'Q',
          outcome: { answer: ANSWER },
          chatAuthorIds: [],
          now: NOW,
        }),
      ).resolves.toBeNull();
    });
  });

  describe('only its owner', () => {
    it('lists and opens only the caller’s own chats in the chapter', async () => {
      const { service, saveAnswer } = build();
      const mine = await saveAnswer(ME, { question: 'Mine' });
      const theirs = await saveAnswer(THEM, { question: 'Theirs' });
      expect((await service.list(ME, NOW)).map((c) => c.title)).toEqual([
        'Mine',
      ]);
      await expect(service.read(theirs!.id, ME, NOW)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(
        service.rename(theirs!.id, ME, 'Taken', NOW),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.remove(theirs!.id, ME)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(
        await service.list({ userId: 'user-1', chapterId: OTHER_CHAPTER }, NOW),
      ).toEqual([]);
      expect((await service.read(mine!.id, ME, NOW)).title).toBe('Mine');
    });
  });

  describe('90 days after it was last opened', () => {
    const at = (ms: number) => new Date(NOW.getTime() + ms);

    it('a chat opened 89 days 23 hours ago still opens, and the sweep keeps it', async () => {
      const { service, saveAnswer } = build();
      const saved = await saveAnswer(ME);
      const later = at(90 * DAY - 60 * 60 * 1000);
      expect((await service.sweep(later)).deleted).toBe(0);
      expect((await service.read(saved!.id, ME, later)).turns).toHaveLength(1);
    });

    it('a chat at exactly 90 days is gone to reads, and the sweep deletes it', async () => {
      const { service, saveAnswer, memory } = build();
      const saved = await saveAnswer(ME);
      const later = at(90 * DAY);
      expect(await service.list(ME, later)).toEqual([]);
      await expect(service.read(saved!.id, ME, later)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect((await service.sweep(later)).deleted).toBe(1);
      expect(memory.conversations).toHaveLength(0);
      expect(memory.turns).toHaveLength(0);
    });

    it('opening a chat restarts its 90 days', async () => {
      const { service, saveAnswer } = build();
      const saved = await saveAnswer(ME);
      await service.read(saved!.id, ME, at(60 * DAY));
      const later = at(120 * DAY);
      expect((await service.sweep(later)).deleted).toBe(0);
      expect((await service.read(saved!.id, ME, later)).turns).toHaveLength(1);
    });

    it('asking in a chat restarts its 90 days', async () => {
      const { service, saveAnswer } = build();
      const saved = await saveAnswer(ME);
      await saveAnswer(ME, { conversationId: saved!.id, at: at(60 * DAY) });
      expect((await service.sweep(at(120 * DAY))).deleted).toBe(0);
    });
  });

  describe('renaming', () => {
    it('renames the chat, on one line', async () => {
      const { service, saveAnswer } = build();
      const saved = await saveAnswer(ME);
      const renamed = await service.rename(saved!.id, ME, '  Dues\n  ', NOW);
      expect(renamed.title).toBe('Dues');
      expect((await service.list(ME, NOW))[0].title).toBe('Dues');
    });
  });

  describe('each way a chat goes', () => {
    it('the member deletes one', async () => {
      const { service, saveAnswer, memory } = build();
      const one = await saveAnswer(ME, { question: 'One' });
      await saveAnswer(ME, { question: 'Two' });
      await service.remove(one!.id, ME);
      expect((await service.list(ME, NOW)).map((c) => c.title)).toEqual([
        'Two',
      ]);
      expect(memory.turns).toHaveLength(1);
    });

    it('the member deletes all of them in the chapter, and nobody else’s', async () => {
      const { service, saveAnswer } = build();
      await saveAnswer(ME);
      await saveAnswer(ME);
      await saveAnswer(THEM);
      expect(await service.removeAll(ME)).toBe(2);
      expect(await service.list(ME, NOW)).toEqual([]);
      expect(await service.list(THEM, NOW)).toHaveLength(1);
    });

    it('a No on the AI sheet deletes every chat the member has, in every chapter', async () => {
      const { saveAnswer, sayNo, memory, service } = build();
      await saveAnswer(ME);
      await saveAnswer(THEM);
      memory.conversations.push({
        ...memory.conversations[0],
        id: 'elsewhere',
        chapter_id: OTHER_CHAPTER,
      });
      await sayNo('user-1');
      expect(
        memory.conversations.filter((row) => row.user_id === 'user-1'),
      ).toEqual([]);
      expect(await service.list(THEM, NOW)).toHaveLength(1);
      // Safe to run twice.
      await sayNo('user-1');
    });

    it('leaving the chapter, or deleting the account (which removes the membership), takes them with it', async () => {
      const { saveAnswer, memory, service } = build();
      await saveAnswer(ME);
      await saveAnswer(THEM);
      memory.leave(ME);
      expect(await service.list(ME, NOW)).toEqual([]);
      expect(await service.list(THEM, NOW)).toHaveLength(1);
    });
  });

  describe('a member who stops sharing chat with AI', () => {
    const opened = (sealed: string, userId: string) =>
      JSON.parse(
        openAiText(
          parseAiTextKeyRing(KEY),
          sealed,
          askHistoryTurnContext(userId),
        ),
      );

    it('has their words taken out of other members’ answers at once on their No', async () => {
      const { saveAnswer, sayNo, service } = build();
      const read = await saveAnswer(ME, { authors: ['user-2', 'user-3'] });
      const untouched = await saveAnswer(ME, { authors: ['user-3'] });
      await sayNo('user-2');

      const chat = await service.read(read!.id, ME, NOW);
      expect(chat.turns[0].question).toBe('When are dues due?');
      expect(chat.turns[0].removed).toBe(true);
      expect(chat.turns[0].answer).toEqual(
        expect.objectContaining({ text: '', citations: [] }),
      );
      // The chat chip goes; the document's stays.
      expect(chat.turns[0].answer!.sources.map((s) => s.kind)).toEqual([
        'document',
      ]);
      expect(ASK_HISTORY_COPY.removedAnswer).toMatch(/no longer available/);

      const other = await service.read(untouched!.id, ME, NOW);
      expect(other.turns[0].removed).toBe(false);
    });

    it('clears the turn’s authors, so nothing of anyone’s messages is left', async () => {
      const { saveAnswer, sayNo, memory } = build();
      await saveAnswer(ME, { authors: ['user-2', 'user-3'] });
      await sayNo('user-2');
      expect(memory.turns[0].chat_author_ids).toEqual([]);
      expect(opened(memory.turns[0].sealed, 'user-1').answer.text).toBe('');
    });

    it('is caught by the sweep for every other change (a new sheet, a deleted account)', async () => {
      const { saveAnswer, consent, service } = build();
      const read = await saveAnswer(ME, { authors: ['user-2', 'user-3'] });
      const kept = await saveAnswer(ME, { authors: ['user-3'] });
      consent.chatAuthorsWhoSaidYes.mockImplementation(
        async (_chapter: string, authors: readonly string[]) =>
          new Set(authors.filter((author) => author !== 'user-2')),
      );
      expect((await service.sweep(NOW)).takenOut).toBe(1);
      expect((await service.read(read!.id, ME, NOW)).turns[0].removed).toBe(
        true,
      );
      expect((await service.read(kept!.id, ME, NOW)).turns[0].removed).toBe(
        false,
      );
      // Taken out once: the turn no longer holds anyone.
      expect((await service.sweep(NOW)).takenOut).toBe(0);
    });

    it('leaves a turn alone on a server with no key, rather than deleting it', async () => {
      const { saveAnswer, service, memory } = build();
      await saveAnswer(ME, { authors: ['user-2'] });
      delete process.env.AI_STORED_TEXT_KEY;
      await service.sweep(NOW);
      expect(memory.turns).toHaveLength(1);
      expect(memory.turns[0].chat_author_ids).toEqual(['user-2']);
    });

    it('takes out every turn that read the author, past one page', async () => {
      const { saveAnswer, sayNo, memory } = build();
      const first = await saveAnswer(ME, { authors: ['user-2'] });
      for (let i = 0; i < 501; i += 1) {
        await saveAnswer(ME, {
          conversationId: first!.id,
          authors: ['user-2'],
        });
      }
      await sayNo('user-2');
      expect(
        memory.turns.filter((turn) => turn.chat_author_ids.length > 0),
      ).toEqual([]);
    });

    it('deletes a turn whose text can no longer be opened, since it cannot be edited', async () => {
      const { saveAnswer, sayNo, memory } = build();
      await saveAnswer(ME, { authors: ['user-2'] });
      memory.turns[0].sealed = 'v1.gone.n.t.c';
      await sayNo('user-2');
      expect(memory.turns).toHaveLength(0);
    });
  });
});
