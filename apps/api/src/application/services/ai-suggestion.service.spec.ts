import * as Sentry from '@sentry/nestjs';
import { parseAiTextKeyRing, openAiText } from '#domain/utils/ai-text-cipher';

jest.mock('@sentry/nestjs', () => ({
  ...jest.requireActual<object>('@sentry/nestjs'),
  captureMessage: jest.fn(() => 'event-message'),
}));
import {
  AiSuggestionChangeLogService,
  aiSuggestionChangeContext,
  type AiSuggestionChangeWords,
} from './ai-suggestion-change-log.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { AiSuggestion } from '#domain/entities/ai-suggestion.entity';
import type {
  IAiSuggestionRepository,
  NewAiSuggestion,
  NewAiSuggestionChange,
} from '#domain/repositories/ai-suggestion.repository.interface';
import {
  AI_SUGGESTION_LIST_LIMIT,
  AI_SUGGESTION_STALE_ACCEPT_MS,
  AiSuggestionService,
  verifiedQuote,
} from './ai-suggestion.service';
import { TaskSuggestionKind } from './ai-suggestion-task-kind';
import {
  RequestSuggestionSource,
  type AiSuggestionSourceAccess,
} from './ai-suggestion-sources';

const CHAPTER = '11111111-1111-4111-8111-111111111111';
const OFFICER = '22222222-2222-4222-8222-222222222222';
const MEMBER = '33333333-3333-4333-8333-333333333333';
const ASSIGNEE = '44444444-4444-4444-8444-444444444444';
const MEETING = '55555555-5555-4555-8555-555555555555';
const BATCH = '66666666-6666-4666-8666-666666666666';
const NOW = new Date('2026-11-12T12:00:00.000Z');

const NOTES =
  'Jake will book the venue by Friday. Treasurer sends the invoice. Give Jake 50 points.';

/** An in-memory `ai_suggestions` that honors the repository's contract. */
class FakeRepo implements IAiSuggestionRepository {
  rows: AiSuggestion[] = [];
  private seq = 0;

  private find(chapterId: string, id: string): AiSuggestion | undefined {
    return this.rows.find((r) => r.chapter_id === chapterId && r.id === id);
  }

  findTakenDedupeKeys = jest.fn(
    async (chapterId: string, keys: readonly string[]) =>
      new Set(
        this.rows
          .filter(
            (r) =>
              r.chapter_id === chapterId &&
              r.dedupe_key !== null &&
              keys.includes(r.dedupe_key),
          )
          .map((r) => r.dedupe_key as string),
      ),
  );

  insertBatch = jest.fn(
    async (chapterId: string, rows: readonly NewAiSuggestion[]) => {
      const written: AiSuggestion[] = [];
      // The unique index on a source's keys: the whole write is refused.
      const clash = rows.some(
        (row) =>
          row.dedupe_key &&
          this.rows.some(
            (r) =>
              r.source_type === row.source_type &&
              r.source_id === row.source_id &&
              r.kind === row.kind &&
              r.dedupe_key === row.dedupe_key,
          ),
      );
      if (clash) {
        throw Object.assign(new Error('duplicate key'), { code: '23505' });
      }
      for (const row of rows) {
        if (
          this.rows.some(
            (r) => r.batch_id === row.batch_id && r.ordinal === row.ordinal,
          )
        ) {
          continue;
        }
        const stored: AiSuggestion = {
          ...row,
          dedupe_key: row.dedupe_key ?? null,
          ask_id: row.ask_id ?? null,
          request_sealed: row.request_sealed ?? null,
          drew_on_chat: row.drew_on_chat ?? false,
          source_position: row.source_position ?? null,
          id: `00000000-0000-4000-8000-${String(++this.seq).padStart(12, '0')}`,
          chapter_id: chapterId,
          status: 'pending',
          edited: false,
          decided_by: null,
          decided_at: null,
          result_id: null,
          notified_at: null,
          created_at: NOW.toISOString(),
        };
        this.rows.push(stored);
        written.push({ ...stored });
      }
      return written;
    },
  );

  findKeyed = jest.fn(
    async (
      chapterId: string,
      source: { type: string; id: string },
      kind: string,
      dedupeKey: string,
    ) =>
      this.rows.find(
        (r) =>
          r.chapter_id === chapterId &&
          r.source_type === source.type &&
          r.source_id === source.id &&
          r.kind === kind &&
          r.dedupe_key === dedupeKey,
      ) ?? null,
  );

  listKeyedForSource = jest.fn(
    async (
      chapterId: string,
      source: { type: string; id: string },
      kind: string,
    ) =>
      this.rows
        .filter(
          (r) =>
            r.chapter_id === chapterId &&
            r.source_type === source.type &&
            r.source_id === source.id &&
            r.kind === kind &&
            r.dedupe_key !== null,
        )
        .map((r) => ({ ...r })),
  );

  deletePending = jest.fn(async (chapterId: string, ids: readonly string[]) => {
    const before = this.rows.length;
    this.rows = this.rows.filter(
      (r) =>
        !(
          r.chapter_id === chapterId &&
          ids.includes(r.id) &&
          r.status === 'pending'
        ),
    );
    return before - this.rows.length;
  });

  setSourcePositions = jest.fn(
    async (
      chapterId: string,
      positions: readonly { id: string; position: number }[],
    ) => {
      for (const { id, position } of positions) {
        const row = this.find(chapterId, id);
        if (row?.status === 'pending') row.source_position = position;
      }
    },
  );

  listUnnotified = jest.fn(async (chapterId: string, batchId: string) =>
    this.rows
      .filter(
        (r) =>
          r.chapter_id === chapterId &&
          r.batch_id === batchId &&
          r.status === 'pending' &&
          r.notified_at === null,
      )
      .map((r) => ({ ...r })),
  );

  markNotified = jest.fn(
    async (chapterId: string, ids: readonly string[], now: string) => {
      for (const id of ids) {
        const row = this.find(chapterId, id);
        if (row) row.notified_at = now;
      }
    },
  );

  findById = jest.fn(async (chapterId: string, id: string) => {
    const row = this.find(chapterId, id);
    return row ? { ...row } : null;
  });

  findForSource = jest.fn(
    async (
      chapterId: string,
      source: { type: string; id: string },
      ids: readonly string[],
    ) =>
      this.rows
        .filter(
          (r) =>
            r.chapter_id === chapterId &&
            r.source_type === source.type &&
            r.source_id === source.id &&
            ids.includes(r.id),
        )
        .map((r) => ({ ...r })),
  );

  listPending = jest.fn(
    async (
      chapterId: string,
      query: Parameters<IAiSuggestionRepository['listPending']>[1],
    ) =>
      this.rows
        .filter(
          (r) =>
            r.chapter_id === chapterId &&
            r.status === 'pending' &&
            r.expires_at > query.now &&
            (!query.permissions ||
              query.permissions.includes(r.required_permission)) &&
            (!query.source ||
              (r.source_type === query.source.type &&
                r.source_id === query.source.id)),
        )
        .slice(query.offset, query.offset + query.limit)
        .map((r) => ({ ...r })),
  );

  claim = jest.fn(
    async (
      chapterId: string,
      id: string,
      claim: Parameters<IAiSuggestionRepository['claim']>[2],
    ) => {
      const row = this.find(chapterId, id);
      if (!row || row.status !== 'pending' || row.expires_at <= claim.now) {
        return null;
      }
      Object.assign(row, {
        status: claim.status,
        decided_by: claim.decidedBy,
        decided_at: claim.now,
        edited: claim.edited,
        ...(claim.status === 'dismissed' ? NO_TEXT : {}),
      });
      return { ...row };
    },
  );

  finishAccept = jest.fn(
    async (chapterId: string, id: string, resultId: string) => {
      const row = this.find(chapterId, id);
      if (!row || row.status !== 'accepting') return null;
      Object.assign(row, NO_TEXT, { status: 'accepted', result_id: resultId });
      return { ...row };
    },
  );

  release = jest.fn(async (chapterId: string, id: string) => {
    const row = this.find(chapterId, id);
    if (row?.status === 'accepting') Object.assign(row, BACK_TO_WAITING);
  });

  reopen = jest.fn(
    async (
      chapterId: string,
      id: string,
      words: { payload: Record<string, unknown>; quote: string | null },
      now: string,
    ) => {
      const row = this.find(chapterId, id);
      if (!row || row.status !== 'dismissed' || row.expires_at <= now) {
        return false;
      }
      Object.assign(row, BACK_TO_WAITING, {
        payload: words.payload,
        quote: words.quote,
      });
      return true;
    },
  );

  releaseStale = jest.fn(async (before: string) => {
    const stale = this.rows.filter(
      (r) => r.status === 'accepting' && (r.decided_at ?? '') < before,
    );
    for (const row of stale) Object.assign(row, BACK_TO_WAITING);
    return stale.length;
  });

  expireDue = jest.fn(async (now: string) => {
    const due = this.rows.filter(
      (r) => r.status === 'pending' && r.expires_at <= now,
    );
    for (const row of due) {
      Object.assign(row, NO_TEXT, { status: 'expired' });
    }
    return due.map((r) => ({
      id: r.id,
      chapter_id: r.chapter_id,
      kind: r.kind,
      source_type: r.source_type,
      requested_for: r.requested_for,
      ask_id: r.ask_id,
    }));
  });

  changes: NewAiSuggestionChange[] = [];

  recordChanges = jest.fn(async (rows: readonly NewAiSuggestionChange[]) => {
    for (const row of rows) {
      if (!this.changes.some((c) => c.suggestion_id === row.suggestion_id)) {
        this.changes.push(row);
      }
    }
  });

  deleteChange = jest.fn(async (chapterId: string, suggestionId: string) => {
    this.changes = this.changes.filter(
      (c) => !(c.chapter_id === chapterId && c.suggestion_id === suggestionId),
    );
  });

  deleteChangesForUser = jest.fn(async (userId: string) => {
    const before = this.changes.length;
    this.changes = this.changes.filter(
      (c) => c.decided_by !== userId && c.requested_for !== userId,
    );
    return before - this.changes.length;
  });

  listChangeCodes = jest.fn(
    async (chapterId: string, suggestionIds: readonly string[]) =>
      this.changes
        .filter(
          (c) =>
            c.chapter_id === chapterId &&
            suggestionIds.includes(c.suggestion_id),
        )
        .map((c) => ({
          suggestion_id: c.suggestion_id,
          decision: c.decision,
          fields: c.fields,
          reason: c.reason,
        })),
  );

  listRecentChanges = jest.fn(
    async (query: {
      chapterId: string;
      sourceType: string;
      since: string;
      limit: number;
    }) =>
      this.changes
        .filter(
          (c) =>
            c.chapter_id === query.chapterId &&
            c.source_type === query.sourceType &&
            (c.decided_at ?? '') >= query.since,
        )
        .sort((a, b) => (b.decided_at ?? '').localeCompare(a.decided_at ?? ''))
        .slice(0, query.limit)
        .map((c) => ({ ...c, decided_at: c.decided_at ?? '' })),
  );

  deleteExpiredChanges = jest.fn(async (now: string) => {
    const before = this.changes.length;
    this.changes = this.changes.filter((c) => c.expires_at > now);
    return before - this.changes.length;
  });

  dropQuotesBy = jest.fn(async (userId: string) => {
    const quoted = this.rows.filter((r) => r.quote_author_id === userId);
    for (const row of quoted) {
      Object.assign(row, { quote: null, quote_author_id: null });
    }
    return quoted.length;
  });
}

const NO_TEXT = {
  payload: {},
  quote: null,
  quote_author_id: null,
  request_sealed: null,
};
const BACK_TO_WAITING = {
  status: 'pending' as const,
  decided_by: null,
  decided_at: null,
  edited: false,
};

function build(
  options: {
    permissions?: Record<string, string[]>;
    openable?: string[];
    chapterModules?: Record<string, boolean>;
    /** The change log, with this consent answer and key (Paul, 2026-11-22). */
    changeLog?: { consent: 'yes' | 'no' | null | 'fails'; key: boolean };
  } = {},
) {
  const repo = new FakeRepo();
  const permissions: Record<string, string[]> = options.permissions ?? {
    [OFFICER]: ['members:view', 'tasks:manage'],
    [MEMBER]: ['members:view'],
  };
  const rbac = {
    getEffectivePermissions: jest.fn(
      async (_c: string, userId: string) => permissions[userId] ?? [],
    ),
    memberHasAnyPermission: jest.fn(
      async (_c: string, userId: string, wanted: string[]) => {
        const held = permissions[userId] ?? [];
        return held.includes('*') || wanted.some((p) => held.includes(p));
      },
    ),
  };
  const tasks = {
    create: jest.fn(async (input: { title: string }) => ({
      id: '77777777-7777-4777-8777-777777777777',
      ...input,
    })),
  };
  const notifications = { notifyMembers: jest.fn(async () => undefined) };
  const analytics = {
    track: jest.fn(async () => undefined),
    trackForChapter: jest.fn(async () => undefined),
  };
  const openable = new Set(options.openable ?? [MEETING]);
  const meetingAccess: AiSuggestionSourceAccess = {
    sourceType: 'meeting',
    filterOpenable: jest.fn(
      async (_c: string, _u: string, ids: readonly string[]) =>
        new Set(ids.filter((id) => openable.has(id))),
    ),
  };
  const chapters = {
    findById: jest.fn(async () => ({
      id: CHAPTER,
      enabled_modules: options.chapterModules ?? {},
    })),
  };
  let changeLog: AiSuggestionChangeLogService | undefined;
  if (options.changeLog) {
    const answer = options.changeLog.consent;
    changeLog = new AiSuggestionChangeLogService(
      repo,
      {
        findByUserAndChapter: jest.fn(async (userId: string) => ({
          id: `member-of-${userId}`,
        })),
      } as never,
      {
        getConsentState: jest.fn(async () => {
          if (answer === 'fails') throw new Error('consent read failed');
          return { answer };
        }),
      } as never,
    );
    const ring = options.changeLog.key ? TEST_KEY_RING : null;
    changeLog.keyRing = () => ring;
  }
  const service = new AiSuggestionService(
    repo,
    [
      new TaskSuggestionKind(
        tasks as never,
        tasks as never,
        tasks as never,
        {} as never,
        {} as never,
        {} as never,
      ),
    ],
    [meetingAccess],
    rbac as never,
    notifications as never,
    analytics as never,
    chapters as never,
    changeLog,
  );
  service.now = () => NOW;
  return {
    service,
    repo,
    rbac,
    tasks,
    notifications,
    analytics,
    meetingAccess,
    openable,
    changeLog,
  };
}

const taskProposal = (title: string, extra: Record<string, unknown> = {}) => ({
  kind: 'task' as const,
  payload: {
    title,
    assignee_id: ASSIGNEE,
    due_date: '2026-11-14',
    ...extra,
  },
});

async function proposeTen(service: AiSuggestionService) {
  return service.proposeBatch({
    chapterId: CHAPTER,
    batchId: BATCH,
    requestedFor: OFFICER,
    source: {
      type: 'meeting',
      id: MEETING,
      title: 'Chapter meeting',
      text: NOTES,
    },
    proposals: Array.from({ length: 10 }, (_, i) =>
      taskProposal(`Task ${i + 1}`),
    ),
  });
}

const enabledModules = null;
const TEST_KEY_RING = parseAiTextKeyRing(
  `test:${Buffer.alloc(32, 7).toString('base64')}`,
);

describe('AiSuggestionService (#4309)', () => {
  describe('proposeBatch', () => {
    it('saves a batch of ten and sends one push for it, to the member the run acted for', async () => {
      const { service, notifications } = build();
      const { created, dropped } = await proposeTen(service);

      expect(created).toHaveLength(10);
      expect(dropped).toBe(0);
      expect(notifications.notifyMembers).toHaveBeenCalledTimes(1);
      expect(notifications.notifyMembers).toHaveBeenCalledWith(
        CHAPTER,
        [OFFICER],
        {
          title: 'Chapter meeting',
          body: '10 suggested tasks to review',
          priority: 'NORMAL',
          category: 'tasks',
          data: {
            target: {
              screen: 'ai_suggestions',
              batchId: BATCH,
              sourceType: 'meeting',
              sourceId: MEETING,
            },
          },
        },
      );
    });

    it('writes and notifies nothing twice when a run retries its batch', async () => {
      const { service, notifications, repo } = build();
      await proposeTen(service);
      const again = await proposeTen(service);

      expect(again.created).toHaveLength(0);
      expect(repo.rows).toHaveLength(10);
      expect(notifications.notifyMembers).toHaveBeenCalledTimes(1);
    });

    it('still sends the push when a retry finds the rows written but the push never sent', async () => {
      const { service, notifications, repo } = build();
      notifications.notifyMembers.mockRejectedValueOnce(new Error('expo down'));
      await proposeTen(service);
      expect(repo.rows.every((row) => row.notified_at === null)).toBe(true);

      const again = await proposeTen(service);
      expect(again.created).toHaveLength(0);
      expect(notifications.notifyMembers).toHaveBeenCalledTimes(2);
      expect(repo.rows.every((row) => row.notified_at !== null)).toBe(true);

      await proposeTen(service);
      expect(notifications.notifyMembers).toHaveBeenCalledTimes(2);
    });

    it('sends no push when the chapter has the kind’s module off', async () => {
      const { service, notifications, repo } = build({
        chapterModules: { tasks: false },
      });
      await proposeTen(service);
      expect(repo.rows).toHaveLength(10);
      expect(notifications.notifyMembers).not.toHaveBeenCalled();
    });

    it('drops a proposal too large to store instead of failing the batch', async () => {
      const { service } = build();
      const { created, dropped } = await service.proposeBatch({
        chapterId: CHAPTER,
        batchId: BATCH,
        requestedFor: OFFICER,
        source: { type: 'meeting', id: MEETING, title: 'Chapter meeting' },
        proposals: [
          taskProposal('Book the venue'),
          taskProposal('Huge', {
            // Every field within its own limit, but three bytes a character.
            subtasks: Array.from({ length: 20 }, () => '€'.repeat(200)),
            description: '€'.repeat(2000),
          }),
        ],
      });
      expect(created).toHaveLength(1);
      expect(dropped).toBe(1);
    });

    it('sends no push to a member who could accept none of the batch', async () => {
      const { service, notifications } = build();
      await service.proposeBatch({
        chapterId: CHAPTER,
        batchId: BATCH,
        requestedFor: MEMBER,
        source: { type: 'meeting', id: MEETING, title: 'Chapter meeting' },
        proposals: [taskProposal('Book the venue')],
      });
      expect(notifications.notifyMembers).not.toHaveBeenCalled();
    });

    it('keeps a quote only when it appears word for word in the source', async () => {
      const { service } = build();
      const { created } = await service.proposeBatch({
        chapterId: CHAPTER,
        batchId: BATCH,
        requestedFor: OFFICER,
        source: {
          type: 'meeting',
          id: MEETING,
          title: 'Chapter meeting',
          text: NOTES,
        },
        proposals: [
          {
            ...taskProposal('Book the venue'),
            quote: 'Jake will book the venue by Friday.',
          },
          {
            ...taskProposal('Send the invoice'),
            quote: 'The treasurer will send the invoice.',
          },
        ],
      });
      expect(created.map((row) => row.quote)).toEqual([
        'Jake will book the venue by Friday.',
        null,
      ]);
    });

    it('never stores points on a suggested task, and drops a proposal with no title', async () => {
      const { service } = build();
      const { created, dropped } = await service.proposeBatch({
        chapterId: CHAPTER,
        batchId: BATCH,
        requestedFor: OFFICER,
        source: { type: 'meeting', id: MEETING, title: 'Chapter meeting' },
        proposals: [
          taskProposal('Thank Jake', { point_reward: 50 }),
          { kind: 'task', payload: { title: '   ' } },
        ],
      });
      expect(dropped).toBe(1);
      expect(created[0].payload).not.toHaveProperty('point_reward');
    });

    it('records counts, never text', async () => {
      const { service, analytics } = build();
      await proposeTen(service);
      expect(analytics.trackForChapter).toHaveBeenCalledWith(
        'ai-suggestions-proposed',
        CHAPTER,
        { kind: 'task', count: 10 },
      );
    });
  });

  describe('reconcileSource (#4313)', () => {
    const item = (key: string, title: string, extra = {}) => ({
      dedupeKey: key,
      payload: {
        title,
        assignee_id: ASSIGNEE,
        due_date: '2026-11-14',
        ...extra,
      },
      quote: title,
    });
    const reconcile = (
      service: AiSuggestionService,
      proposals: ReturnType<typeof item>[],
      notify?: string[],
    ) =>
      service.reconcileSource({
        chapterId: CHAPTER,
        requestedFor: OFFICER,
        source: {
          type: 'meeting',
          id: MEETING,
          title: 'Chapter meeting',
          text: proposals.map((p) => p.quote).join('\n'),
        },
        kind: 'task',
        proposals,
        notify,
      });

    it('proposes each thing once, however often the source is saved', async () => {
      const { service, repo, notifications } = build();
      const items = [
        item('a', 'Book the venue'),
        item('b', 'Send the invoice'),
      ];
      const first = await reconcile(service, items);
      const second = await reconcile(service, items);

      expect(first.created).toHaveLength(2);
      expect(second).toEqual({ created: [], withdrawn: 0 });
      expect(repo.rows).toHaveLength(2);
      expect(repo.rows.map((row) => row.quote)).toEqual([
        'Book the venue',
        'Send the invoice',
      ]);
      expect(notifications.notifyMembers).toHaveBeenCalledTimes(1);
    });

    it('never proposes again what an officer already accepted or dismissed', async () => {
      const { service, repo, tasks } = build();
      const items = [
        item('a', 'Book the venue'),
        item('b', 'Send the invoice'),
      ];
      const { created } = await reconcile(service, items);
      await service.accept(CHAPTER, OFFICER, created[0].id, { enabledModules });
      await service.dismiss(CHAPTER, OFFICER, created[1].id);

      const again = await reconcile(service, items);

      expect(again).toEqual({ created: [], withdrawn: 0 });
      expect(repo.rows.map((row) => row.status)).toEqual([
        'accepted',
        'dismissed',
      ]);
      expect(tasks.create).toHaveBeenCalledTimes(1);
    });

    it('adds only what is new, and tells only who it is asked to', async () => {
      const { service, repo, notifications } = build();
      await reconcile(service, [item('a', 'Book the venue')]);
      const { created } = await reconcile(
        service,
        [item('a', 'Book the venue'), item('c', 'Order shirts')],
        [],
      );

      expect(created.map((row) => row.dedupe_key)).toEqual(['c']);
      expect(repo.rows).toHaveLength(2);
      expect(notifications.notifyMembers).toHaveBeenCalledTimes(1);
    });

    it('takes back a waiting suggestion whose thing left the source', async () => {
      const { service, repo } = build();
      await reconcile(service, [
        item('a', 'Book the venue'),
        item('b', 'Send the invoice'),
      ]);
      const result = await reconcile(service, [item('a', 'Book the venue')]);

      expect(result.withdrawn).toBe(1);
      expect(repo.rows.map((row) => row.dedupe_key)).toEqual(['a']);
    });

    it('replaces a waiting suggestion whose owner or day changed', async () => {
      const { service, repo } = build();
      await reconcile(service, [item('a', 'Book the venue')]);
      const result = await reconcile(service, [
        item('a', 'Book the venue', { due_date: '2026-11-20' }),
      ]);

      expect(result.withdrawn).toBe(1);
      expect(result.created).toHaveLength(1);
      expect(repo.rows).toHaveLength(1);
      expect(repo.rows[0].payload).toMatchObject({ due_date: '2026-11-20' });
    });

    it('leaves a decided suggestion alone when its thing leaves the source', async () => {
      const { service, repo } = build();
      const { created } = await reconcile(service, [
        item('a', 'Book the venue'),
      ]);
      await service.dismiss(CHAPTER, OFFICER, created[0].id);

      const result = await reconcile(service, []);

      expect(result).toEqual({ created: [], withdrawn: 0 });
      expect(repo.rows).toHaveLength(1);
    });

    it('reads again and writes the rest when another save wrote the same thing first', async () => {
      const { service, repo } = build();
      const listed = repo.listKeyedForSource.getMockImplementation()!;
      // The first read misses a row a concurrent save is about to write.
      repo.listKeyedForSource.mockImplementationOnce(async () => []);
      repo.rows.push({
        ...(await reconcile(build().service, [item('a', 'Book the venue')]))
          .created[0],
        id: '00000000-0000-4000-8000-999999999999',
      });
      repo.listKeyedForSource.mockImplementation(listed);

      const result = await reconcile(service, [
        item('a', 'Book the venue'),
        item('c', 'Order shirts'),
      ]);

      expect(result.created.map((row) => row.dedupe_key)).toEqual(['c']);
      expect(repo.rows.map((row) => row.dedupe_key)).toEqual(['a', 'c']);
    });

    describe('keeps the source order across batches (#5489)', () => {
      /** The waiting rows' keys, in the order a source's list reads them. */
      const inSourceOrder = (repo: FakeRepo) =>
        repo.rows
          .filter((row) => row.status === 'pending')
          .sort((x, y) => (x.source_position ?? 0) - (y.source_position ?? 0))
          .map((row) => [row.dedupe_key, row.source_position]);

      it('numbers a first batch top to bottom', async () => {
        const { service, repo } = build();
        await reconcile(service, [
          item('a', 'Book the venue'),
          item('b', 'Send the invoice'),
          item('c', 'Order shirts'),
        ]);

        expect(inSourceOrder(repo)).toEqual([
          ['a', 0],
          ['b', 1],
          ['c', 2],
        ]);
        expect(repo.setSourcePositions).not.toHaveBeenCalled();
      });

      it('lists a reworded item where it sits, not ahead of the items above it', async () => {
        const { service, repo } = build();
        await reconcile(service, [
          item('a', 'Book the venue'),
          item('b', 'Send the invoice'),
          item('c', 'Order shirts'),
        ]);
        const { created } = await reconcile(service, [
          item('a', 'Book the venue'),
          item('b2', 'Send the invoice to the house corporation'),
          item('c', 'Order shirts'),
        ]);

        expect(created.map((row) => row.dedupe_key)).toEqual(['b2']);
        expect(inSourceOrder(repo)).toEqual([
          ['a', 0],
          ['b2', 1],
          ['c', 2],
        ]);
      });

      it('moves the items below one added above them', async () => {
        const { service, repo } = build();
        await reconcile(service, [
          item('a', 'Book the venue'),
          item('b', 'Send the invoice'),
          item('c', 'Order shirts'),
        ]);
        await reconcile(service, [
          item('a', 'Book the venue'),
          item('d', 'Reserve the van'),
          item('b', 'Send the invoice'),
          item('c', 'Order shirts'),
        ]);

        expect(inSourceOrder(repo)).toEqual([
          ['a', 0],
          ['d', 1],
          ['b', 2],
          ['c', 3],
        ]);
        expect(repo.setSourcePositions).toHaveBeenCalledTimes(1);
        expect(repo.setSourcePositions.mock.calls[0][1]).toEqual([
          expect.objectContaining({ position: 2 }),
          expect.objectContaining({ position: 3 }),
        ]);
      });

      it('numbers rows written before the column on the next save', async () => {
        const { service, repo } = build();
        await reconcile(service, [
          item('a', 'Book the venue'),
          item('b', 'Send the invoice'),
          item('c', 'Order shirts'),
        ]);
        for (const row of repo.rows) row.source_position = null;

        await reconcile(service, [
          item('a', 'Book the venue'),
          item('b2', 'Send the invoice to the house corporation'),
          item('c', 'Order shirts'),
        ]);

        expect(inSourceOrder(repo)).toEqual([
          ['a', 0],
          ['b2', 1],
          ['c', 2],
        ]);
      });

      it('still writes what is new when the order cannot be moved', async () => {
        const { service, repo, notifications } = build();
        await reconcile(service, [
          item('a', 'Book the venue'),
          item('b', 'Send the invoice'),
        ]);
        repo.setSourcePositions.mockRejectedValueOnce(new Error('timeout'));

        const { created } = await reconcile(
          service,
          [
            item('d', 'Reserve the van'),
            item('a', 'Book the venue'),
            item('b', 'Send the invoice'),
          ],
          [OFFICER],
        );

        expect(created.map((row) => row.dedupe_key)).toEqual(['d']);
        expect(created[0].source_position).toBe(0);
        expect(notifications.notifyMembers).toHaveBeenCalledTimes(2);
      });

      it('numbers no place past what one batch may hold', async () => {
        const { service, repo } = build();
        const items = Array.from({ length: 201 }, (_, i) =>
          item(`k${i}`, `Item ${i}`),
        );
        const first = await reconcile(service, items);
        const second = await reconcile(service, items);

        expect(first.created).toHaveLength(200);
        expect(second.created.map((row) => row.dedupe_key)).toEqual(['k200']);
        expect(second.created[0].source_position).toBeNull();
        expect(
          Math.max(...repo.rows.map((row) => row.source_position ?? -1)),
        ).toBe(199);
      });

      it('leaves a decided suggestion where it was', async () => {
        const { service, repo } = build();
        const { created } = await reconcile(service, [
          item('a', 'Book the venue'),
          item('b', 'Send the invoice'),
        ]);
        await service.dismiss(CHAPTER, OFFICER, created[1].id);
        await reconcile(service, [
          item('d', 'Reserve the van'),
          item('a', 'Book the venue'),
          item('b', 'Send the invoice'),
        ]);

        const dismissed = repo.rows.find((row) => row.dedupe_key === 'b');
        expect(dismissed?.source_position).toBe(1);
        expect(inSourceOrder(repo)).toEqual([
          ['d', 0],
          ['a', 1],
        ]);
      });
    });
  });

  describe('listForUser', () => {
    it('lists only what the caller could accept: the permission, the module, and the source', async () => {
      const { service, openable } = build();
      await proposeTen(service);

      const officer = await service.listForUser(CHAPTER, OFFICER, {
        enabledModules,
      });
      expect(officer.items).toHaveLength(10);

      const member = await service.listForUser(CHAPTER, MEMBER, {
        enabledModules,
      });
      expect(member.items).toHaveLength(0);

      const tasksOff = await service.listForUser(CHAPTER, OFFICER, {
        enabledModules: { tasks: false },
      });
      expect(tasksOff.items).toHaveLength(0);

      openable.delete(MEETING);
      const cantOpen = await service.listForUser(CHAPTER, OFFICER, {
        enabledModules,
      });
      expect(cantOpen.items).toHaveLength(0);
    });

    it('shows a source type with no access checker to nobody, not even the wildcard', async () => {
      const { service, repo } = build({ permissions: { [OFFICER]: ['*'] } });
      await service.proposeBatch({
        chapterId: CHAPTER,
        batchId: BATCH,
        requestedFor: OFFICER,
        source: { type: 'channel', id: MEETING, title: 'general' },
        proposals: [taskProposal('Book the venue')],
      });
      expect(repo.rows).toHaveLength(1);
      const list = await service.listForUser(CHAPTER, OFFICER, {
        enabledModules,
      });
      expect(list.items).toHaveLength(0);
    });

    it('says when there are more than one list returns', async () => {
      const { service } = build();
      await service.proposeBatch({
        chapterId: CHAPTER,
        batchId: BATCH,
        requestedFor: OFFICER,
        source: { type: 'meeting', id: MEETING, title: 'Chapter meeting' },
        proposals: Array.from({ length: AI_SUGGESTION_LIST_LIMIT }, (_, i) =>
          taskProposal(`T${i}`),
        ),
      });
      await service.proposeBatch({
        chapterId: CHAPTER,
        batchId: '88888888-8888-4888-8888-888888888888',
        requestedFor: OFFICER,
        source: { type: 'meeting', id: MEETING, title: 'Chapter meeting' },
        proposals: [taskProposal('One more')],
      });
      const list = await service.listForUser(CHAPTER, OFFICER, {
        enabledModules,
      });
      expect(list.items).toHaveLength(AI_SUGGESTION_LIST_LIMIT);
      expect(list.has_more).toBe(true);
    });

    it('reads past a full page of suggestions the caller can’t open', async () => {
      const OTHER = '99999999-9999-4999-8999-999999999999';
      const { service } = build();
      await service.proposeBatch({
        chapterId: CHAPTER,
        batchId: BATCH,
        requestedFor: OFFICER,
        source: { type: 'meeting', id: OTHER, title: 'Exec meeting' },
        proposals: Array.from({ length: AI_SUGGESTION_LIST_LIMIT }, (_, i) =>
          taskProposal(`Exec ${i}`),
        ),
      });
      await service.proposeBatch({
        chapterId: CHAPTER,
        batchId: '88888888-8888-4888-8888-888888888888',
        requestedFor: OFFICER,
        source: { type: 'meeting', id: MEETING, title: 'Chapter meeting' },
        proposals: [taskProposal('Mine')],
      });
      const list = await service.listForUser(CHAPTER, OFFICER, {
        enabledModules,
      });
      expect(list.items.map((row) => row.payload.title)).toEqual(['Mine']);
      expect(list.has_more).toBe(false);
    });
  });

  describe('findVisible (#4315)', () => {
    it('finds a pending suggestion the caller could see, and nothing else', async () => {
      const { service, repo, openable } = build();
      await proposeTen(service);
      const [first, second] = repo.rows;
      await expect(
        service.findVisible(CHAPTER, first.id, OFFICER, enabledModules),
      ).resolves.toEqual(expect.objectContaining({ id: first.id }));
      // Not the member without the kind's permission.
      await expect(
        service.findVisible(CHAPTER, first.id, MEMBER, enabledModules),
      ).resolves.toBeNull();
      // Not one already decided, nor one run out.
      first.status = 'dismissed';
      await expect(
        service.findVisible(CHAPTER, first.id, OFFICER, enabledModules),
      ).resolves.toBeNull();
      second.expires_at = NOW.toISOString();
      await expect(
        service.findVisible(CHAPTER, second.id, OFFICER, enabledModules),
      ).resolves.toBeNull();
      // Not one whose minutes the caller can no longer open.
      openable.delete(MEETING);
      await expect(
        service.findVisible(CHAPTER, repo.rows[2].id, OFFICER, enabledModules),
      ).resolves.toBeNull();
    });
  });

  describe('accept', () => {
    it('creates the task through the task service, as the accepter, with no points and no chat card', async () => {
      const { service, tasks, repo } = build();
      const { created } = await proposeTen(service);

      const decided = await service.accept(CHAPTER, OFFICER, created[0].id, {
        enabledModules,
      });

      expect(tasks.create).toHaveBeenCalledWith({
        chapter_id: CHAPTER,
        title: 'Task 1',
        description: null,
        assignee_id: ASSIGNEE,
        assignee_ids: null,
        audience: null,
        audience_role_id: null,
        audience_group_id: null,
        created_by: OFFICER,
        due_date: '2026-11-14',
        due_at: null,
        subtasks: [],
        point_reward: null,
        // The minutes it came from, by id (#5562).
        meeting_id: MEETING,
      });
      const call = tasks.create.mock.calls[0][0] as unknown as Record<
        string,
        unknown
      >;
      expect(call).not.toHaveProperty('channel_id');
      expect(decided.result).toEqual({
        kind: 'task',
        id: '77777777-7777-4777-8777-777777777777',
      });
      const stored = repo.rows.find((row) => row.id === created[0].id)!;
      expect(stored).toMatchObject({
        status: 'accepted',
        decided_by: OFFICER,
        edited: false,
        result_id: '77777777-7777-4777-8777-777777777777',
        payload: {},
        quote: null,
      });
    });

    it('refuses someone who lacks the permission now, even if they held it when it was made', async () => {
      const permissions = { [OFFICER]: ['members:view', 'tasks:manage'] };
      const { service, tasks } = build({ permissions });
      const { created } = await proposeTen(service);

      permissions[OFFICER] = ['members:view']; // the role was taken away
      await expect(
        service.accept(CHAPTER, OFFICER, created[0].id, { enabledModules }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(tasks.create).not.toHaveBeenCalled();
    });

    it('reads as missing to someone who can no longer open its source', async () => {
      const { service, openable } = build();
      const { created } = await proposeTen(service);
      openable.delete(MEETING);
      await expect(
        service.accept(CHAPTER, OFFICER, created[0].id, { enabledModules }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('applies the officer’s edits and records that it was edited', async () => {
      const { service, tasks, analytics, repo } = build();
      const { created } = await proposeTen(service);
      await service.accept(CHAPTER, OFFICER, created[0].id, {
        enabledModules,
        edits: {
          kind: 'task',
          fields: { title: 'Book the hall', subtasks: ['Call', 'Pay deposit'] },
        },
      });
      expect(tasks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Book the hall',
          subtasks: ['Call', 'Pay deposit'],
        }),
      );
      expect(repo.rows.find((row) => row.id === created[0].id)!.edited).toBe(
        true,
      );
      expect(analytics.track).toHaveBeenCalledWith(
        'ai-suggestion-accepted',
        OFFICER,
        {
          chapterId: CHAPTER,
          properties: { kind: 'task', edited: true },
        },
      );
    });

    it('asks for an owner before it changes anything when none was suggested', async () => {
      const { service, tasks, repo } = build();
      const { created } = await service.proposeBatch({
        chapterId: CHAPTER,
        batchId: BATCH,
        requestedFor: OFFICER,
        source: { type: 'meeting', id: MEETING, title: 'Chapter meeting' },
        proposals: [
          {
            kind: 'task',
            payload: { title: 'Order shirts', due_date: '2026-11-20' },
          },
        ],
      });
      await expect(
        service.accept(CHAPTER, OFFICER, created[0].id, { enabledModules }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(tasks.create).not.toHaveBeenCalled();
      expect(repo.rows[0].status).toBe('pending');

      await service.accept(CHAPTER, OFFICER, created[0].id, {
        enabledModules,
        edits: { kind: 'task', fields: { assignee_id: ASSIGNEE } },
      });
      expect(tasks.create).toHaveBeenCalledWith(
        expect.objectContaining({
          assignee_id: ASSIGNEE,
          due_date: '2026-11-20',
        }),
      );
    });

    it('puts the suggestion back, text and all, when the task service refuses', async () => {
      const { service, tasks, repo } = build();
      const { created } = await proposeTen(service);
      tasks.create.mockRejectedValueOnce(
        new BadRequestException('Assignee must be a member of the chapter'),
      );
      await expect(
        service.accept(CHAPTER, OFFICER, created[0].id, { enabledModules }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repo.rows[0]).toMatchObject({
        status: 'pending',
        decided_by: null,
        payload: expect.objectContaining({ title: 'Task 1' }),
      });
    });

    it('answers a double tap with the first outcome, and someone else with a 409', async () => {
      const permissions = {
        [OFFICER]: ['tasks:manage'],
        [MEMBER]: ['tasks:manage'],
      };
      const { service, tasks } = build({ permissions });
      const { created } = await proposeTen(service);
      const first = await service.accept(CHAPTER, OFFICER, created[0].id, {
        enabledModules,
      });
      const again = await service.accept(CHAPTER, OFFICER, created[0].id, {
        enabledModules,
      });
      expect(again.result).toEqual(first.result);
      expect(tasks.create).toHaveBeenCalledTimes(1);

      await expect(
        service.accept(CHAPTER, MEMBER, created[0].id, { enabledModules }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('holds the suggestion, text and all, while the task is made, and turns away a second tap meanwhile', async () => {
      const { service, tasks, repo } = build();
      const { created } = await proposeTen(service);
      let finish: (task: { id: string; title: string }) => void = () =>
        undefined;
      tasks.create.mockImplementationOnce(
        () =>
          new Promise<{ id: string; title: string }>((resolve) => {
            finish = resolve;
          }),
      );

      const first = service.accept(CHAPTER, OFFICER, created[0].id, {
        enabledModules,
      });
      await new Promise((resolve) => setImmediate(resolve));
      expect(repo.rows[0]).toMatchObject({
        status: 'accepting',
        payload: expect.objectContaining({ title: 'Task 1' }),
      });
      await expect(
        service.accept(CHAPTER, OFFICER, created[0].id, { enabledModules }),
      ).rejects.toMatchObject({
        response: { code: 'ai.suggestion.accepting' },
      });
      await expect(
        service.dismiss(CHAPTER, OFFICER, created[0].id),
      ).rejects.toMatchObject({
        response: { code: 'ai.suggestion.accepting' },
      });

      finish({ id: '77777777-7777-4777-8777-777777777777', title: 'Task 1' });
      const decided = await first;
      expect(decided.suggestion).toMatchObject({
        status: 'accepted',
        payload: {},
        result_id: '77777777-7777-4777-8777-777777777777',
      });
      expect(tasks.create).toHaveBeenCalledTimes(1);
    });

    it('refuses when the tasks module is off', async () => {
      const { service, tasks } = build();
      const { created } = await proposeTen(service);
      await expect(
        service.accept(CHAPTER, OFFICER, created[0].id, {
          enabledModules: { tasks: false },
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(tasks.create).not.toHaveBeenCalled();
    });
  });

  describe('dismiss and decideMany', () => {
    it('dismisses without making anything, and empties its text', async () => {
      const { service, tasks, repo, analytics } = build();
      const { created } = await proposeTen(service);
      const decided = await service.dismiss(CHAPTER, OFFICER, created[0].id);
      expect(decided.result).toBeNull();
      expect(tasks.create).not.toHaveBeenCalled();
      expect(repo.rows[0]).toMatchObject({
        status: 'dismissed',
        payload: {},
        quote: null,
      });
      expect(analytics.track).toHaveBeenCalledWith(
        'ai-suggestion-dismissed',
        OFFICER,
        {
          chapterId: CHAPTER,
          properties: { kind: 'task' },
        },
      );
    });

    it('decides a review screen’s worth at once, each with its own outcome', async () => {
      const { service, tasks } = build();
      const { created } = await proposeTen(service);
      await service.dismiss(CHAPTER, OFFICER, created[2].id);
      const outcomes = await service.decideMany(
        CHAPTER,
        OFFICER,
        [
          { id: created[0].id, action: 'accept' },
          { id: created[1].id, action: 'dismiss' },
          { id: created[2].id, action: 'accept' },
        ],
        enabledModules,
      );
      expect(outcomes.map((o) => o.ok)).toEqual([true, true, false]);
      expect(outcomes[2]).toMatchObject({
        status: 409,
        code: 'ai.suggestion.decided',
      });
      expect(tasks.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('handleElsewhere (#5790)', () => {
    function handling() {
      const made: { id: string; text: string }[] = [];
      return {
        made,
        options: {
          reason: 'to_agenda' as const,
          accepts: (row: AiSuggestion) => row.kind === 'task',
          findMade: jest.fn(
            async (row: AiSuggestion) =>
              made.find((entry) => entry.id === `made-${row.id}`) ?? null,
          ),
          make: jest.fn(async (row: AiSuggestion) => {
            const entry = {
              id: `made-${row.id}`,
              text: String(row.payload.title),
            };
            made.push(entry);
            return entry;
          }),
          unmake: jest.fn(async (entry: { id: string }) => {
            made.splice(
              made.findIndex((m) => m.id === entry.id),
              1,
            );
          }),
        },
      };
    }

    it('makes the thing from the text, then closes the suggestion as dismissed, not a task', async () => {
      const { service, tasks, repo, analytics } = build();
      const { created } = await proposeTen(service);
      const { made, options } = handling();
      const result = await service.handleElsewhere(
        CHAPTER,
        OFFICER,
        created[0].id,
        options,
      );
      expect(result).toEqual({ id: `made-${created[0].id}`, text: 'Task 1' });
      expect(made).toHaveLength(1);
      expect(tasks.create).not.toHaveBeenCalled();
      expect(repo.rows[0]).toMatchObject({ status: 'dismissed', payload: {} });
      expect(analytics.track).toHaveBeenCalledWith(
        'ai-suggestion-dismissed',
        OFFICER,
        {
          chapterId: CHAPTER,
          properties: { kind: 'task', reason: 'to_agenda' },
        },
      );
    });

    it('answers a repeat with what was made, once', async () => {
      const { service } = build();
      const { created } = await proposeTen(service);
      const { made, options } = handling();
      await service.handleElsewhere(CHAPTER, OFFICER, created[0].id, options);
      const again = await service.handleElsewhere(
        CHAPTER,
        OFFICER,
        created[0].id,
        options,
      );
      expect(again.id).toBe(`made-${created[0].id}`);
      expect(made).toHaveLength(1);
      expect(options.make).toHaveBeenCalledTimes(1);
    });

    it('refuses a suggestion already made a task, and makes nothing', async () => {
      const { service } = build();
      const { created } = await proposeTen(service);
      await service.accept(CHAPTER, OFFICER, created[0].id, { enabledModules });
      const { made, options } = handling();
      await expect(
        service.handleElsewhere(CHAPTER, OFFICER, created[0].id, options),
      ).rejects.toMatchObject({
        response: { code: 'ai.suggestion.decided' },
      });
      expect(made).toHaveLength(0);
    });

    it('takes back what it made when an accept wins the race', async () => {
      const { service, repo } = build();
      const { created } = await proposeTen(service);
      const { made, options } = handling();
      repo.claim.mockImplementationOnce(async (_c, id) => {
        const row = repo.rows.find((r) => r.id === id)!;
        Object.assign(row, { status: 'accepting', decided_by: MEMBER });
        return null;
      });
      await expect(
        service.handleElsewhere(CHAPTER, OFFICER, created[0].id, options),
      ).rejects.toMatchObject({
        response: { code: 'ai.suggestion.accepting' },
      });
      expect(options.unmake).toHaveBeenCalledTimes(1);
      expect(made).toHaveLength(0);
    });

    it('undoes: puts the suggestion back with its words, then takes back what was made', async () => {
      const { service, repo } = build();
      const { created } = await proposeTen(service);
      const { made, options } = handling();
      await service.handleElsewhere(CHAPTER, OFFICER, created[0].id, options);
      await service.undoHandled(CHAPTER, OFFICER, created[0].id, {
        findMade: options.findMade,
        mayUndo: async () => undefined,
        wordsOf: () => ({ payload: { title: 'Task 1' }, quote: 'Task 1' }),
        unmake: options.unmake,
      });
      expect(repo.rows[0]).toMatchObject({
        status: 'pending',
        payload: { title: 'Task 1' },
        quote: 'Task 1',
        decided_by: null,
      });
      expect(made).toHaveLength(0);
      // A second Undo finds it waiting and changes nothing.
      await service.undoHandled(CHAPTER, OFFICER, created[0].id, {
        findMade: options.findMade,
        mayUndo: async () => undefined,
        wordsOf: () => ({ payload: {}, quote: null }),
        unmake: options.unmake,
      });
      expect(options.unmake).toHaveBeenCalledTimes(1);
    });

    it('answers a repeat even though the decided row has no text left to check', async () => {
      const { service } = build();
      const { created } = await proposeTen(service);
      const { options } = handling();
      // As the real caller does: it can only judge a row that still has text.
      const needsText = {
        ...options,
        accepts: (row: AiSuggestion) => typeof row.payload.title === 'string',
      };
      await service.handleElsewhere(CHAPTER, OFFICER, created[0].id, needsText);
      const again = await service.handleElsewhere(
        CHAPTER,
        OFFICER,
        created[0].id,
        needsText,
      );
      expect(again.id).toBe(`made-${created[0].id}`);
    });

    it('closes the suggestion again when taking the thing back fails', async () => {
      const { service, repo } = build();
      const { created } = await proposeTen(service);
      const { options } = handling();
      await service.handleElsewhere(CHAPTER, OFFICER, created[0].id, options);
      await expect(
        service.undoHandled(CHAPTER, OFFICER, created[0].id, {
          findMade: options.findMade,
          mayUndo: async () => undefined,
          wordsOf: () => ({ payload: { title: 'Task 1' }, quote: null }),
          unmake: async () => {
            throw new Error('db down');
          },
        }),
      ).rejects.toThrow('db down');
      expect(repo.rows[0].status).toBe('dismissed');
    });

    it('refuses Undo once the kept words are gone, leaving everything as it was', async () => {
      const { service, repo } = build();
      const { created } = await proposeTen(service);
      const { made, options } = handling();
      await service.handleElsewhere(CHAPTER, OFFICER, created[0].id, options);
      await expect(
        service.undoHandled(CHAPTER, OFFICER, created[0].id, {
          findMade: options.findMade,
          mayUndo: async () => undefined,
          wordsOf: () => null,
          unmake: options.unmake,
        }),
      ).rejects.toMatchObject({ response: { code: 'ai.suggestion.decided' } });
      expect(repo.rows[0].status).toBe('dismissed');
      expect(made).toHaveLength(1);
    });

    it('refuses a kind it can’t handle, and a member who may not decide it', async () => {
      const { service } = build();
      const { created } = await proposeTen(service);
      const { options } = handling();
      await expect(
        service.handleElsewhere(CHAPTER, OFFICER, created[0].id, {
          ...options,
          accepts: () => false,
        }),
      ).rejects.toMatchObject({
        response: { code: 'ai.suggestion.not_handled_here' },
      });
      await expect(
        service.handleElsewhere(CHAPTER, MEMBER, created[0].id, options),
      ).rejects.toMatchObject({
        response: { code: 'ai.suggestion.forbidden' },
      });
      expect(options.make).not.toHaveBeenCalled();
    });
  });

  describe('expireDue', () => {
    it('expires what nobody decided, empties its text, and counts it without text', async () => {
      const { service, repo, analytics } = build();
      await proposeTen(service);
      service.now = () => new Date(NOW.getTime() + 15 * 24 * 60 * 60 * 1000);

      expect(await service.expireDue()).toBe(10);
      expect(
        repo.rows.every(
          (row) => row.status === 'expired' && row.quote === null,
        ),
      ).toBe(true);
      expect(analytics.trackForChapter).toHaveBeenCalledWith(
        'ai-suggestions-expired',
        CHAPTER,
        {
          kind: 'task',
          count: 10,
        },
      );
    });

    it('puts back an accept the API never finished, after ten minutes', async () => {
      const { service, repo } = build();
      const { created } = await proposeTen(service);
      Object.assign(repo.rows[0], {
        status: 'accepting',
        decided_by: OFFICER,
        decided_at: NOW.toISOString(),
      });

      service.now = () => new Date(NOW.getTime() + 60 * 1000);
      expect(await service.releaseStaleAccepts()).toBe(0);

      service.now = () =>
        new Date(NOW.getTime() + AI_SUGGESTION_STALE_ACCEPT_MS + 1000);
      expect(await service.releaseStaleAccepts()).toBe(1);
      expect(repo.rows[0]).toMatchObject({
        status: 'pending',
        decided_by: null,
        payload: expect.objectContaining({ title: 'Task 1' }),
      });
      await service.accept(CHAPTER, OFFICER, created[0].id, { enabledModules });
      expect(repo.rows[0].status).toBe('accepted');
    });

    it('refuses to accept one whose time is up before the sweep reaches it', async () => {
      const { service } = build();
      const { created } = await proposeTen(service);
      service.now = () => new Date(NOW.getTime() + 15 * 24 * 60 * 60 * 1000);
      await expect(
        service.accept(CHAPTER, OFFICER, created[0].id, { enabledModules }),
      ).rejects.toMatchObject({ response: { code: 'ai.suggestion.expired' } });
    });
  });
});

describe("a member's own request as a source (#718)", () => {
  const OTHER_OFFICER = '88888888-8888-4888-8888-888888888888';

  function buildRequests() {
    const repo = new FakeRepo();
    const held = ['members:view', 'tasks:manage'];
    const rbac = {
      getEffectivePermissions: jest.fn(async () => held),
      memberHasAnyPermission: jest.fn(async () => true),
    };
    const tasks = {
      create: jest.fn(async (input: { title: string }) => ({
        id: '77777777-7777-4777-8777-777777777777',
        ...input,
      })),
    };
    const analytics = {
      track: jest.fn(async () => undefined),
      trackForChapter: jest.fn(async () => undefined),
    };
    const service = new AiSuggestionService(
      repo,
      [
        new TaskSuggestionKind(
          tasks as never,
          tasks as never,
          tasks as never,
          {} as never,
          {} as never,
          {} as never,
        ),
      ],
      [new RequestSuggestionSource()],
      rbac as never,
      { notifyMembers: jest.fn(async () => undefined) } as never,
      analytics as never,
      {
        findById: jest.fn(async () => ({ id: CHAPTER, enabled_modules: {} })),
      } as never,
    );
    service.now = () => NOW;
    return { service, repo, tasks, analytics };
  }

  const ask = (service: AiSuggestionService, userId: string, title: string) =>
    service.proposeBatch({
      chapterId: CHAPTER,
      batchId: `${userId.slice(0, 8)}-0000-4000-8000-${String(title.length).padStart(12, '0')}`,
      requestedFor: userId,
      source: { type: 'request', id: userId, title: 'Frapp Intelligence' },
      proposals: [taskProposal(title)],
      notify: [],
      expiresWithinDays: 1,
    });

  it('is gone in a day, whatever its kind allows', async () => {
    const { service } = buildRequests();
    const { created } = await ask(service, OFFICER, 'Book the bus');
    expect(created[0].expires_at).toBe(
      new Date(NOW.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    );
  });

  it('can be opened and accepted by the member who asked, and by nobody else', async () => {
    const { service, tasks } = buildRequests();
    const { created } = await ask(service, OFFICER, 'Book the bus');
    const source = { type: 'request' as const, id: OFFICER };

    const theirs = await service.listForUser(CHAPTER, OTHER_OFFICER, {
      enabledModules,
      source,
    });
    expect(theirs.items).toHaveLength(0);
    await expect(
      service.accept(CHAPTER, OTHER_OFFICER, created[0].id, { enabledModules }),
    ).rejects.toMatchObject({ response: { code: 'ai.suggestion.not_found' } });
    await expect(
      service.dismiss(CHAPTER, OTHER_OFFICER, created[0].id),
    ).rejects.toMatchObject({ response: { code: 'ai.suggestion.not_found' } });
    expect(tasks.create).not.toHaveBeenCalled();

    const mine = await service.listForUser(CHAPTER, OFFICER, {
      enabledModules,
      source,
    });
    expect(mine.items).toHaveLength(1);
    await service.accept(CHAPTER, OFFICER, created[0].id, { enabledModules });
    expect(tasks.create).toHaveBeenCalledTimes(1);
  });

  it('stays out of the Suggested list, even for the member who asked', async () => {
    const { service } = buildRequests();
    await ask(service, OFFICER, 'Book the bus');
    const all = await service.listForUser(CHAPTER, OFFICER, { enabledModules });
    expect(all.items).toHaveLength(0);
  });

  it("withdrawSource takes back one member's waiting request and no other", async () => {
    const { service, repo, analytics } = buildRequests();
    await ask(service, OFFICER, 'Book the bus');
    await ask(service, OTHER_OFFICER, 'Order shirts');
    expect(
      await service.withdrawSource(CHAPTER, { type: 'request', id: OFFICER }),
    ).toBe(1);
    expect(repo.rows.map((row) => row.source_id)).toEqual([OTHER_OFFICER]);
    expect(analytics.trackForChapter).toHaveBeenCalledWith(
      'ai-suggestions-withdrawn',
      CHAPTER,
      { kind: 'task', count: 1 },
    );
    expect(
      await service.withdrawSource(CHAPTER, { type: 'request', id: OFFICER }),
    ).toBe(0);
  });
});

describe('askCardStates (#7740)', () => {
  const OTHER = '88888888-8888-4888-8888-888888888888';

  function build(held: string[] = ['members:view', 'tasks:manage']) {
    const repo = new FakeRepo();
    const rbac = {
      getEffectivePermissions: jest.fn(async () => held),
      memberHasAnyPermission: jest.fn(async () => true),
    };
    const service = new AiSuggestionService(
      repo,
      [
        new TaskSuggestionKind(
          {} as never,
          {} as never,
          {} as never,
          {} as never,
          {} as never,
          {} as never,
        ),
      ],
      [new RequestSuggestionSource()],
      rbac as never,
      { notifyMembers: jest.fn(async () => undefined) } as never,
      {
        track: jest.fn(async () => undefined),
        trackForChapter: jest.fn(async () => undefined),
      } as never,
      {
        findById: jest.fn(async () => ({ id: CHAPTER, enabled_modules: {} })),
      } as never,
    );
    service.now = () => NOW;
    return { service, repo, rbac };
  }

  // One answer, two cards: what Paul's two-card ask made.
  const askTwo = (service: AiSuggestionService, userId: string) =>
    service.proposeBatch({
      chapterId: CHAPTER,
      batchId: BATCH,
      requestedFor: userId,
      source: { type: 'request', id: userId, title: 'Frapp Intelligence' },
      proposals: [taskProposal('Cabinet meeting'), taskProposal('Academy')],
      notify: [],
      expiresWithinDays: 1,
    });

  const states = (
    service: AiSuggestionService,
    userId: string,
    ids: string[],
  ) => service.askCardStates(CHAPTER, userId, ids, enabledModules);

  beforeEach(() => jest.mocked(Sentry.captureMessage).mockClear());

  it("keeps both of an answer's cards on the asker's list until decided", async () => {
    const { service } = build();
    const { created } = await askTwo(service, OFFICER);
    expect(created).toHaveLength(2);
    const list = await service.listForUser(CHAPTER, OFFICER, {
      enabledModules,
      source: { type: 'request', id: OFFICER },
    });
    expect(list.items.map((row) => row.id).sort()).toEqual(
      created.map((row) => row.id).sort(),
    );
  });

  it('hands back a waiting card whole, so it is drawn live, and reports the miss by kind alone', async () => {
    const { service } = build();
    const { created } = await askTwo(service, OFFICER);
    const answer = await states(
      service,
      OFFICER,
      created.map((row) => row.id),
    );
    expect(answer.map(({ id, state }) => ({ id, state }))).toEqual(
      created.map((row) => ({ id: row.id, state: 'pending' })),
    );
    expect(answer.map((item) => item.suggestion?.id)).toEqual(
      created.map((row) => row.id),
    );
    expect(Sentry.captureMessage).toHaveBeenCalledTimes(2);
    expect(Sentry.captureMessage).toHaveBeenCalledWith(
      'Waiting Ask card missing from the asker’s list',
      expect.objectContaining({
        tags: { kind: 'task' },
        fingerprint: ['ai-ask-card-missing-from-list'],
      }),
    );
  });

  it('says how each card ended: decided, run out, or out of reach', async () => {
    const { service, repo, rbac } = build();
    const { created } = await askTwo(service, OFFICER);
    const [first, second] = created;
    repo.rows[0].status = 'dismissed';
    repo.rows[1].expires_at = new Date(NOW.getTime() - 1).toISOString();
    expect(await states(service, OFFICER, [first.id, second.id])).toEqual([
      { id: first.id, state: 'dismissed', suggestion: null },
      { id: second.id, state: 'expired', suggestion: null },
    ]);

    repo.rows[0].status = 'accepted';
    repo.rows[1].expires_at = created[1].expires_at;
    rbac.getEffectivePermissions.mockResolvedValue(['members:view']);
    expect(await states(service, OFFICER, [first.id, second.id])).toEqual([
      { id: first.id, state: 'accepted', suggestion: null },
      { id: second.id, state: 'unavailable', suggestion: null },
    ]);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it('calls a card being confirmed waiting, even past its day, without the card or a report', async () => {
    const { service, repo } = build();
    const { created } = await askTwo(service, OFFICER);
    repo.rows[0].status = 'accepting';
    repo.rows[0].expires_at = new Date(NOW.getTime() - 1).toISOString();
    expect(await states(service, OFFICER, [created[0].id])).toEqual([
      { id: created[0].id, state: 'pending', suggestion: null },
    ]);
    expect(Sentry.captureMessage).not.toHaveBeenCalled();
  });

  it("tells nothing about another member's cards", async () => {
    const { service } = build();
    const { created } = await askTwo(service, OFFICER);
    expect(
      await states(
        service,
        OTHER,
        created.map((row) => row.id),
      ),
    ).toEqual([]);
  });
});

describe('verifiedQuote', () => {
  it('keeps only an exact, non-empty, bounded span of the source', () => {
    expect(verifiedQuote('book the venue', NOTES)).toBe('book the venue');
    expect(verifiedQuote('Book the venue', NOTES)).toBeNull();
    expect(verifiedQuote('', NOTES)).toBeNull();
    expect(verifiedQuote('book the venue', null)).toBeNull();
    expect(verifiedQuote('x'.repeat(1001), 'x'.repeat(2000))).toBeNull();
  });
});

const WINDOW = { days: 30, limit: 80 };

describe('AiSuggestionService change log (Paul, 2026-11-22)', () => {
  async function proposeOne(
    service: AiSuggestionService,
    request: string | null = 'make a task to book the venue',
  ) {
    const { created } = await service.proposeBatch({
      chapterId: CHAPTER,
      batchId: BATCH,
      requestedFor: OFFICER,
      askId: '99999999-9999-4999-8999-999999999999',
      request,
      source: { type: 'meeting', id: MEETING, title: 'Chapter meeting' },
      proposals: [
        taskProposal('Book the venue', { description: 'Call the hall' }),
      ],
    });
    return created[0];
  }

  it('logs, field by field, what the officer changed, linked to the Ask turn', async () => {
    const { service, repo, analytics } = build({
      changeLog: { consent: 'yes', key: true },
    });
    const suggestion = await proposeOne(service);
    expect(suggestion.request_sealed).toMatch(/^v1\.test\./);

    await service.accept(CHAPTER, OFFICER, suggestion.id, {
      edits: {
        kind: 'task',
        fields: { title: 'Book the venue by Friday', due_date: '2026-11-16' },
      },
      enabledModules,
    });

    expect(repo.changes).toHaveLength(1);
    const change = repo.changes[0];
    expect(change).toMatchObject({
      suggestion_id: suggestion.id,
      chapter_id: CHAPTER,
      decided_by: OFFICER,
      member_id: `member-of-${OFFICER}`,
      ask_id: '99999999-9999-4999-8999-999999999999',
      decision: 'accepted',
      via: 'card',
    });
    expect(change.fields).toMatchObject({
      title: { verdict: 'changed' },
      description: { verdict: 'kept' },
      assignee_ids: {
        verdict: 'kept',
        proposed: [ASSIGNEE],
        saved: [ASSIGNEE],
      },
      due_date: { verdict: 'changed', delta_minutes: 2 * 24 * 60 },
    });
    // No words outside the sealed column.
    expect(JSON.stringify(change.fields)).not.toContain('venue');

    const words = JSON.parse(
      openAiText(
        TEST_KEY_RING,
        change.words_sealed!,
        aiSuggestionChangeContext(suggestion.id),
      ),
    ) as AiSuggestionChangeWords;
    expect(words).toEqual({
      request: 'make a task to book the venue',
      proposed: expect.objectContaining({
        title: 'Book the venue',
        description: 'Call the hall',
      }),
      saved: expect.objectContaining({
        title: 'Book the venue by Friday',
        description: 'Call the hall',
      }),
    });

    expect(analytics.track).toHaveBeenCalledWith(
      'ai-suggestion-accepted',
      OFFICER,
      expect.objectContaining({
        properties: expect.objectContaining({
          changed_fields: 'title,due_date',
          changed_field_count: 2,
        }),
      }),
    );
  });

  it('keeps no words for a decider who has not said yes to Frapp Intelligence', async () => {
    const { service, repo } = build({
      changeLog: { consent: null, key: true },
    });
    const suggestion = await proposeOne(service);
    await service.accept(CHAPTER, OFFICER, suggestion.id, { enabledModules });
    expect(repo.changes[0].words_sealed).toBeNull();
    expect(repo.changes[0].fields).toMatchObject({
      title: { verdict: 'kept' },
    });
  });

  it('keeps no words, and seals no question, without a key', async () => {
    const { service, repo } = build({
      changeLog: { consent: 'yes', key: false },
    });
    const suggestion = await proposeOne(service);
    expect(suggestion.request_sealed).toBeNull();
    await service.dismiss(CHAPTER, OFFICER, suggestion.id);
    expect(repo.changes[0]).toMatchObject({
      decision: 'dismissed',
      via: null,
      fields: {},
      words_sealed: null,
    });
  });

  it('logs a dismissal with the proposal sealed, and empties the question on the card', async () => {
    const { service, repo } = build({
      changeLog: { consent: 'yes', key: true },
    });
    const suggestion = await proposeOne(service);
    await service.dismiss(CHAPTER, OFFICER, suggestion.id);
    const stored = repo.rows.find((r) => r.id === suggestion.id)!;
    expect(stored.request_sealed).toBeNull();
    const words = JSON.parse(
      openAiText(
        TEST_KEY_RING,
        repo.changes[0].words_sealed!,
        aiSuggestionChangeContext(suggestion.id),
      ),
    ) as AiSuggestionChangeWords;
    expect(words.saved).toEqual({});
    expect(words.proposed.title).toBe('Book the venue');
  });

  it('logs an expired suggestion, and forgets change logs after 90 days', async () => {
    const { service, repo } = build({
      changeLog: { consent: 'yes', key: true },
    });
    const suggestion = await proposeOne(service);
    service.now = () => new Date(NOW.getTime() + 30 * 24 * 60 * 60 * 1000);
    await service.expireDue();
    expect(repo.changes[0]).toMatchObject({
      suggestion_id: suggestion.id,
      decision: 'expired',
      decided_by: null,
    });
    service.now = () => new Date(NOW.getTime() + 200 * 24 * 60 * 60 * 1000);
    expect(await service.deleteExpiredChanges()).toBe(1);
  });

  it('seals neither the question nor the words of a card drawn from chat', async () => {
    const { service, repo } = build({
      changeLog: { consent: 'yes', key: true },
    });
    const { created } = await service.proposeBatch({
      chapterId: CHAPTER,
      batchId: BATCH,
      requestedFor: OFFICER,
      request: 'make a task from what Sam said',
      drewOnChat: true,
      source: { type: 'meeting', id: MEETING, title: 'Chapter meeting' },
      proposals: [taskProposal('Book the venue')],
    });
    expect(created[0]).toMatchObject({
      request_sealed: null,
      drew_on_chat: true,
    });
    await service.dismiss(CHAPTER, OFFICER, created[0].id);
    expect(repo.changes[0]).toMatchObject({
      decision: 'dismissed',
      words_sealed: null,
    });
  });

  it('logs a suggestion sent to the agenda as dismissed', async () => {
    const { service, repo } = build({
      changeLog: { consent: 'yes', key: true },
    });
    const suggestion = await proposeOne(service);
    await service.handleElsewhere(CHAPTER, OFFICER, suggestion.id, {
      reason: 'to_agenda',
      accepts: () => true,
      findMade: async () => null,
      make: async () => ({ id: 'item' }),
      unmake: async () => undefined,
    });
    expect(repo.changes).toEqual([
      expect.objectContaining({
        suggestion_id: suggestion.id,
        decision: 'dismissed',
        decided_by: OFFICER,
      }),
    ]);
  });

  it("logs the card's guess as the proposal, so an override of it shows (2026-12-01)", async () => {
    const { service, repo } = build({
      changeLog: { consent: 'yes', key: false },
    });
    // The minutes said nobody and no day; the card guessed both.
    const { created } = await service.proposeBatch({
      chapterId: CHAPTER,
      batchId: BATCH,
      requestedFor: OFFICER,
      source: { type: 'meeting', id: MEETING, title: 'Chapter meeting' },
      proposals: [
        taskProposal('Send both items to Mark', {
          assignee_id: null,
          due_date: null,
        }),
      ],
    });
    await service.accept(CHAPTER, OFFICER, created[0].id, {
      edits: {
        kind: 'task',
        fields: { assignee_id: MEMBER, due_date: '2026-11-21' },
      },
      guess: { assignee_id: ASSIGNEE, due_date: '2026-11-21' },
      enabledModules,
    });
    expect(repo.changes[0].fields).toMatchObject({
      assignee_ids: {
        verdict: 'changed',
        proposed: [ASSIGNEE],
        saved: [MEMBER],
        guessed: true,
      },
      due_date: { verdict: 'kept', guessed: true },
    });
  });

  it('ignores a guess where the suggestion already said who and when', async () => {
    const { service, repo } = build({
      changeLog: { consent: 'yes', key: false },
    });
    const suggestion = await proposeOne(service);
    await service.accept(CHAPTER, OFFICER, suggestion.id, {
      guess: { assignee_id: MEMBER, due_date: '2026-12-31' },
      enabledModules,
    });
    const fields = repo.changes[0].fields as Record<string, object>;
    expect(fields.assignee_ids).toEqual({
      verdict: 'kept',
      proposed: [ASSIGNEE],
      saved: [ASSIGNEE],
    });
    expect(fields.due_date).not.toHaveProperty('guessed');
  });

  it('keeps why a suggestion was dismissed, as a code (2026-12-01)', async () => {
    const { service, repo } = build({
      changeLog: { consent: 'yes', key: false },
    });
    const first = await proposeOne(service);
    await service.dismiss(CHAPTER, OFFICER, first.id, 'not_a_task');
    expect(repo.changes[0]).toMatchObject({
      decision: 'dismissed',
      reason: 'not_a_task',
    });
  });

  it('keeps no reason on a plain dismissal, and to_agenda on one sent to the agenda', async () => {
    const { service, repo } = build({
      changeLog: { consent: 'yes', key: false },
    });
    const { created } = await service.proposeBatch({
      chapterId: CHAPTER,
      batchId: BATCH,
      requestedFor: OFFICER,
      source: { type: 'meeting', id: MEETING, title: 'Chapter meeting' },
      proposals: [taskProposal('Book the venue'), taskProposal('Call Sam')],
    });
    await service.dismiss(CHAPTER, OFFICER, created[0].id);
    await service.handleElsewhere(CHAPTER, OFFICER, created[1].id, {
      reason: 'to_agenda',
      accepts: () => true,
      findMade: async () => null,
      make: async () => ({ id: 'item' }),
      unmake: async () => undefined,
    });
    expect(repo.changes.map((change) => change.reason)).toEqual([
      null,
      'to_agenda',
    ]);
  });

  it('keeps no guess and none of the linked task\'s words for "Already a task" (2026-12-01)', async () => {
    const { service, repo, changeLog } = build({
      changeLog: { consent: 'yes', key: false },
    });
    const suggestion = await proposeOne(service);
    const row = repo.rows.find((r) => r.id === suggestion.id)!;
    const changes = await changeLog!.compare({
      row: row,
      decision: 'accepted',
      userId: OFFICER,
      handler: {
        changeLog: {
          fields: { title: 'text', assignee_ids: 'ids' },
          view: (payload: Record<string, unknown>) => ({
            title: (payload.title as string) ?? null,
            assignee_ids: (payload.assignee_ids as string[]) ?? null,
          }),
          withGuess: () => {
            throw new Error('a link compares no guess');
          },
          linksExisting: (payload: Record<string, unknown>) =>
            !!payload.existing_task_id,
          readSaved: async () => ({
            title: 'Words another officer wrote',
            assignee_ids: [MEMBER],
          }),
        },
      } as never,
      accepted: { title: 'Book the venue', existing_task_id: MEMBER },
      resultId: MEMBER,
      guess: { assignee_id: MEMBER },
    });
    expect(changes!.fields.title).toEqual({ verdict: 'changed' });
    expect(changes!.fields.assignee_ids).not.toHaveProperty('guessed');
    expect(changes!.words.saved).toEqual({});
    expect(changes!.words.proposed).toMatchObject({ title: 'Book the venue' });
  });

  it('forgets a send to the agenda that was undone, so the next decision is kept (2026-12-01)', async () => {
    const { service, repo } = build({
      changeLog: { consent: 'yes', key: false },
    });
    const suggestion = await proposeOne(service);
    let made: { id: string } | null = null;
    await service.handleElsewhere(CHAPTER, OFFICER, suggestion.id, {
      reason: 'to_agenda',
      accepts: () => true,
      findMade: async () => made,
      make: async () => (made = { id: 'item' }),
      unmake: async () => {
        made = null;
      },
    });
    expect(repo.changes.map((change) => change.reason)).toEqual(['to_agenda']);
    await service.undoHandled(CHAPTER, OFFICER, suggestion.id, {
      findMade: async () => made,
      mayUndo: async () => undefined,
      wordsOf: () => ({ payload: { title: 'Book the venue' }, quote: null }),
      unmake: async () => {
        made = null;
      },
    });
    expect(repo.changes).toEqual([]);
    await service.dismiss(CHAPTER, OFFICER, suggestion.id, 'already_done');
    expect(repo.changes.map((change) => change.reason)).toEqual([
      'already_done',
    ]);
  });

  it("opens for Ask only the asker's own words, from cards made for them (2026-12-01)", async () => {
    const { service, repo, changeLog } = build({
      changeLog: { consent: 'yes', key: true },
    });
    // Ask's cards: one made for and decided by the officer, one made for
    // another member and decided by the officer.
    const { created } = await service.proposeBatch({
      chapterId: CHAPTER,
      batchId: BATCH,
      requestedFor: OFFICER,
      request: 'a task to book the venue',
      source: { type: 'meeting', id: MEETING, title: 'Chapter meeting' },
      proposals: [taskProposal('Book the venue')],
    });
    await service.dismiss(CHAPTER, OFFICER, created[0].id, 'wrong_details');
    // Read as one of Ask's own cards.
    repo.changes[0].source_type = 'request';
    repo.changes[0].decided_at = NOW.toISOString();
    repo.changes.push({
      ...repo.changes[0],
      suggestion_id: '88888888-8888-4888-8888-888888888888',
      requested_for: MEMBER,
    });

    const mine = await changeLog!.recentForAsk(CHAPTER, OFFICER, NOW, WINDOW);
    expect(mine.rows).toHaveLength(2);
    expect([...mine.opened.keys()]).toEqual([created[0].id]);
    expect(mine.opened.get(created[0].id)).toMatchObject({
      request: 'a task to book the venue',
      proposed: { title: 'Book the venue' },
    });

    const theirs = await changeLog!.recentForAsk(CHAPTER, MEMBER, NOW, WINDOW);
    expect(theirs.opened.size).toBe(0);
  });

  it('keeps the changes when the words cannot be sealed', async () => {
    const { service, repo } = build({
      changeLog: { consent: 'fails', key: true },
    });
    const suggestion = await proposeOne(service);
    await service.accept(CHAPTER, OFFICER, suggestion.id, { enabledModules });
    expect(repo.changes[0]).toMatchObject({
      decision: 'accepted',
      words_sealed: null,
      fields: expect.objectContaining({ title: { verdict: 'kept' } }),
    });
  });

  it('never fails an accept when the log cannot be written', async () => {
    const { service, repo } = build({
      changeLog: { consent: 'yes', key: true },
    });
    repo.recordChanges.mockRejectedValueOnce(new Error('db down'));
    const suggestion = await proposeOne(service);
    await expect(
      service.accept(CHAPTER, OFFICER, suggestion.id, { enabledModules }),
    ).resolves.toMatchObject({ result: { kind: 'task' } });
  });
});
