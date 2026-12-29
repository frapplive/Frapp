import { randomBytes, randomUUID } from 'node:crypto';
import {
  ASK_THREADS_COPY,
  type AskAnswer,
  type AskAttachedShown,
} from '@repo/validation';
import type {
  AskConversationRow,
  AskConversationTurnRow,
} from '#domain/entities/ask-history.entity';
import type {
  AskConversationOwner,
  IAskHistoryRepository,
} from '#domain/repositories/ask-history.repository.interface';
import {
  openAiText,
  parseAiTextKeyRing,
  sealAiText,
} from '#domain/utils/ai-text-cipher';
import { AskHistoryAccessService } from './ask-history-access.service';
import { AskPhotosService } from './ask-photos.service';
import type { AskHistoryRead } from './ask-history-reads';
import {
  AskHistoryService,
  askHistoryTurnContext,
  type AskHistoryTurnRecord,
} from './ask-history.service';
import { NotFoundError } from '#domain/errors/domain-error';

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
  const suggestions: {
    id: string;
    chapter_id: string;
    kind: string;
    status: string;
  }[] = [];
  const owns = (row: AskConversationRow, owner: AskConversationOwner) =>
    row.user_id === owner.userId && row.chapter_id === owner.chapterId;
  /** `ai_ask_photos`: path to the chat that keeps it. */
  const photos = new Map<
    string,
    { conversationId: string; owner: AskConversationOwner }
  >();
  const dropTurnsOf = (ids: Set<string>) => {
    for (let i = turns.length - 1; i >= 0; i -= 1) {
      if (ids.has(turns[i].conversation_id)) turns.splice(i, 1);
    }
    // The photos' rows cascade with their chat.
    for (const [path, row] of photos) {
      if (ids.has(row.conversationId)) photos.delete(path);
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
    appendTurn: async ({
      conversation,
      sealed,
      chatAuthorIds,
      suggestionIds,
      now,
    }) => {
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
        suggestion_ids: [...new Set(suggestionIds)],
        created_at: now.toISOString(),
      });
      row.updated_at = now.toISOString();
      row.last_opened_at = now.toISOString();
      return true;
    },
    tallyConversations: async (ids) => {
      const tallies = new Map<
        string,
        { questions: number; suggestionIds: string[] }
      >();
      for (const turn of turns) {
        if (!ids.includes(turn.conversation_id)) continue;
        const tally = tallies.get(turn.conversation_id) ?? {
          questions: 0,
          suggestionIds: [],
        };
        tally.questions += 1;
        tally.suggestionIds.push(...turn.suggestion_ids);
        tallies.set(turn.conversation_id, tally);
      }
      return tallies;
    },
    findSuggestionOutcomes: async (chapterId, ids) =>
      suggestions.filter(
        (row) => row.chapter_id === chapterId && ids.includes(row.id),
      ),
    listTurns: async (id) =>
      turns
        .filter((t) => t.conversation_id === id)
        .sort((a, b) => a.position - b.position),
    markOpened: async (id, now) => {
      const row = conversations.find((c) => c.id === id);
      if (row) row.last_opened_at = now.toISOString();
    },
    rename: async (id, owner, sealedTitle) => {
      const row = conversations.find((c) => c.id === id && owns(c, owner));
      if (!row) return false;
      row.sealed_title = sealedTitle;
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
    keepPhotos: async (rows) => {
      for (const row of rows) {
        if (!photos.has(row.storagePath)) {
          photos.set(row.storagePath, {
            conversationId: row.conversationId,
            owner: row.owner,
          });
        }
      }
    },
    photoPathsOf: async (filter) =>
      [...photos]
        .filter(([, row]) =>
          'userId' in filter
            ? row.owner.userId === filter.userId
            : row.owner.userId === filter.owner.userId &&
              row.owner.chapterId === filter.owner.chapterId &&
              (!('conversationId' in filter) ||
                row.conversationId === filter.conversationId),
        )
        .map(([path]) => path),
    photoPathsStillKept: async (paths) =>
      paths.filter((path) => photos.has(path)),
  };
  /** A membership row deleted: the cascade the database runs. */
  const leave = (owner: AskConversationOwner) => {
    members.delete(`${owner.userId}:${owner.chapterId}`);
    dropWhere((row) => !owns(row, owner));
  };
  return { store, conversations, turns, suggestions, photos, leave };
}

/** The `ask-photos` bucket, in memory: path to when it was stored. */
function memoryBucket() {
  const objects = new Map<string, Date>();
  const storage = {
    getSignedDownloadUrls: jest.fn(async (_bucket: string, paths: string[]) =>
      Object.fromEntries(
        paths
          .filter((path) => objects.has(path))
          .map((p) => [p, `signed:${p}`]),
      ),
    ),
    deleteFiles: jest.fn(async (_bucket: string, paths: string[]) => {
      for (const path of paths) objects.delete(path);
    }),
    listFolders: jest.fn(async (_bucket: string, prefix: string) => [
      ...new Set(
        [...objects.keys()]
          .filter((path) => prefix === '' || path.startsWith(`${prefix}/`))
          .map((path) => path.split('/')[prefix === '' ? 0 : 1]),
      ),
    ]),
    listObjects: jest.fn(async (_bucket: string, prefix: string) =>
      [...objects]
        .filter(([path]) => path.startsWith(`${prefix}/`))
        .map(([path, createdAt]) => ({ path, createdAt })),
    ),
  };
  return { objects, storage };
}

/**
 * What the owner can open now, as the real access check reads it through
 * its lookups. Every id below starts open; a test takes one away.
 */
function accessWorld() {
  const world = {
    channels: new Set(['ch-general', 'ch-exec']),
    messages: new Map<
      string,
      { channel_id: string; is_deleted: boolean; thread_root_id?: string }
    >([
      ['m-1', { channel_id: 'ch-general', is_deleted: false }],
      ['m-exec', { channel_id: 'ch-exec', is_deleted: false }],
    ]),
    documents: new Set(['doc-1', 'doc-private']),
    // Minutes by `MeetingService.readableAmong`'s rule: a draft its author
    // may read is among them.
    minutes: new Set(['mtg-1', 'mtg-draft']),
    events: new Set(['ev-1']),
    tasks: new Map([
      ['task-mine', 'user-1'],
      ['task-theirs', 'user-2'],
      ['task-followed', 'user-2'],
    ]),
    /** The follow entries the owner is in now (#5473). */
    follows: ['role:treasurer'] as string[],
    backwork: new Set(['bw-1']),
    permissions: new Set([
      'members:view',
      'events:update',
      'tasks:manage',
      'backwork:upload',
    ]),
    blocked: new Set<string>(),
    /** Lookups that throw, as a database that is down does. */
    down: new Set<string>(),
  };
  const fail = (what: string) => {
    if (world.down.has(what)) throw new Error(`${what} is down`);
  };
  const channels = {
    filterAccessibleChannelIds: jest.fn(
      async (_chapter: string, _user: string, ids: string[]) => {
        fail('channels');
        return new Set(ids.filter((id) => world.channels.has(id)));
      },
    ),
  };
  // As `locateMessages` does: a deleted message, or one gone, finds nothing.
  const messages = {
    locateMessages: jest.fn(
      async (input: { chapterId: string; messageIds: readonly string[] }) => {
        fail('messages');
        return new Map(
          input.messageIds.flatMap((id) => {
            const row = world.messages.get(id);
            return row && !row.is_deleted
              ? [
                  [
                    id,
                    {
                      channel_id: row.channel_id,
                      created_at: NOW.toISOString(),
                      thread_root_id: row.thread_root_id ?? null,
                    },
                  ] as const,
                ]
              : [];
          }),
        );
      },
    ),
  };
  const blocks = {
    findBlockedUserIds: jest.fn(async () => {
      fail('blocks');
      return [...world.blocked];
    }),
  };
  const corpus = {
    readableAmong: jest.fn(
      async (
        _chapter: string,
        _user: string,
        type: string,
        ids: readonly string[],
      ) => {
        fail(type);
        expect(type).toBe('chapter_document');
        return new Set(ids.filter((id) => world.documents.has(id)));
      },
    ),
  };
  const meetings = {
    readableAmong: jest.fn(
      async (_chapter: string, _user: string, ids: readonly string[]) => {
        fail('meeting_minutes');
        return new Set(ids.filter((id) => world.minutes.has(id)));
      },
    ),
  };
  const events = {
    findVisibleByIds: jest.fn(async (ids: readonly string[]) => {
      fail('events');
      return ids.filter((id) => world.events.has(id)).map((id) => ({ id }));
    }),
  };
  const tasks = {
    findById: jest.fn(async (id: string) => {
      fail('tasks');
      const assignee = world.tasks.get(id);
      if (!assignee) throw new NotFoundError('Task not found');
      return {
        id,
        assignee_id: assignee,
        followed_by: id === 'task-followed' ? 'role:treasurer' : null,
      };
    }),
    followEntriesOf: jest.fn(async () => world.follows),
  };
  const backwork = {
    findByIds: jest.fn(async (ids: string[]) => {
      fail('backwork');
      return ids.filter((id) => world.backwork.has(id)).map((id) => ({ id }));
    }),
  };
  const rbac = {
    getEffectivePermissions: jest.fn(async () => {
      fail('permissions');
      return [...world.permissions];
    }),
  };
  const spec = (name: string, permission: string, module: string | null) =>
    ({ name, permission, module, effect: 'read', description: '' }) as never;
  const access = new AskHistoryAccessService(
    channels as never,
    messages,
    blocks,
    corpus as never,
    meetings as never,
    events as never,
    tasks as never,
    tasks as never,
    backwork as never,
    rbac as never,
    [
      spec('roster', 'members:view', null),
      spec('points_standings', 'members:view', 'points'),
      spec('event_attendance', 'events:update', 'events'),
      spec('chapter_tasks', 'tasks:manage', 'tasks'),
      spec('find_backwork', 'backwork:upload', 'backwork'),
    ],
  );
  return {
    world,
    access,
    lookups: { channels, messages, corpus, meetings, rbac },
  };
}

function build() {
  const memory = memoryStore();
  const access = accessWorld();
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
  const bucket = memoryBucket();
  const service = new AskHistoryService(
    memory.store,
    members as never,
    consent as never,
    access.access,
    new AskPhotosService(bucket.storage as never, memory.store),
  );
  service.onModuleInit();
  const saveAnswer = (
    owner: AskConversationOwner,
    over: {
      conversationId?: string | null;
      question?: string;
      authors?: string[];
      reads?: AskHistoryRead[];
      leansOn?: boolean;
      answer?: AskAnswer;
      at?: Date;
      attached?: AskAttachedShown[];
      photos?: string[];
    } = {},
  ) =>
    service.save({
      owner,
      conversationId: over.conversationId ?? null,
      question: over.question ?? 'When are dues due?',
      outcome: { answer: over.answer ?? ANSWER },
      chatAuthorIds: over.authors ?? [],
      reads: over.reads ?? [],
      ...(over.attached ? { attached: over.attached } : {}),
      ...(over.photos ? { photos: over.photos } : {}),
      leansOn: over.leansOn,
      now: over.at ?? NOW,
    });
  return {
    service,
    memory,
    consent,
    members,
    world: access.world,
    lookups: access.lookups,
    saveAnswer,
    bucket,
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

      const chat = await service.read(saved!.id, ME, NOW, null);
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

    // Paul, 2026-12-19: what the field's + attached shows with the question.
    it('keeps the records attached to the question, sealed, with the turn', async () => {
      const { service, saveAnswer, memory } = build();
      const attached: AskAttachedShown[] = [
        {
          kind: 'event',
          id: '22222222-2222-4222-8222-222222222222',
          name: 'Winter formal',
        },
      ];
      const saved = await saveAnswer(ME, { attached });
      expect(memory.turns[0].sealed).not.toContain('Winter formal');
      const chat = await service.read(saved!.id, ME, NOW, null);
      expect(chat.turns[0].attached).toEqual(attached);
    });

    it('adds the next turn to the chat it names, in order', async () => {
      const { service, saveAnswer } = build();
      const first = await saveAnswer(ME, { question: 'First?' });
      const second = await saveAnswer(ME, {
        conversationId: first!.id,
        question: 'Second?',
      });
      expect(second).toEqual({ id: first!.id, title: 'First?' });
      const chat = await service.read(first!.id, ME, NOW, null);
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
        reads: [],
        now: NOW,
      });
      const chat = await service.read(saved!.id, ME, NOW, null);
      expect(chat.turns[0]).toEqual(
        expect.objectContaining({
          answer: null,
          card: { status: 'proposed', suggestion_id: 'sg-1' },
        }),
      );
    });

    it('keeps the ids of the card it ended in, and of the cards its answer came with', async () => {
      const { service, memory } = build();
      await service.save({
        owner: ME,
        conversationId: null,
        question: 'Make a task',
        outcome: { card: { status: 'proposed', suggestion_id: 'sg-1' } },
        chatAuthorIds: [],
        reads: [],
        now: NOW,
      });
      await service.save({
        owner: ME,
        conversationId: null,
        question: 'Plan the formal',
        outcome: { answer: { ...ANSWER, proposals: ['sg-2', 'sg-3'] } },
        chatAuthorIds: [],
        reads: [],
        now: NOW,
      });
      await service.save({
        owner: ME,
        conversationId: null,
        question: 'Which event?',
        outcome: { card: { status: 'needs_event', suggestion_id: null } },
        chatAuthorIds: [],
        reads: [],
        now: NOW,
      });
      expect(memory.turns.map((turn) => turn.suggestion_ids)).toEqual([
        ['sg-1'],
        ['sg-2', 'sg-3'],
        [],
      ]);
      // Ids only: the sealed text is where the words are.
      expect(memory.turns[0].sealed).not.toContain('Make a task');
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
      const chat = await service.read(saved!.id, ME, NOW, null);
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
          reads: [],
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
      await expect(
        service.read(theirs!.id, ME, NOW, null),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(
        service.rename(theirs!.id, ME, 'Taken', NOW),
      ).rejects.toBeInstanceOf(NotFoundError);
      await expect(service.remove(theirs!.id, ME)).rejects.toBeInstanceOf(
        NotFoundError,
      );
      expect(
        await service.list({ userId: 'user-1', chapterId: OTHER_CHAPTER }, NOW),
      ).toEqual([]);
      expect((await service.read(mine!.id, ME, NOW, null)).title).toBe('Mine');
    });
  });

  describe('the list (#7369)', () => {
    it('counts each chat’s questions and names what its cards made, read live', async () => {
      const { service, saveAnswer, memory } = build();
      const plain = await saveAnswer(ME, { question: 'Dues?' });
      await saveAnswer(ME, { conversationId: plain!.id, question: 'When?' });
      const made = await service.save({
        owner: ME,
        conversationId: null,
        question: 'Make things',
        outcome: {
          answer: { ...ANSWER, proposals: ['task-ok', 'pts-ok', 'ev-no'] },
        },
        chatAuthorIds: [],
        reads: [],
        now: NOW,
      });
      await service.save({
        owner: ME,
        conversationId: made!.id,
        question: 'And an event',
        outcome: { card: { status: 'proposed', suggestion_id: 'new-ev' } },
        chatAuthorIds: [],
        reads: [],
        now: NOW,
      });
      memory.suggestions.push(
        {
          id: 'task-ok',
          chapter_id: CHAPTER,
          kind: 'task',
          status: 'accepted',
        },
        {
          id: 'pts-ok',
          chapter_id: CHAPTER,
          kind: 'points',
          status: 'accepted',
        },
        // Dismissed: made nothing.
        {
          id: 'ev-no',
          chapter_id: CHAPTER,
          kind: 'event',
          status: 'dismissed',
        },
        {
          id: 'new-ev',
          chapter_id: CHAPTER,
          kind: 'new_event',
          status: 'accepted',
        },
      );
      const list = await service.list(ME, NOW);
      const byId = new Map(list.map((row) => [row.id, row]));
      expect(byId.get(plain!.id)).toEqual(
        expect.objectContaining({ questions: 2, made: [] }),
      );
      // In the board's order, whatever order they were made in.
      expect(byId.get(made!.id)).toEqual(
        expect.objectContaining({
          questions: 2,
          made: ['event', 'task', 'points'],
        }),
      );
    });

    it('shows nothing made for a card still waiting, dismissed or expired, or one in another chapter', async () => {
      const { service, memory } = build();
      const chat = await service.save({
        owner: ME,
        conversationId: null,
        question: 'Make a task',
        outcome: { card: { status: 'proposed', suggestion_id: 'sg-1' } },
        chatAuthorIds: [],
        reads: [],
        now: NOW,
      });
      memory.suggestions.push({
        id: 'sg-1',
        chapter_id: OTHER_CHAPTER,
        kind: 'task',
        status: 'accepted',
      });
      expect((await service.list(ME, NOW))[0]).toEqual(
        expect.objectContaining({ id: chat!.id, questions: 1, made: [] }),
      );
      memory.suggestions.splice(0);
      for (const status of ['pending', 'accepting', 'dismissed', 'expired']) {
        memory.suggestions.splice(0);
        memory.suggestions.push({
          id: 'sg-1',
          chapter_id: CHAPTER,
          kind: 'task',
          status,
        });
        expect((await service.list(ME, NOW))[0].made).toEqual([]);
      }
    });

    it('a deleted chat takes its turns’ card ids with it', async () => {
      const { service, memory } = build();
      const chat = await service.save({
        owner: ME,
        conversationId: null,
        question: 'Make a task',
        outcome: { card: { status: 'proposed', suggestion_id: 'sg-1' } },
        chatAuthorIds: [],
        reads: [],
        now: NOW,
      });
      await service.remove(chat!.id, ME);
      expect(memory.turns).toEqual([]);
    });
  });

  describe('90 days after it was last opened', () => {
    const at = (ms: number) => new Date(NOW.getTime() + ms);

    it('a chat opened 89 days 23 hours ago still opens, and the sweep keeps it', async () => {
      const { service, saveAnswer } = build();
      const saved = await saveAnswer(ME);
      const later = at(90 * DAY - 60 * 60 * 1000);
      expect((await service.sweep(later)).deleted).toBe(0);
      expect(
        (await service.read(saved!.id, ME, later, null)).turns,
      ).toHaveLength(1);
    });

    it('a chat at exactly 90 days is gone to reads, and the sweep deletes it', async () => {
      const { service, saveAnswer, memory } = build();
      const saved = await saveAnswer(ME);
      const later = at(90 * DAY);
      expect(await service.list(ME, later)).toEqual([]);
      await expect(
        service.read(saved!.id, ME, later, null),
      ).rejects.toBeInstanceOf(NotFoundError);
      expect((await service.sweep(later)).deleted).toBe(1);
      expect(memory.conversations).toHaveLength(0);
      expect(memory.turns).toHaveLength(0);
    });

    it('opening a chat restarts its 90 days', async () => {
      const { service, saveAnswer } = build();
      const saved = await saveAnswer(ME);
      await service.read(saved!.id, ME, at(60 * DAY), null);
      const later = at(120 * DAY);
      expect((await service.sweep(later)).deleted).toBe(0);
      expect(
        (await service.read(saved!.id, ME, later, null)).turns,
      ).toHaveLength(1);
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

  describe('when it last changed (#8548)', () => {
    const later = new Date(NOW.getTime() + 60 * 60 * 1000);

    it('moves when a turn is added, and not when the chat is opened or renamed', async () => {
      const { service, saveAnswer } = build();
      const saved = await saveAnswer(ME);
      const updated = async () => (await service.list(ME, later))[0].updated_at;
      await service.read(saved!.id, ME, later, null);
      const renamed = await service.rename(saved!.id, ME, 'Dues', later);
      expect(renamed.updated_at).toBe(NOW.toISOString());
      expect(await updated()).toBe(NOW.toISOString());
      await saveAnswer(ME, { conversationId: saved!.id, at: later });
      expect(await updated()).toBe(later.toISOString());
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

  describe('photos kept with the chat (#8327)', () => {
    const MINE = `${CHAPTER}/user-1/photo-1.jpg`;
    const ALSO_MINE = `${CHAPTER}/user-1/photo-2.jpg`;

    it('keeps a turn’s photos and shows them over its question, as links', async () => {
      const { service, saveAnswer, bucket } = build();
      bucket.objects.set(MINE, NOW);
      const saved = await saveAnswer(ME, { photos: [MINE] });
      const chat = await service.read(saved!.id, ME, NOW, null);
      expect(chat.turns[0].photos).toEqual([{ url: `signed:${MINE}` }]);
    });

    it('keeps a photo even once its answer is taken out: it is the member’s own', async () => {
      const { service, saveAnswer, bucket, world } = build();
      bucket.objects.set(MINE, NOW);
      const saved = await saveAnswer(ME, {
        photos: [MINE],
        reads: [
          { type: 'message', channel_id: 'ch-exec', message_id: 'm-exec' },
        ],
      });
      world.channels.delete('ch-exec');
      const chat = await service.read(saved!.id, ME, NOW, null);
      expect(chat.turns[0].removed).toBe(true);
      expect(chat.turns[0].photos).toEqual([{ url: `signed:${MINE}` }]);
    });

    it('deletes a chat’s photos with it, at once, and nobody else’s', async () => {
      const { service, saveAnswer, bucket } = build();
      const theirs = `${CHAPTER}/user-2/photo-3.jpg`;
      for (const path of [MINE, ALSO_MINE, theirs]) {
        bucket.objects.set(path, NOW);
      }
      const one = await saveAnswer(ME, { photos: [MINE] });
      await saveAnswer(ME, { photos: [ALSO_MINE] });
      await saveAnswer(THEM, { photos: [theirs] });
      await service.remove(one!.id, ME);
      expect([...bucket.objects.keys()]).toEqual([ALSO_MINE, theirs]);
      await service.removeAll(ME);
      expect([...bucket.objects.keys()]).toEqual([theirs]);
    });

    it('a No on the AI sheet deletes the member’s photos too', async () => {
      const { saveAnswer, sayNo, bucket } = build();
      bucket.objects.set(MINE, NOW);
      await saveAnswer(ME, { photos: [MINE] });
      await sayNo('user-1');
      expect(bucket.objects.size).toBe(0);
    });

    it('sweeps a photo no chat keeps once it is a day old, and leaves a kept one', async () => {
      const { service, saveAnswer, bucket, memory } = build();
      const never = `${CHAPTER}/user-1/never-sent.jpg`;
      const fresh = `${CHAPTER}/user-1/just-attached.jpg`;
      const old = new Date(NOW.getTime() - 2 * DAY);
      bucket.objects.set(MINE, old);
      bucket.objects.set(never, old);
      bucket.objects.set(fresh, new Date(NOW.getTime() - 60_000));
      await saveAnswer(ME, { photos: [MINE] });
      await service.sweep(NOW);
      expect([...bucket.objects.keys()].sort()).toEqual([MINE, fresh].sort());
      // A chat that went by a cascade (the member left) leaves its photo
      // for the sweep.
      memory.leave(ME);
      await service.sweep(NOW);
      expect([...bucket.objects.keys()]).toEqual([fresh]);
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

      const chat = await service.read(read!.id, ME, NOW, null);
      expect(chat.turns[0].question).toBe('When are dues due?');
      expect(chat.turns[0].removed).toBe(true);
      expect(chat.turns[0].answer).toEqual(
        expect.objectContaining({ text: '', citations: [] }),
      );
      // Every chip goes: what is left names nothing it read.
      expect(chat.turns[0].answer!.sources).toEqual([]);
      expect(ASK_THREADS_COPY.removedAnswer).toBe(
        'This answer used something you can no longer open.',
      );

      const other = await service.read(untouched!.id, ME, NOW, null);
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
      expect(
        (await service.read(read!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(true);
      expect(
        (await service.read(kept!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(false);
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

  describe('checked again each time it opens, as its owner now (#7425)', () => {
    const MESSAGE: AskHistoryRead = {
      type: 'message',
      channel_id: 'ch-general',
      message_id: 'm-1',
    };
    const EXEC: AskHistoryRead = {
      type: 'message',
      channel_id: 'ch-exec',
      message_id: 'm-exec',
    };
    const DOCUMENT: AskHistoryRead = { type: 'document', document_id: 'doc-1' };
    const MINUTES: AskHistoryRead = { type: 'meeting', meeting_id: 'mtg-1' };
    const BACKWORK: AskHistoryRead = { type: 'backwork', backwork_id: 'bw-1' };
    const ATTENDANCE: AskHistoryRead = {
      type: 'tool',
      name: 'event_attendance',
    };
    const stored = (
      memory: ReturnType<typeof memoryStore>,
      index = 0,
    ): AskHistoryTurnRecord =>
      JSON.parse(
        openAiText(
          parseAiTextKeyRing(KEY),
          memory.turns[index].sealed,
          askHistoryTurnContext(memory.turns[index].user_id),
        ),
      ) as AskHistoryTurnRecord;
    /** Rewrites a saved turn as one from before reads were kept. */
    const fromBefore = (
      memory: ReturnType<typeof memoryStore>,
      answer: AskAnswer,
      index = 0,
    ) => {
      const record = {
        question: 'When are dues due?',
        answer,
        card: null,
        removed: false,
      };
      memory.turns[index].sealed = sealAiText(
        parseAiTextKeyRing(KEY),
        JSON.stringify(record),
        askHistoryTurnContext(memory.turns[index].user_id),
      );
    };
    const cites = (
      ...targets: Array<Record<string, unknown> & { type: string }>
    ): AskAnswer => ({
      ...ANSWER,
      read_chat: false,
      sources: targets.map((target, index) => ({
        id: typeof target.id === 'string' ? target.id : `s${index}`,
        kind: 'document',
        title: 'Private file',
        detail: null,
        date: null,
        target,
      })),
    });

    it('leaves a turn whose every read still passes as it was, and saves nothing', async () => {
      const { saveAnswer, service, memory } = build();
      const saved = await saveAnswer(ME, {
        authors: ['user-3'],
        reads: [MESSAGE, EXEC, DOCUMENT, MINUTES, BACKWORK, ATTENDANCE],
      });
      const before = memory.turns[0].sealed;
      const chat = await service.read(saved!.id, ME, NOW, null);
      expect(chat.turns[0].removed).toBe(false);
      expect(chat.turns[0].answer!.text).toBe('Dues are due Friday.');
      expect(memory.turns[0].sealed).toBe(before);
      // The reads stay on the server: the client is never sent them.
      expect(chat.turns[0]).not.toHaveProperty('reads');
    });

    it('takes out an answer from a channel the owner lost with their role, for good', async () => {
      const { saveAnswer, service, memory, world } = build();
      const saved = await saveAnswer(ME, { reads: [MESSAGE, EXEC] });
      world.channels.delete('ch-exec');
      const chat = await service.read(saved!.id, ME, NOW, null);
      expect(chat.turns[0]).toEqual(
        expect.objectContaining({
          question: 'When are dues due?',
          removed: true,
        }),
      );
      expect(chat.turns[0].answer).toEqual(
        expect.objectContaining({
          text: '',
          citations: [],
          sources: [],
          entities: null,
          own_words: null,
        }),
      );
      // Saved that way: it does not come back when the role does.
      expect(stored(memory)).toEqual(
        expect.objectContaining({ removed: true, reads: [] }),
      );
      expect(stored(memory).answer!.text).toBe('');
      world.channels.add('ch-exec');
      expect(
        (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(true);
    });

    it('takes out an answer from a live read the owner’s role no longer allows', async () => {
      const { saveAnswer, service, world } = build();
      const saved = await saveAnswer(ME, { reads: [ATTENDANCE] });
      world.permissions.delete('events:update');
      expect(
        (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(true);
    });

    it('takes out a follow-up with the answer it leaned on (#7369)', async () => {
      const { saveAnswer, service, world } = build();
      // An answer from records, not chat: a client carries its words.
      const fromRecords: AskAnswer = {
        ...ANSWER,
        sources: ANSWER.sources.filter((source) => source.kind !== 'chat'),
        citations: [],
        read_chat: false,
      };
      const first = await saveAnswer(ME, {
        reads: [ATTENDANCE],
        answer: fromRecords,
      });
      // "Summarize that in one line": sent with the first answer's words,
      // it read nothing itself, and could restate them.
      await saveAnswer(ME, {
        conversationId: first!.id,
        question: 'Summarize that',
        leansOn: true,
      });
      // One that leaned on nothing is its own.
      await saveAnswer(ME, {
        conversationId: first!.id,
        question: 'When are dues due?',
      });
      world.permissions.delete('events:update');
      const turns = (await service.read(first!.id, ME, NOW, null)).turns;
      expect(turns.map((turn) => turn.removed)).toEqual([true, true, false]);
    });

    it('takes out an answer from a live read whose module the chapter turned off', async () => {
      const { saveAnswer, service } = build();
      const saved = await saveAnswer(ME, { reads: [ATTENDANCE] });
      expect(
        (await service.read(saved!.id, ME, NOW, { events: false })).turns[0]
          .removed,
      ).toBe(true);
    });

    it('takes out an answer that needed an officer’s permission once they have lost it, and no other from that tool', async () => {
      const { saveAnswer, service, world } = build();
      const plain: AskHistoryRead = { type: 'tool', name: 'points_standings' };
      const officer: AskHistoryRead = {
        ...plain,
        permission: 'chapter-config:view',
      };
      world.permissions.add('chapter-config:view');
      const goals = await saveAnswer(ME, { reads: [plain, officer] });
      const standings = await saveAnswer(ME, { reads: [plain] });
      const removed = async (id: string) =>
        (await service.read(id, ME, NOW, null)).turns[0].removed;
      expect(await removed(goals!.id)).toBe(false);
      world.permissions.delete('chapter-config:view');
      expect(await removed(goals!.id)).toBe(true);
      expect(await removed(standings!.id)).toBe(false);
    });

    it('keeps an officer’s answer for a member who holds every permission', async () => {
      const { saveAnswer, service, world } = build();
      const saved = await saveAnswer(ME, {
        reads: [
          {
            type: 'tool',
            name: 'points_standings',
            permission: 'chapter-config:view',
          },
        ],
      });
      world.permissions = new Set(['*']);
      expect(
        (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(false);
    });

    it('checks a points read saved under its old name by the standings read’s rule', async () => {
      const { saveAnswer, service } = build();
      const saved = await saveAnswer(ME, {
        reads: [{ type: 'tool', name: 'points_leaderboard' }],
      });
      expect(
        (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(false);
      expect(
        (await service.read(saved!.id, ME, NOW, { points: false })).turns[0]
          .removed,
      ).toBe(true);
    });

    it('takes out an answer from a tool this server does not know', async () => {
      const { saveAnswer, service } = build();
      const saved = await saveAnswer(ME, {
        reads: [{ type: 'tool', name: 'gone_tool' }],
      });
      expect(
        (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(true);
    });

    it('takes out an answer that read a member the owner has since blocked', async () => {
      const { saveAnswer, service, world } = build();
      const saved = await saveAnswer(ME, {
        authors: ['user-3'],
        reads: [MESSAGE],
      });
      const other = await saveAnswer(ME, {
        authors: ['user-4'],
        reads: [MESSAGE],
      });
      world.blocked.add('user-3');
      expect(
        (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(true);
      expect(
        (await service.read(other!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(false);
    });

    it('takes out an answer whose message was deleted, gone, or is no longer in that channel', async () => {
      const { saveAnswer, service, world } = build();
      const deleted = await saveAnswer(ME, { reads: [MESSAGE] });
      const gone = await saveAnswer(ME, { reads: [EXEC] });
      const moved = await saveAnswer(ME, {
        reads: [{ type: 'message', channel_id: 'ch-exec', message_id: 'm-1' }],
      });
      world.messages.set('m-1', { channel_id: 'ch-general', is_deleted: true });
      world.messages.delete('m-exec');
      for (const chat of [deleted, gone, moved]) {
        expect(
          (await service.read(chat!.id, ME, NOW, null)).turns[0].removed,
        ).toBe(true);
      }
    });

    it('takes out an answer from a chat stretch whose channel was never known', async () => {
      const { saveAnswer, service } = build();
      const saved = await saveAnswer(ME, {
        reads: [{ type: 'message', channel_id: null, message_id: null }],
      });
      expect(
        (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(true);
    });

    it('takes out an answer whose document was deleted or hidden from the owner', async () => {
      const { saveAnswer, service, world } = build();
      const saved = await saveAnswer(ME, { reads: [DOCUMENT] });
      world.documents.delete('doc-1');
      expect(
        (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(true);
    });

    it('takes out an answer from minutes the owner can no longer see', async () => {
      const { saveAnswer, service, world } = build();
      const saved = await saveAnswer(ME, { reads: [MINUTES] });
      world.minutes.delete('mtg-1');
      expect(
        (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(true);
    });

    it('takes out an answer from backwork that was removed, or that the owner may no longer open', async () => {
      const { saveAnswer, service, world } = build();
      const removed = await saveAnswer(ME, { reads: [BACKWORK] });
      world.backwork.delete('bw-1');
      expect(
        (await service.read(removed!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(true);
      world.backwork.add('bw-1');
      const forbidden = await saveAnswer(ME, { reads: [BACKWORK] });
      world.permissions.delete('backwork:upload');
      expect(
        (await service.read(forbidden!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(true);
    });

    it('checks each turn on its own, and keeps the card ids of one taken out', async () => {
      const { saveAnswer, service, world, memory } = build();
      const first = await saveAnswer(ME, { reads: [DOCUMENT] });
      await saveAnswer(ME, {
        conversationId: first!.id,
        reads: [MINUTES],
      });
      const record = stored(memory, 1);
      record.answer = { ...record.answer!, proposals: ['sg-1'] };
      memory.turns[1].sealed = sealAiText(
        parseAiTextKeyRing(KEY),
        JSON.stringify(record),
        askHistoryTurnContext('user-1'),
      );
      world.minutes.delete('mtg-1');
      const chat = await service.read(first!.id, ME, NOW, null);
      expect(chat.turns.map((turn) => turn.removed)).toEqual([false, true]);
      expect(chat.turns[1].answer!.proposals).toEqual(['sg-1']);
    });

    it('reads each kind once for the whole chat, never once per turn', async () => {
      const { saveAnswer, service, lookups } = build();
      const first = await saveAnswer(ME, { reads: [MESSAGE, DOCUMENT] });
      for (let i = 0; i < 4; i += 1) {
        await saveAnswer(ME, {
          conversationId: first!.id,
          reads: [EXEC, DOCUMENT, ATTENDANCE],
        });
      }
      await service.read(first!.id, ME, NOW, null);
      expect(lookups.channels.filterAccessibleChannelIds).toHaveBeenCalledTimes(
        1,
      );
      expect(lookups.messages.locateMessages).toHaveBeenCalledTimes(1);
      expect(lookups.corpus.readableAmong).toHaveBeenCalledTimes(1);
      expect(lookups.rbac.getEffectivePermissions).toHaveBeenCalledTimes(1);
    });

    it('checks no card and no answer already taken out, and reads nothing for them', async () => {
      const { service, lookups } = build();
      const saved = await service.save({
        owner: ME,
        conversationId: null,
        question: 'Make a task',
        outcome: { card: { status: 'proposed', suggestion_id: 'sg-1' } },
        chatAuthorIds: [],
        reads: [],
        now: NOW,
      });
      const chat = await service.read(saved!.id, ME, NOW, null);
      expect(chat.turns[0].card).toEqual({
        status: 'proposed',
        suggestion_id: 'sg-1',
      });
      expect(
        lookups.channels.filterAccessibleChannelIds,
      ).not.toHaveBeenCalled();
      expect(lookups.corpus.readableAmong).not.toHaveBeenCalled();
    });

    describe('a question asked in a channel (#8548)', () => {
      const EXEC_CHIP: AskAttachedShown = {
        kind: 'channel',
        id: 'ch-exec',
        name: 'exec',
      };
      const saveCard = (
        service: AskHistoryService,
        attached: AskAttachedShown[] = [EXEC_CHIP],
      ) =>
        service.save({
          owner: ME,
          conversationId: null,
          question: 'Make a task',
          outcome: { card: { status: 'proposed', suggestion_id: 'sg-1' } },
          chatAuthorIds: [],
          reads: [],
          attached,
          now: NOW,
        });

      it('loses the channel’s name with its answer once the owner loses the channel', async () => {
        const { saveAnswer, service, memory, world } = build();
        const saved = await saveAnswer(ME, {
          attached: [EXEC_CHIP],
          reads: [{ type: 'message', channel_id: 'ch-exec', message_id: null }],
        });
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].attached,
        ).toEqual([EXEC_CHIP]);
        world.channels.delete('ch-exec');
        const chat = await service.read(saved!.id, ME, NOW, null);
        expect(chat.turns[0].removed).toBe(true);
        expect(chat.turns[0]).not.toHaveProperty('attached');
        expect(stored(memory)).not.toHaveProperty('attached');
      });

      it('keeps a card’s chip while the channel opens, then drops only the chip, for good', async () => {
        const { service, memory, world } = build();
        const saved = await saveCard(service);
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].attached,
        ).toEqual([EXEC_CHIP]);
        world.channels.delete('ch-exec');
        const [turn] = (await service.read(saved!.id, ME, NOW, null)).turns;
        expect(turn).not.toHaveProperty('attached');
        // The card and the question are the member's own and stay.
        expect(turn).toMatchObject({
          question: 'Make a task',
          card: { status: 'proposed', suggestion_id: 'sg-1' },
          removed: false,
        });
        expect(stored(memory)).not.toHaveProperty('attached');
      });

      it('withholds a card’s chip for this response only when its check cannot be read', async () => {
        const { service, memory, world } = build();
        const saved = await saveCard(service);
        const before = memory.turns[0].sealed;
        world.down.add('channels');
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0],
        ).not.toHaveProperty('attached');
        expect(memory.turns[0].sealed).toBe(before);
        world.down.clear();
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].attached,
        ).toEqual([EXEC_CHIP]);
      });

      it('checks an attached event and task by their own rules', async () => {
        const { service, world } = build();
        const saved = await saveCard(service, [
          { kind: 'event', id: 'ev-1', name: 'Formal' },
          { kind: 'task', id: 'task-mine', name: 'Book the hall' },
        ]);
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].attached,
        ).toHaveLength(2);
        world.events.delete('ev-1');
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0],
        ).not.toHaveProperty('attached');
      });
    });

    describe('a check that cannot be read', () => {
      it('withholds the answer from this response only, and saves nothing', async () => {
        const { saveAnswer, service, world, memory } = build();
        const saved = await saveAnswer(ME, { reads: [DOCUMENT] });
        const before = memory.turns[0].sealed;
        world.down.add('chapter_document');
        const chat = await service.read(saved!.id, ME, NOW, null);
        expect(chat.turns[0].removed).toBe(true);
        expect(chat.turns[0].answer!.text).toBe('');
        expect(chat.turns[0].answer!.sources).toEqual([]);
        expect(memory.turns[0].sealed).toBe(before);
        // Once the check reads again, the answer is back.
        world.down.clear();
        const again = await service.read(saved!.id, ME, NOW, null);
        expect(again.turns[0].removed).toBe(false);
        expect(again.turns[0].answer!.text).toBe('Dues are due Friday.');
      });

      it('withholds an answer that read chat when the block list cannot be read', async () => {
        const { saveAnswer, service, world, memory } = build();
        const saved = await saveAnswer(ME, {
          authors: ['user-3'],
          reads: [MESSAGE],
        });
        const before = memory.turns[0].sealed;
        world.down.add('blocks');
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
        ).toBe(true);
        expect(memory.turns[0].sealed).toBe(before);
      });

      it('withholds an officer’s answer, and keeps it, when the permissions cannot be read', async () => {
        const { saveAnswer, service, world, memory } = build();
        world.permissions.add('chapter-config:view');
        const saved = await saveAnswer(ME, {
          reads: [
            {
              type: 'tool',
              name: 'points_standings',
              permission: 'chapter-config:view',
            },
          ],
        });
        const before = memory.turns[0].sealed;
        const removed = async () =>
          (await service.read(saved!.id, ME, NOW, null)).turns[0].removed;
        world.down.add('permissions');
        expect(await removed()).toBe(true);
        expect(memory.turns[0].sealed).toBe(before);
        world.down.clear();
        expect(await removed()).toBe(false);
      });

      it('still takes out for good a turn another read fails outright', async () => {
        const { saveAnswer, service, world, memory } = build();
        const saved = await saveAnswer(ME, { reads: [DOCUMENT, EXEC] });
        world.down.add('chapter_document');
        world.channels.delete('ch-exec');
        await service.read(saved!.id, ME, NOW, null);
        expect(stored(memory).removed).toBe(true);
      });

      it('shows the member the answer taken out when its save fails, and checks again next open', async () => {
        const { saveAnswer, service, world, memory } = build();
        const saved = await saveAnswer(ME, { reads: [DOCUMENT] });
        world.documents.delete('doc-1');
        const replace = memory.store.replaceTurn;
        memory.store.replaceTurn = async () => {
          throw new Error('database is down');
        };
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
        ).toBe(true);
        memory.store.replaceTurn = replace;
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
        ).toBe(true);
        expect(stored(memory).removed).toBe(true);
      });
    });

    it('keeps an answer that read a draft the owner may still read (list_meetings)', async () => {
      const { saveAnswer, service } = build();
      const saved = await saveAnswer(ME, {
        reads: [{ type: 'meeting', meeting_id: 'mtg-draft' }],
      });
      expect(
        (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(false);
    });

    it('takes out an answer from documents or minutes once their module is off', async () => {
      const { saveAnswer, service } = build();
      const doc = await saveAnswer(ME, { reads: [DOCUMENT] });
      const minutes = await saveAnswer(ME, { reads: [MINUTES] });
      expect(
        (await service.read(doc!.id, ME, NOW, { documents: false })).turns[0]
          .removed,
      ).toBe(true);
      expect(
        (await service.read(minutes!.id, ME, NOW, { meetings: false })).turns[0]
          .removed,
      ).toBe(true);
    });

    it('takes out an answer from an event no longer on the owner’s calendar', async () => {
      const { saveAnswer, service, world } = build();
      const saved = await saveAnswer(ME, {
        reads: [{ type: 'event', event_id: 'ev-1' }],
      });
      expect(
        (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(false);
      world.events.delete('ev-1');
      expect(
        (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(true);
    });

    it('checks a task the member had open: their own stays, another’s goes with tasks:manage', async () => {
      const { saveAnswer, service, world } = build();
      const mine = await saveAnswer(ME, {
        reads: [{ type: 'task', task_id: 'task-mine' }],
      });
      const theirs = await saveAnswer(ME, {
        reads: [{ type: 'task', task_id: 'task-theirs' }],
      });
      const gone = await saveAnswer(ME, {
        reads: [{ type: 'task', task_id: 'task-gone' }],
      });
      const followed = await saveAnswer(ME, {
        reads: [{ type: 'task', task_id: 'task-followed' }],
      });
      world.permissions.delete('tasks:manage');
      const removed = async (id: string) =>
        (await service.read(id, ME, NOW, null)).turns[0].removed;
      expect(await removed(mine!.id)).toBe(false);
      expect(await removed(theirs!.id)).toBe(true);
      expect(await removed(gone!.id)).toBe(true);
      // A task their role follows stays, as the task page shows it (#5473),
      // until they leave that role.
      expect(await removed(followed!.id)).toBe(false);
      world.follows = [];
      expect(await removed(followed!.id)).toBe(true);
    });

    it('opens a reply in its thread, on an answer saved without one, and saves nothing (#9330)', async () => {
      const { saveAnswer, service, world, memory } = build();
      world.messages.set('m-reply', {
        channel_id: 'ch-general',
        is_deleted: false,
        thread_root_id: 'm-1',
      });
      const said = (message_id: string) => ({
        type: 'message',
        channel_id: 'ch-general',
        message_id,
      });
      const saved = await saveAnswer(ME);
      fromBefore(memory, cites(said('m-reply'), said('m-1')));
      const before = memory.turns[0].sealed;
      const { turns } = await service.read(saved!.id, ME, NOW, null);
      expect(turns[0].answer!.sources.map(({ target }) => target)).toEqual([
        { ...said('m-reply'), thread_root_id: 'm-1' },
        said('m-1'),
      ]);
      expect(memory.turns[0].sealed).toBe(before);
    });

    it('takes out an answer naming a channel the owner has since left', async () => {
      const { saveAnswer, service, world } = build();
      const saved = await saveAnswer(ME, {
        reads: [{ type: 'message', channel_id: 'ch-exec', message_id: null }],
      });
      world.channels.delete('ch-exec');
      expect(
        (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
      ).toBe(true);
    });

    it('withholds every answer when the check itself throws, and saves nothing', async () => {
      const { saveAnswer, service, memory } = build();
      const saved = await saveAnswer(ME, { reads: [DOCUMENT] });
      const before = memory.turns[0].sealed;
      jest
        .spyOn(AskHistoryAccessService.prototype, 'check')
        .mockRejectedValueOnce(new Error('a bug in the check'));
      const chat = await service.read(saved!.id, ME, NOW, null);
      expect(chat.turns[0].removed).toBe(true);
      expect(chat.turns[0].answer!.text).toBe('');
      expect(memory.turns[0].sealed).toBe(before);
    });

    it('strips the chips a consent take-out from before this change left on a turn', async () => {
      const { saveAnswer, service, memory } = build();
      const saved = await saveAnswer(ME);
      const record = stored(memory);
      memory.turns[0].sealed = sealAiText(
        parseAiTextKeyRing(KEY),
        JSON.stringify({
          ...record,
          removed: true,
          answer: { ...record.answer, text: '', citations: [] },
        }),
        askHistoryTurnContext('user-1'),
      );
      const chat = await service.read(saved!.id, ME, NOW, null);
      expect(chat.turns[0].answer!.sources).toEqual([]);
      expect(stored(memory).answer!.sources).toEqual([]);
    });

    describe('a turn saved before reads were kept', () => {
      it('is checked by the sources it cites', async () => {
        const { saveAnswer, service, world, memory } = build();
        const saved = await saveAnswer(ME);
        fromBefore(
          memory,
          cites(
            { type: 'document', document_id: 'doc-1', page: null },
            { type: 'meeting', meeting_id: 'mtg-1' },
          ),
        );
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
        ).toBe(false);
        world.documents.delete('doc-1');
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
        ).toBe(true);
      });

      it('is checked by its cited message and its authors', async () => {
        const { saveAnswer, service, world, memory } = build();
        const saved = await saveAnswer(ME, { authors: ['user-3'] });
        fromBefore(memory, {
          ...cites({
            type: 'message',
            channel_id: 'ch-general',
            message_id: 'm-1',
          }),
          read_chat: true,
        });
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
        ).toBe(false);
        world.blocked.add('user-3');
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
        ).toBe(true);
      });

      it('is taken out when it read chat but cites no message, since its channels are not known', async () => {
        const { saveAnswer, service, memory } = build();
        const saved = await saveAnswer(ME, { authors: ['user-3'] });
        fromBefore(
          memory,
          cites({ type: 'document', document_id: 'doc-1', page: null }),
        );
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
        ).toBe(true);
      });

      it('is taken out when it cites live data, since which tool read it is not known', async () => {
        const { saveAnswer, service, memory } = build();
        const saved = await saveAnswer(ME);
        fromBefore(memory, cites({ type: 'page', page: 'members' }));
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
        ).toBe(true);
      });

      it('is taken out when it cites live data with no link, such as a list of channels', async () => {
        const { saveAnswer, service, memory } = build();
        const saved = await saveAnswer(ME);
        fromBefore(memory, {
          ...cites(),
          sources: [
            {
              id: 'tool:list_channels',
              kind: 'chat',
              title: 'Your channels',
              detail: null,
              date: null,
              target: null,
            },
          ],
        });
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
        ).toBe(true);
      });

      it('checks an event it cites by the event’s id, though its link is the calendar', async () => {
        const { saveAnswer, service, world, memory } = build();
        const saved = await saveAnswer(ME);
        fromBefore(memory, {
          ...cites(),
          sources: [
            {
              id: 'event:ev-1',
              kind: 'events',
              title: 'Formal',
              detail: null,
              date: null,
              target: { type: 'page', page: 'events' },
            },
          ],
        });
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
        ).toBe(false);
        world.events.delete('ev-1');
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
        ).toBe(true);
      });

      it('is left as it was when it cites nothing and read no chat', async () => {
        const { saveAnswer, service, memory } = build();
        const saved = await saveAnswer(ME);
        fromBefore(memory, cites());
        expect(
          (await service.read(saved!.id, ME, NOW, null)).turns[0].removed,
        ).toBe(false);
      });
    });
  });
});
