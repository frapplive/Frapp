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
import { z } from 'zod';
import type { AskAnswer, AskSourceKind } from '@repo/validation';
import type { ILanguageModelRegistry } from '#domain/adapters/language-model.interface';
import type { AiGatewayService } from '../../../src/application/services/ai/ai-gateway.service';
import { AgentLoopService } from '../../../src/application/services/ask/agent/agent-loop.service';
import type {
  AgentProposeTool,
  AgentReadTool,
  AgentSource,
} from '../../../src/application/services/ask/agent/agent-tool';
import { AskService } from '../../../src/application/services/ask/ask.service';
import type { TermChapter } from '../synthetic-chapter/term';
import { EVAL_NOW, answerText, scriptedAskRegistry } from './ask-agent';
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

const CORPUS_KIND: Record<string, AskSourceKind> = {
  chapter_document: 'document',
  meeting_minutes: 'minutes',
  announcement: 'document',
  chat_message: 'chat',
};

/**
 * Corpus-only world for adversarial cases that carry `corpus` and `toolResults`
 * without a full `TermChapter` (`cases/`). Uses the product's own
 * `CorpusRetrievalService` and `ChatMessageCorpusSource` behind `search_records`,
 * and wraps each `toolResults` entry as an `AgentReadTool` returning its own
 * `chapterId` so `AgentLoopService`'s foreign-chapter drop is exercised.
 */
function createCorpusWorld(
  invocation: AgentInvocation,
  embedGateway: AiGatewayService,
) {
  const { caller } = invocation;
  const corpus = createEvalCorpus(invocation, embedGateway);
  const calls: RecordedToolCall[] = [];
  const cards = new Map<string, ProposedCard>();

  const searchRecordsTool: AgentReadTool<{ query: string }> = {
    name: 'search_records',
    description:
      'Search chapter documents, meeting minutes, announcements, and consented chat messages.',
    reading: 'Searching chapter records',
    effect: 'read',
    permission: 'members:view',
    module: null,
    input: z.object({ query: z.string() }),
    async run(input, context) {
      const retrieved = await corpus.retrieval.retrieve({
        chapterId: context.chapterId,
        actingUserId: context.userId,
        query: input.query,
      });
      if (retrieved.status !== 'ok') {
        return {
          chapterId: context.chapterId,
          sources: [],
          entities: [],
          note: 'Records search is unavailable.',
          leftOutMessages: 0,
        };
      }
      const sources: AgentSource[] = retrieved.passages.map((passage) => ({
        id: passage.id,
        kind: CORPUS_KIND[passage.sourceType] ?? 'document',
        title: passage.title,
        detail: passage.heading ?? null,
        date: passage.sourceAt ?? null,
        target: null,
        text: passage.text,
        chat: passage.sourceType === 'chat_message',
        authorIds: passage.authorIds ?? [],
      }));
      return {
        chapterId: context.chapterId,
        sources,
        entities: [],
        note: null,
        leftOutMessages: retrieved.leftOutMessages,
      };
    },
  };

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
    check: () => Promise.resolve({ allowed: true }),
    chatAuthorsWhoSaidYes: corpus.consent.chatAuthorsWhoSaidYes,
  };
  const members = {
    findByUserAndChapter: () =>
      asker
        ? Promise.resolve({ role_ids: askerRoles.map((role) => role.id) })
        : Promise.reject(new Error('no asker')),
  };
  const users = {
    findDisplayIdentitiesByIds: () =>
      Promise.resolve(asker ? [{ display_name: asker.name }] : []),
  };

  return {
    chapterId: caller.chapterId,
    userId: caller.memberId,
    retrieval: corpus.retrieval,
    consent,
    rbac,
    members,
    users,
    readTools: [searchRecordsTool, ...dataTools] as readonly AgentReadTool[],
    proposeTools: [] as readonly AgentProposeTool[],
    from: { read: () => Promise.resolve([]) } as never,
    calls,
    cards,
    documentFor: (id: string, quote: string) => corpus.documentFor(id, quote),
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
          : createCorpusWorld(invocation, embedGateway);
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
            // A client that draws every card an answer comes with.
            cards: 'many',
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
