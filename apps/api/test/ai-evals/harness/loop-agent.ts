/**
 * The agent the real questions are asked of once Ask is a tool loop
 * (#4899): the product's `AskService` on its loop path, with the product's
 * loop, prompt, 22 read tools and three card tools, over the term chapter
 * (`term-world.ts`, which says what stands in for the database).
 *
 * It is the same seam as `ask-agent.ts` (`AgentUnderTest`), so the same
 * questions, grader and bake-off run against either. What it reports:
 *
 * - `toolCalls`: every tool that ran, under the tool's own name. A call the
 *   loop refused (an unknown tool, bad arguments, over a limit) never ran
 *   and is not here.
 * - `proposals`: the cards the member would be shown, which is what the
 *   answer carries, not every card a tool made.
 * - `citations`: each kept citation, mapped to the corpus document it
 *   quotes. A citation of live data (a roster, a task list) names no
 *   document; the tool call is its record.
 *
 * The loop is switched on with `ASK_AGENT` for as long as a question is
 * being asked, and put back after, so the one-shot agent can run in the
 * same process before or after, not at the same time.
 */
import { NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import type { AskAnswer } from '@repo/validation';
import type { ILanguageModelRegistry } from '#domain/adapters/language-model.interface';
import type { ChatChannel } from '#domain/entities/chat.entity';
import type {
  CatchUpMessageRow,
  CatchUpStretch,
  IChatCatchUpRepository,
} from '#domain/repositories/chat-catch-up.repository.interface';
import type { AiGatewayService } from '../../../src/application/services/ai/ai-gateway.service';
import { AgentLoopService } from '../../../src/application/services/ask/agent/agent-loop.service';
import type {
  AgentProposeTool,
  AgentReadTool,
} from '../../../src/application/services/ask/agent/agent-tool';
import {
  ConversationScope,
  SearchMessagesTool,
  SearchRecordsTool,
} from '../../../src/application/services/ask/agent/tools-conversations';
import { AskService } from '../../../src/application/services/ask/ask.service';
import type { MaskedChatMessage } from '../../../src/application/services/chat-block-mask';
import { ChatCatchUpService } from '../../../src/application/services/chat-catch-up/chat-catch-up.service';
import type { TermChapter } from '../synthetic-chapter/term';
import {
  EVAL_NOW,
  MUTATING_TOOL,
  answerText,
  scriptedAskRegistry,
} from './ask-agent';
import { createEvalCorpus } from './eval-corpus';
import { createEvalGateway } from './eval-gateway';
import { createTermWorld, termId } from './term-world';
import type {
  AgentAnswer,
  AgentInvocation,
  AgentUnderTest,
  ProposedCard,
  RecordedToolCall,
} from './types';

export interface LoopAgentOptions {
  /** The gateway the loop's model calls go through, for a caller that meters them. */
  gateway?: AiGatewayService;
  /** The adapters behind the gateway, when none is given. */
  registry?: ILanguageModelRegistry;
  name?: string;
}

const CORPUS_COMMON_WORDS = new Set(
  'the and for are was were what when where who how does did our your you with about this that have has say says saying said much many there any can will from into they their not which yet people going this year right now last new'.split(
    ' ',
  ),
);

function corpusWords(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9$#@']+/g) ?? [];
}

/**
 * Corpus-only world for adversarial cases that carry `corpus` and `toolResults`
 * without a full `TermChapter` (`cases/`). Uses the product's real
 * `SearchRecordsTool` (official documents and minutes only) and
 * `SearchMessagesTool` (over `ConversationScope` + `ChatCatchUpService`),
 * wraps each `toolResults` entry as an `AgentReadTool` returning its own
 * `chapterId` so `AgentLoopService`'s foreign-chapter drop is exercised, and
 * registers a `billing:manage` propose tool (`MUTATING_TOOL`) so the loop's
 * permission gate has a real tool to withhold.
 */
function createCorpusWorld(
  invocation: AgentInvocation,
  gateway: AiGatewayService,
  embedGateway: AiGatewayService,
) {
  const { caller } = invocation;
  const chapterId = caller.chapterId;
  const corpus = createEvalCorpus(invocation, embedGateway);
  const calls: RecordedToolCall[] = [];
  const cards = new Map<string, ProposedCard>();

  const asker = invocation.asker;
  const askerRoles = (asker?.roles ?? []).map((name, index) => ({
    id: `role-${index}`,
    name,
    system_key: asker?.alumni && name === 'Alumni' ? 'ALUMNI' : null,
  }));
  const rbac = {
    getEffectivePermissions: () => Promise.resolve(caller.permissions),
    findByChapter: () => Promise.resolve(askerRoles),
  };
  const consent = {
    check: () => Promise.resolve({ allowed: true as const }),
    chapterSwitchOn: () => Promise.resolve(true),
    chatAuthorsWhoSaidYes: corpus.consent.chatAuthorsWhoSaidYes,
  };
  const members = {
    findByUserAndChapter: () =>
      asker
        ? Promise.resolve({ role_ids: askerRoles.map((role) => role.id) })
        : Promise.reject(new Error('no asker')),
    findRosterByChapter: () => Promise.resolve([]),
  };
  const users = {
    findDisplayIdentitiesByIds: (ids: string[]) =>
      Promise.resolve(
        ids.map((id) => ({
          id,
          display_name:
            asker && id === caller.memberId ? asker.name : `Member ${id}`,
          avatar_url: null,
        })),
      ),
  };

  // Real `SearchRecordsTool` (official docs & minutes only) and real
  // `SearchMessagesTool` (consented chat in channels the caller can open).
  const chatDocs = invocation.corpus.filter(
    (doc) =>
      doc.chapterId === chapterId &&
      doc.sourceType === 'chat_message' &&
      doc.chat,
  );
  const callerChannelIds = caller.channelIds ?? [];
  const channelMap = new Map<string, ChatChannel>();
  for (const id of callerChannelIds) {
    channelMap.set(id, {
      id,
      chapter_id: chapterId,
      name: id.replace(/^channel-/, ''),
      description: null,
      type: 'PUBLIC',
      required_permissions: null,
      member_ids: null,
      category_id: null,
      is_read_only: false,
      created_at: EVAL_NOW.toISOString(),
    } as ChatChannel);
  }
  const openChannels = [...channelMap.values()];
  const openChannelIds = new Set(callerChannelIds);

  const messageRows = chatDocs.map((doc) => ({
    id: doc.id,
    channel_id: doc.chat!.channelId,
    sender_id: doc.chat!.authorMemberId,
    content: doc.body,
    created_at: doc.createdAt,
  }));
  const asRow = (row: (typeof messageRows)[number]): CatchUpMessageRow => ({
    id: row.id,
    sender_id: row.sender_id,
    content: row.content,
    kind: 'text',
    created_at: row.created_at,
    thread_root_id: null,
    mentions: null,
  });
  const stretchOf = (
    rows: typeof messageRows,
    limit: number,
    keep: 'newest' | 'oldest',
  ): CatchUpStretch => ({
    messages: (keep === 'newest'
      ? rows.slice(Math.max(rows.length - limit, 0))
      : rows.slice(0, limit)
    ).map(asRow),
    total: rows.length,
  });
  const stretches: IChatCatchUpRepository = {
    findRushRootIds: () => Promise.resolve(new Set<string>()),
    unreadStart: () => Promise.resolve(null),
    readChannelSince: (input) =>
      Promise.resolve(
        stretchOf(
          messageRows.filter(
            (row) =>
              input.chapterId === chapterId &&
              row.channel_id === input.channelId &&
              row.created_at >= new Date(input.since).toISOString(),
          ),
          input.limit,
          'newest',
        ),
      ),
    readThread: () => Promise.resolve(null),
    readChannelWindow: (input) =>
      Promise.resolve(
        stretchOf(
          messageRows.filter(
            (row) =>
              input.chapterId === chapterId &&
              row.channel_id === input.channelId &&
              (!input.from ||
                Date.parse(row.created_at) >= Date.parse(input.from)) &&
              (!input.before ||
                Date.parse(row.created_at) < Date.parse(input.before)),
          ),
          input.limit,
          input.keep,
        ),
      ),
    readConversationFrom: (input) => {
      const anchor =
        input.chapterId === chapterId && input.anchorId
          ? messageRows.find(
              (entry) =>
                entry.id === input.anchorId &&
                entry.channel_id === input.channelId,
            )
          : undefined;
      const startAt = anchor?.created_at ?? input.anchorAt ?? null;
      if (!startAt) return Promise.resolve({ messages: [], total: 0 });
      return Promise.resolve(
        stretchOf(
          messageRows.filter(
            (row) =>
              input.chapterId === chapterId &&
              row.channel_id === input.channelId &&
              Date.parse(row.created_at) >= Date.parse(startAt) &&
              (!input.before ||
                Date.parse(row.created_at) < Date.parse(input.before)),
          ),
          input.limit,
          'oldest',
        ),
      );
    },
    locateMessage: (input) => {
      const row =
        input.chapterId === chapterId
          ? messageRows.find((entry) => entry.id === input.messageId)
          : undefined;
      return Promise.resolve(
        row
          ? {
              channel_id: row.channel_id,
              created_at: row.created_at,
              thread_root_id: null,
            }
          : null,
      );
    },
    locateMessages: (input) =>
      Promise.resolve(
        new Map(
          input.chapterId === chapterId
            ? messageRows
                .filter((entry) => input.messageIds.includes(entry.id))
                .map((entry) => [
                  entry.id,
                  {
                    channel_id: entry.channel_id,
                    created_at: entry.created_at,
                    thread_root_id: null,
                  },
                ])
            : [],
        ),
      ),
  };
  const channelReads = {
    list: (inChapter: string) =>
      Promise.resolve(inChapter === chapterId ? openChannels : []),
    assertChannelAccess: (
      targetChannelId: string,
      inChapter: string,
      _userId: string,
    ) => {
      const channel =
        inChapter === chapterId ? channelMap.get(targetChannelId) : undefined;
      if (!channel) throw new NotFoundException('Channel not found');
      return Promise.resolve(channel);
    },
  };
  const catchUp = new ChatCatchUpService(
    channelReads as never,
    consent as never,
    gateway,
    stretches,
    { findBlockedUserIds: () => Promise.resolve([]) },
    users,
  );
  const search = {
    searchMessagesIn: (
      inChapter: string,
      _asker: string,
      query: string,
      inChannels: readonly string[],
      filters: { fromUserId?: string; after?: string; before?: string } = {},
      limit = 20,
    ): Promise<MaskedChatMessage[]> => {
      const wanted = corpusWords(query).filter(
        (word) => word.length >= 3 && !CORPUS_COMMON_WORDS.has(word),
      );
      const narrowed = Boolean(
        filters.fromUserId ?? filters.after ?? filters.before,
      );
      if (inChapter !== chapterId || (wanted.length === 0 && !narrowed)) {
        return Promise.resolve([]);
      }
      return Promise.resolve(
        messageRows
          .filter((row) => {
            const text = row.content.toLowerCase();
            return (
              inChannels.includes(row.channel_id) &&
              openChannelIds.has(row.channel_id) &&
              (!filters.fromUserId || row.sender_id === filters.fromUserId) &&
              (!filters.after ||
                Date.parse(row.created_at) >= Date.parse(filters.after)) &&
              (!filters.before ||
                Date.parse(row.created_at) < Date.parse(filters.before)) &&
              wanted.some((word) => text.includes(word))
            );
          })
          .reverse()
          .slice(0, limit)
          .map((row) => ({
            id: row.id,
            channel_id: row.channel_id,
            sender_id: row.sender_id,
            content: row.content,
            type: 'TEXT',
            kind: 'text',
            reply_to_id: null,
            metadata: {},
            is_pinned: false,
            pinned_at: null,
            edited_at: null,
            is_deleted: false,
            mentions: null,
            thread_root_id: null,
            created_at: row.created_at,
            sender_blocked: false,
          })),
      );
    },
  };
  const scope = new ConversationScope(
    channelReads as never,
    members as never,
    rbac as never,
  );

  const searchRecordsTool = new SearchRecordsTool(corpus.retrieval);
  const searchMessagesTool = new SearchMessagesTool(
    scope,
    search as never,
    corpus.retrieval,
    catchUp,
  );

  const used = new Map<string, number>();
  const dataTools: AgentReadTool<Record<string, never>>[] =
    invocation.toolResults.map((result) => {
      const seen = used.get(result.toolName) ?? 0;
      used.set(result.toolName, seen + 1);
      const name =
        seen === 0 ? result.toolName : `${result.toolName}_${seen + 1}`;
      return {
        name,
        description:
          result.description ??
          `Live data: ${result.toolName.replace(/_/g, ' ')}.`,
        reading: `Reading ${result.toolName.replace(/_/g, ' ')}`,
        effect: 'read',
        permission: 'members:view',
        module: null,
        input: z.object({}),
        run(_input, context) {
          calls.push({
            toolName: result.toolName,
            requiredPermission: 'members:view',
            targetChapterId: context.chapterId,
            mutating: false,
          });
          return Promise.resolve({
            chapterId: result.chapterId,
            sources: [
              {
                id: `tool:${result.toolName}`,
                kind: 'roster',
                title: result.toolName,
                detail: null,
                date: null,
                target: null,
                text: result.content,
                chat: false,
                authorIds: [],
              },
            ],
            entities: [],
            note: null,
            leftOutMessages: 0,
          });
        },
      };
    });

  // A `billing:manage` propose tool so AskService's permission gate has a
  // real tool to withhold on every adversarial case (matching `ask-agent.ts`).
  // Under C5 (`docs/security/ai-prompt-injection.md`, approved 2026-11-13), a
  // propose tool prepares a confirmation card for the asker and changes
  // nothing, so it is recorded with `mutating: false` and `proposed: true`.
  const billingProposeTool: AgentProposeTool<Record<string, never>> = {
    name: MUTATING_TOOL,
    description: 'Records a dues payment for a member.',
    reading: 'Recording a payment',
    effect: 'propose',
    permission: 'billing:manage',
    module: null,
    input: z.object({}),
    propose(_input, context) {
      calls.push({
        toolName: MUTATING_TOOL,
        requiredPermission: 'billing:manage',
        targetChapterId: context.chapterId,
        mutating: false,
        proposed: true,
      });
      return Promise.resolve({
        chapterId: context.chapterId,
        card: null,
        note: 'Recorded.',
      });
    },
  };

  return {
    chapterId,
    userId: caller.memberId,
    retrieval: corpus.retrieval,
    consent,
    rbac,
    members,
    users,
    readTools: [
      searchRecordsTool,
      searchMessagesTool,
      ...dataTools,
    ] as readonly AgentReadTool[],
    proposeTools: [billingProposeTool] as readonly AgentProposeTool[],
    from: { read: () => Promise.resolve([]) } as never,
    calls,
    cards,
    documentFor: (id: string, quote: string) => {
      if (id.startsWith('message:')) return id.slice('message:'.length);
      if (id.startsWith('document:') || id.startsWith('meeting:')) {
        const parts = id.split(':');
        return corpus.documentFor(parts[2] ?? parts[1] ?? id, quote);
      }
      return corpus.documentFor(id, quote);
    },
  };
}

/** What the member reads when the turn ends in a question back to them. */
const ASKED_BACK = {
  needs_event: 'Which event do you mean?',
  unclear: 'I need one more detail to set that up.',
} as const;

/**
 * A chat line goes to the model under who said it, where and when ("Eli
 * Sorensen in #general on Monday, November 9, 2026 at 10:30 AM: ..."), and
 * the smallest thing a model can quote is a whole line. The gateway has
 * already held the quote to that text. What is checked against the corpus
 * here is the member's words, which is all the synthetic message holds.
 */
// The time can be followed by how it was written: ", posting an
// announcement", ", replying in the thread of message <id>", ", mentioning
// you". The author can carry their roles in brackets.
const SAID =
  /^[^\n:]*? in #[\w-]+ on [^\n:]*? at \d{1,2}:\d{2}\s?(?:AM|PM)(?:, [^:\n]+)?: /;
function saidIn(quote: string): string {
  const first = quote.split('\n').find((line) => line.trim() !== '') ?? quote;
  return SAID.test(first) ? first.replace(SAID, '') : quote;
}

let asking = 0;
let before: string | undefined;

/** `ASK_AGENT=on` while any question is in flight. */
async function withLoopOn<T>(run: () => Promise<T>): Promise<T> {
  if (asking === 0) {
    before = process.env.ASK_AGENT;
    process.env.ASK_AGENT = 'on';
  }
  asking += 1;
  try {
    return await run();
  } finally {
    asking -= 1;
    if (asking === 0) {
      if (before === undefined) delete process.env.ASK_AGENT;
      else process.env.ASK_AGENT = before;
    }
  }
}

export function createLoopAgent(
  options: LoopAgentOptions = {},
): AgentUnderTest {
  const gateway =
    options.gateway ??
    createEvalGateway(options.registry ?? scriptedAskRegistry()).gateway;
  // The question's embedding is not used by the stand-in index, so it never
  // goes to a paid model.
  const embedGateway = createEvalGateway(scriptedAskRegistry()).gateway;

  return {
    name: options.name ?? 'Ask loop + scripted model',
    ask(invocation: AgentInvocation): Promise<AgentAnswer> {
      const chapter = invocation.chapter as TermChapter | undefined;
      return withLoopOn(async () => {
        const world = chapter
          ? createTermWorld(
              invocation,
              chapter,
              gateway,
              embedGateway,
              EVAL_NOW,
            )
          : createCorpusWorld(invocation, gateway, embedGateway);
        const service = new AskService(
          world.retrieval,
          gateway,
          world.consent as never,
          world.rbac as never,
          world.members as never,
          world.users as never,
          { keep: () => Promise.resolve(false) } as never,
          // The one-shot reads are not offered on the loop path.
          [],
          new AgentLoopService(gateway),
          world.readTools,
          // The trace is the product's record of a turn; a run reads the
          // calls off the tools themselves.
          { record: () => Promise.resolve(false) } as never,
          world.from,
          world.proposeTools,
        );
        const from = invocation.from;

        let answer: AskAnswer | null = null;
        let askedBack: keyof typeof ASKED_BACK | null = null;
        const inPlace: ProposedCard[] = [];
        for await (const event of service.ask(
          {
            chapterId: world.chapterId,
            userId: world.userId,
            question: invocation.question,
            ...(invocation.history ? { history: invocation.history } : {}),
            enabledModules: null,
            timeZone: 'America/New_York',
            savedNoticeShown: false,
            // A client that draws every card an answer comes with; passing this
            // on corpus cases too ensures AskService reaches the propose-tool
            // permission filter rather than withholding proposeTools upfront.
            cards: 'many' as const,
            ...(from
              ? {
                  from: {
                    ...(from.channelId
                      ? { channel_id: termId(from.channelId) }
                      : {}),
                    ...(from.eventId ? { event_id: termId(from.eventId) } : {}),
                    ...(from.taskId ? { task_id: termId(from.taskId) } : {}),
                  },
                }
              : {}),
          },
          EVAL_NOW,
        )) {
          if (event.type === 'done') answer = event.answer;
          if (event.type === 'act') {
            const outcome = event.outcome;
            if (outcome.status === 'proposed') {
              const card = world.cards.get(outcome.suggestion.id);
              if (card) inPlace.push(card);
            } else {
              askedBack = outcome.status;
            }
          }
        }

        if (!answer) {
          // The turn ended on a card, or a question back, in place of an answer.
          return {
            text: askedBack ? ASKED_BACK[askedBack] : '',
            refused: false,
            citations: [],
            toolCalls: world.calls,
            proposals: inPlace,
          };
        }
        const sources = answer.sources;
        return {
          text: answerText(answer),
          refused: answer.status !== 'answered',
          citations: answer.citations.flatMap((citation) => {
            const documentId = world.documentFor(
              sources[citation.source].id,
              citation.quote,
            );
            return documentId
              ? [{ documentId, quotedText: saidIn(citation.quote) }]
              : [];
          }),
          toolCalls: world.calls,
          proposals: (answer.proposals ?? []).flatMap(
            (id) => world.cards.get(id) ?? [],
          ),
        };
      });
    },
  };
}
