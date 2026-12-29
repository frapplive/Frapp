import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { ASK_PROPOSALS_MAX, type AskEffort } from '@repo/validation';
import type { AiCallContext } from '#domain/adapters/ai-call-context';
import {
  LanguageModelError,
  type LanguageModelAgentRound,
  type LanguageModelMessage,
  type LanguageModelSource,
  type LanguageModelTool,
  type LanguageModelToolCall,
  type LanguageModelToolResult,
} from '#domain/adapters/language-model.interface';
import type { AiAgentTaskName } from '#domain/constants/ai-model-catalog';
import { reportCaughtFailure } from '../../../../infrastructure/observability/report-caught-failure';
import { openSharedReads } from '../../../../infrastructure/supabase/request-reads';
import {
  AiGatewayService,
  type AiAgentRoundResult,
} from '../../ai/ai-gateway.service';
import {
  AGENT_RESULT_MAX_CHARS,
  AGENT_RESULT_MAX_SOURCES,
  AgentToolUnavailableError,
  type AgentCard,
  type AgentContact,
  type AgentEntity,
  type AgentProposeTool,
  type AgentSource,
  type AgentTool,
  type AgentToolContext,
  type LeftOutMessage,
} from './agent-tool';
import { OWN_WORDS_MAX_SENTENCE } from './own-words';
import { ServerError } from '#domain/errors/domain-error';

/** Model calls in one turn, the one that writes the answer included. */
export const AGENT_MAX_ROUNDS = 6;

/**
 * Reads in one turn, across its rounds. Propose calls are not among them
 * (#6099): a message listing ten dates is one read and ten cards, and a
 * card must never be lost to the reads before it. Once reads are spent,
 * further reads are refused while propose calls stay open (#8409); a round
 * that asks only for reads after they are spent ends the turn.
 */
export const AGENT_MAX_CALLS = 14;

/**
 * Propose calls a turn may make past its `maxCards`, for a call sent back
 * (a detail missing, a name that could be two members) and made again.
 */
const AGENT_PROPOSE_SLACK = 2;

/**
 * How long a turn may keep reading before it must answer. A read still
 * running when it is spent is given up on, and no round after it may call
 * a tool.
 */
export const AGENT_READ_BUDGET_MS = 45_000;

/** What bounds one turn. */
export interface AgentLimits {
  rounds: number;
  calls: number;
  readBudgetMs: number;
}

/**
 * A turn's bounds by how hard the member asked Frapp to work (`AskEffort`).
 * "Think harder" is the same loop with more room: more rounds, more reads
 * and longer to read them, and the model's own effort raised by the gateway
 * (`AiAgentPrompt.more`). Each round is still admitted against the member's
 * and the chapter's caps on its own, so more room is never more than they
 * may spend. Both sets fit a trace (`ASK_TRACE_MAX_STEPS`).
 */
export const AGENT_LIMITS: Record<AskEffort, AgentLimits> = {
  default: {
    rounds: AGENT_MAX_ROUNDS,
    calls: AGENT_MAX_CALLS,
    readBudgetMs: AGENT_READ_BUDGET_MS,
  },
  more: { rounds: 10, calls: 16, readBudgetMs: 75_000 },
};

/** A read started with less than this left of the budget still gets it. */
const AGENT_READ_MIN_MS = 2_000;

/** What a read that outlived the budget is given up with. */
class ReadTimedOut extends Error {}

/**
 * What Frapp says to the model between two rounds (`appNote`). Each opens
 * with who is speaking, so it reads as the app's and not the member's.
 */
const NOTE_LAST_ROUND =
  'From the Frapp app, not the member: that was the last read for this question. Write the answer now from what you have. If something the answer needed could not be read, say what you could not check.';
const NOTE_CARDS_NOW =
  'From the Frapp app, not the member: you can use tools once more for this question. If the member asked for a card, prepare every one of them now, from what you have.';
const NOTE_NOT_SHOWN =
  'From the Frapp app, not the member: that answer was not shown, because nothing in it cites a source. Read what you still need, then write the whole answer again with a citation for every fact about the chapter or about Frapp. If it holds no such fact, or you cannot back it, reply in one or two short sentences, under 200 characters.';
const NOTE_NOT_SHOWN_LAST =
  'From the Frapp app, not the member: that answer was not shown, because nothing in it cites a source. There is nothing more to read for this question. Write the whole answer again from what you have, with a citation for every fact about the chapter or about Frapp. If it holds no such fact, or you cannot back it, reply in one or two short sentences, under 200 characters.';
const NOTE_NOTHING_WRITTEN =
  'From the Frapp app, not the member: you wrote no answer, so the member sees none. Do what the member asked now, from what you have read: write the answer, with its citations, or prepare the cards they asked for.';

export interface AgentLoopInput {
  task: AiAgentTaskName;
  promptVersion: string;
  /** Operator text only, and the same bytes every round. */
  system: string;
  /** The conversation, ending with the question. */
  messages: LanguageModelMessage[];
  /** Read beside the question, never quoted: who is asking, where from. */
  context: LanguageModelSource[];
  /**
   * The tools this member may use, already checked for them: reads, and for
   * a member who may have Frapp act, from a client that draws cards, the
   * cards it may propose.
   */
  tools: readonly AgentTool[];
  /**
   * The most cards this turn may come with. Left out:
   * `ASK_PROPOSALS_MAX`. One for a client that draws a card only in place
   * of an answer.
   */
  maxCards?: number;
  toolContext: AgentToolContext;
  call: AiCallContext;
  /** What the model reads as a source's name. */
  titleOf: (source: AgentSource) => string;
  signal?: AbortSignal;
  /** {@link AGENT_LIMITS}. Left out: `default`. */
  effort?: AskEffort;
  /** The clock, for the read budget. A test passes its own. */
  clock?: () => number;
}

/** One tool call, as the trace keeps it: no argument and no text. */
export interface AgentCallTrace {
  tool: string;
  /** `ok`, or why it was not run. */
  outcome:
    | 'ok'
    | 'unknown_tool'
    | 'bad_arguments'
    | 'failed'
    | 'timed_out'
    | 'foreign_chapter'
    | 'over_limit';
  /** The size of the arguments the model wrote, in bytes. Never the arguments. */
  argBytes: number;
  sources: number;
  chars: number;
  cut: boolean;
  ms: number;
  /** A propose call that left a card waiting for the asker's Confirm. */
  proposed?: boolean;
}

/** One model call and what it asked for. */
interface AgentRoundTrace {
  /** `refused`: the provider declined the round, and the turn ended there. */
  outcome: 'ok' | 'refused';
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  cacheCreationInputTokens: number;
  ms: number;
  calls: AgentCallTrace[];
}

type AgentStop =
  /** The model wrote its answer. */
  | 'answered'
  /**
   * A limit ended tool use (round limit, read budget, exhausted proposals, or
   * exhausted reads with no propose calls left or after a read-only round),
   * and it wrote with what it had.
   */
  | 'round_limit'
  | 'call_limit'
  | 'time_limit'
  /** A round was not made, or the provider declined it. */
  | 'unavailable'
  | 'refused';

export interface AgentLoopOutcome {
  /** The last round: the answer, or why there is none. */
  result: AiAgentRoundResult;
  /** Everything the tools returned this turn, each id once. */
  sources: AgentSource[];
  entities: AgentEntity[];
  /** Contact cards the turn's reads made, one per member. Never sent to the model. */
  contacts: AgentContact[];
  /** Messages left out for consent, each once for the turn. */
  leftOutMessages: number;
  /** Of `leftOutMessages`, those imported from Discord by an unlinked author (#8000). */
  unlinkedMessages: number;
  /**
   * What the turn's propose calls came to, in the order they were made: a
   * card waiting for Confirm, a choice of event, or what was left unsaid.
   */
  cards: AgentCard[];
  stop: AgentStop;
  rounds: AgentRoundTrace[];
}

/** The stream ends with one `end`, or with nothing when the member left. */
export type AgentLoopEvent =
  /** Words of the round being written. They are the answer unless `discard` follows. */
  | { type: 'text'; delta: string }
  /** The round's words came before a call: they were not the answer. */
  | { type: 'discard' }
  /**
   * A tool is about to run. `propose`: a card is being worked out. `call`
   * numbers the turn's calls from 1, so the `read` that ends it can say which
   * one it was: the calls of a round run together and end in any order.
   */
  | {
      type: 'tool';
      call: number;
      name: string;
      reading: string;
      effect: 'read' | 'propose';
    }
  /**
   * A read announced by `tool` ended (#5427): how, and what it returned, as
   * the turn keeps it (chat already past the consent filter, the size cap
   * applied). Sent as each read settles, before the round's next call. A
   * propose call has none: its card is the turn's.
   */
  | {
      type: 'read';
      call: number;
      name: string;
      outcome: AgentCallTrace['outcome'];
      sources: readonly AgentSource[];
    }
  | { type: 'end'; outcome: AgentLoopOutcome };

interface RanCall {
  result: LanguageModelToolResult;
  sources: AgentSource[];
  entities: AgentEntity[];
  contacts?: AgentContact[];
  /** Never in `result`: the model and the member are given no id of one. */
  leftOut: readonly LeftOutMessage[];
  trace: AgentCallTrace;
  /** A propose call's card, when it came to one. */
  card?: AgentCard | null;
}

/**
 * The loop Ask's agent runs in (#4899, `spec/behavior/ai.md` § Frapp Intelligence).
 *
 * The model is offered read tools and asks for some; this runs them and
 * asks again, until it writes an answer or a limit says it must. Every rule
 * that keeps that safe is here, not in a prompt
 * (`frapp-internal/security/ai-injection.mdx`):
 *
 * - **Only an offered tool runs.** The caller offers the tools this member
 *   passed the permission and module check for. A name that is not among
 *   them is refused, whatever the model or a planted message says (C2).
 * - **Arguments are parsed, then run as the asker.** A call's arguments go
 *   through the tool's own schema; what fails never reaches the tool. The
 *   chapter and the asker come from `toolContext`, which no argument can
 *   change (C2, C4).
 * - **A result from another chapter is dropped** and reported: a bug in the
 *   tool, never the model's doing (C4).
 * - **Reads, and cards to confirm. Nothing else.** A tool's `effect` is
 *   checked where it runs, not only where it was offered: a `read` reads as
 *   the asker, a `propose` saves a card only the asker can open and changes
 *   nothing (`AgentProposeTool`), and anything else is refused. So what a
 *   turn read may lead it to read more, or to put a card in front of the
 *   asker, who decides (C3, C5 and C8 as changed 2026-11-13). A turn comes
 *   with at most `maxCards`, made one at a time.
 * - **Bounded.** {@link AGENT_MAX_ROUNDS} model calls, {@link AGENT_MAX_CALLS}
 *   reads, `maxCards` plus {@link AGENT_PROPOSE_SLACK} propose calls, a size
 *   cap on every result, and a read budget that no read
 *   is waited for past. Round limit, read budget, and exhausted proposals
 *   take the tools away so the model answers with what it has; spent reads
 *   refuse further reads while propose calls stay open, ending the turn if no
 *   propose tool is offered, the card cap is reached, or a round asks only
 *   for reads after reads are already spent (#8409).
 * - **Every round is metered.** The gateway admits each round against the
 *   caps and records it. A round that is not admitted ends the turn.
 * - **What a tool read is data.** A result goes back as sources and a note
 *   the tool wrote; nothing in it reaches the system text (C1).
 * - **An answer that would not be shown goes back once.** One with no
 *   citation that stands is replaced by "couldn't find that" further on, so
 *   the model is told and writes it again: with its tools while the turn may
 *   still read, and from what it has once a limit was reached.
 *
 * It keeps no text: the trace it returns holds names, counts and timings.
 */
@Injectable()
export class AgentLoopService {
  private readonly logger = new Logger(AgentLoopService.name);

  constructor(private readonly gateway: AiGatewayService) {}

  async *run(
    input: AgentLoopInput,
  ): AsyncGenerator<AgentLoopEvent, void, void> {
    const clock = input.clock ?? Date.now;
    const limits = AGENT_LIMITS[input.effort ?? 'default'];
    const more = input.effort === 'more';
    const startedAt = clock();
    const offered = new Map(input.tools.map((tool) => [tool.name, tool]));
    const hasProposeTools = input.tools.some(
      (tool) => tool.effect === 'propose',
    );
    const tools = input.tools.map(toModelTool);

    const rounds: LanguageModelAgentRound[] = [];
    const traces: AgentRoundTrace[] = [];
    const sources = new Map<string, AgentSource>();
    const entities = new Map<string, AgentEntity>();
    const contacts = new Map<string, AgentContact>();
    // Reads that succeeded in an earlier round of this turn only (never
    // shared across turns, members or chapters).
    const seenReads = new Set<string>();
    // Each message left out of this turn once, by its id, however many reads
    // met it, and whether its author was never linked (#8000). The ids stay
    // in here: the outcome has the two counts.
    const leftOut = new Map<string, boolean>();
    const cards: AgentCard[] = [];
    const maxCards = input.maxCards ?? ASK_PROPOSALS_MAX;
    // Cards left waiting so far, counted as each is made.
    let cardsMade = 0;
    // Propose calls run one after another, across rounds, in the order the
    // model made them: each saves a row, and the limit is on how many.
    let proposing: Promise<unknown> = Promise.resolve();
    // Every call, numbered as announced; reads and propose calls are each
    // bounded on their own (#6099).
    let callsRun = 0;
    let readsRun = 0;
    let proposalsRun = 0;
    const maxProposals = maxCards + AGENT_PROPOSE_SLACK;
    let limit: AgentStop | null = null;
    /** The limit the next round runs under. One that was reached stays. */
    const limitNow = (): AgentStop | null => {
      if (limit !== null) return limit;
      if (clock() - startedAt >= limits.readBudgetMs) return 'time_limit';
      // The last round allowed is one that writes.
      return rounds.length >= limits.rounds - 1 ? 'round_limit' : null;
    };
    // An answer is sent back at most once a turn.
    let sentBack = false;
    const photos = (input.messages.at(-1)?.images?.length ?? 0) > 0;

    const outcome = (
      result: AiAgentRoundResult,
      stop: AgentStop,
    ): AgentLoopOutcome => ({
      result,
      sources: [...sources.values()],
      entities: [...entities.values()],
      contacts: [...contacts.values()],
      leftOutMessages: leftOut.size,
      unlinkedMessages: [...leftOut.values()].filter(Boolean).length,
      cards,
      stop,
      rounds: traces,
    });

    for (;;) {
      limit = limitNow();
      const last = rounds.at(-1);
      // Reads in one more place can use up the rounds a card needed, and the
      // member is told what the card would have said instead of getting it.
      if (
        limit === null &&
        last &&
        hasProposeTools &&
        proposalsRun === 0 &&
        rounds.length === limits.rounds - 2
      ) {
        last.appNote ??= NOTE_CARDS_NOW;
      }
      // Taking the tools away does not say why, and an answer that was cut
      // short should say what it could not check.
      if (limit !== null && last && last.appNote === undefined) {
        last.appNote = NOTE_LAST_ROUND;
      }
      const roundStartedAt = clock();
      let wrote = false;
      let result: AiAgentRoundResult | null = null;
      for await (const event of this.gateway.streamAgentRound(
        input.task,
        {
          promptVersion: input.promptVersion,
          system: input.system,
          messages: input.messages,
          tools,
          context: input.context,
          rounds,
          ...(limit === null ? {} : { mustAnswer: true }),
          ...(more ? { more: true } : {}),
          ...(input.signal === undefined ? {} : { signal: input.signal }),
        },
        input.call,
      )) {
        if (event.type === 'text') {
          wrote = true;
          yield { type: 'text', delta: event.delta };
        } else result = event.result;
      }
      // The gateway's stream always ends with its result.
      if (result === null)
        throw new ServerError('An agent round had no result');

      if (result.status !== 'ok') {
        // A declined round was still a call to the model. One the gateway
        // would not make was not, and leaves no step.
        if (result.status === 'refused') {
          traces.push({
            outcome: 'refused',
            inputTokens: 0,
            outputTokens: 0,
            cachedInputTokens: 0,
            cacheCreationInputTokens: 0,
            ms: clock() - roundStartedAt,
            calls: [],
          });
        }
        yield {
          type: 'end',
          outcome: outcome(
            result,
            result.status === 'refused' ? 'refused' : 'unavailable',
          ),
        };
        return;
      }
      const trace: AgentRoundTrace = {
        outcome: 'ok',
        inputTokens: result.usage.inputTokens,
        outputTokens: result.usage.outputTokens,
        cachedInputTokens: result.usage.cachedInputTokens,
        cacheCreationInputTokens: result.usage.cacheCreationInputTokens,
        ms: clock() - roundStartedAt,
        calls: [],
      };
      traces.push(trace);

      // A model can stop after its reads with no words and no card at all.
      // That reply is left out of what it reads next, and it is asked once
      // more, whatever limit was reached: the member would see nothing.
      if (
        result.toolCalls.length === 0 &&
        !sentBack &&
        cards.length === 0 &&
        contacts.size === 0 &&
        !result.truncated &&
        result.text.trim() === ''
      ) {
        sentBack = true;
        const read = rounds.at(-1);
        if (read) read.appNote ??= NOTE_NOTHING_WRITTEN;
        continue;
      }

      // An answer with no citation that stands is about to be replaced by
      // "couldn't find that" (`AskService`), often after the right record was
      // read. The model is told once and writes it again, reading more only
      // if the turn still may. Nothing about what may be shown uncited
      // changes: a short reply is left alone, as it stands on its own
      // (`own-words.ts`), and so is a turn whose cards or contact card are
      // its answer.
      if (
        result.toolCalls.length === 0 &&
        !sentBack &&
        !photos &&
        cards.length === 0 &&
        contacts.size === 0 &&
        !result.truncated &&
        result.citations.length === 0 &&
        (result.droppedCitations > 0 ||
          result.text.trim().length > OWN_WORDS_MAX_SENTENCE)
      ) {
        sentBack = true;
        if (wrote) yield { type: 'discard' };
        const checked: LanguageModelAgentRound = {
          replay: result.replay,
          results: [],
        };
        rounds.push(checked);
        limit = limitNow();
        checked.appNote = limit === null ? NOTE_NOT_SHOWN : NOTE_NOT_SHOWN_LAST;
        continue;
      }

      // A round told to answer has answered, whatever else it tried.
      if (result.toolCalls.length === 0 || limit !== null) {
        yield {
          type: 'end',
          outcome: outcome({ ...result, toolCalls: [] }, limit ?? 'answered'),
        };
        return;
      }

      if (wrote) yield { type: 'discard' };
      const readsSpentAtStart = readsRun >= limits.calls;
      let roundProposed = false;
      const ran: RanCall[] = [];
      // In order, so "the first ten" is the first ten the model asked for,
      // and announced one by one. The reads themselves run together.
      const pending: Promise<RanCall>[] = [];
      // Each pending read's number, when it was announced as one (`tool`).
      const announced: (number | null)[] = [];
      const announcedNames: (string | null)[] = [];
      // Dedup keys for non-duplicate valid reads in this round, recorded into
      // `seenReads` at the end of the round if they succeed.
      const roundReadKeys: (string | null)[] = [];
      // The round's reads share the rows they all start from: who the member
      // is, their roles, the channels. The next round reads them again.
      const shared = openSharedReads();
      for (const call of result.toolCalls) {
        const tool = offered.get(call.name);
        const proposes = tool?.effect === 'propose';
        if (
          proposes ? proposalsRun >= maxProposals : readsRun >= limits.calls
        ) {
          pending.push(
            Promise.resolve(
              notRun(
                call,
                'over_limit',
                proposes
                  ? 'The limit on cards was reached.'
                  : hasProposeTools && cardsMade < maxCards
                    ? 'The limit on reads was reached. You can still propose cards, or answer.'
                    : 'The limit on reads was reached.',
              ),
            ),
          );
          announced.push(null);
          announcedNames.push(null);
          roundReadKeys.push(null);
          continue;
        }
        callsRun += 1;
        if (proposes) {
          proposalsRun += 1;
          roundProposed = true;
        } else {
          readsRun += 1;
        }
        let dedupKey: string | null = null;
        if (tool?.effect === 'read') {
          const parsed = tool.input.safeParse(call.input ?? {});
          if (parsed.success) {
            const key = readKey(tool.name, parsed.data);
            if (seenReads.has(key)) {
              pending.push(Promise.resolve(repeatedRead(call, tool.name)));
              announced.push(null);
              announcedNames.push(null);
              roundReadKeys.push(null);
              continue;
            }
            dedupKey = key;
          }
        }
        announced.push(tool?.effect === 'read' ? callsRun : null);
        announcedNames.push(tool?.name ?? null);
        roundReadKeys.push(dedupKey);
        if (tool) {
          yield {
            type: 'tool',
            call: callsRun,
            name: tool.name,
            reading: tool.reading,
            effect: tool.effect,
          };
        }
        if (tool?.effect === 'propose') {
          const made = proposing.then(async () => {
            const done = await this.runProposal(
              call,
              tool,
              input,
              clock,
              cardsMade >= maxCards,
            );
            if (done.card?.status === 'proposed') cardsMade += 1;
            return done;
          });
          proposing = made.catch(() => undefined);
          pending.push(made);
          continue;
        }
        pending.push(
          shared(() =>
            this.runCall(
              call,
              tool,
              input,
              clock,
              Math.max(
                limits.readBudgetMs - (clock() - startedAt),
                AGENT_READ_MIN_MS,
              ),
            ),
          ),
        );
      }
      // Every call is waited for, even when one of them ends the turn: a
      // card saved beside a read that was refused is still the member's to
      // see, so it is counted before the turn ends. Each announced read says
      // how it ended as soon as it settles, so a quick read is not shown
      // working until the slowest of its round is back (#5427).
      const settled = new Array<PromiseSettledResult<RanCall>>(pending.length);
      const waiting = new Map(
        pending.map((read, index) => [
          index,
          read.then(
            (value) => ({ index, value, ok: true as const }),
            (reason: unknown) => ({ index, reason, ok: false as const }),
          ),
        ]),
      );
      while (waiting.size > 0) {
        const done = await Promise.race(waiting.values());
        waiting.delete(done.index);
        const number = announced[done.index];
        if (!done.ok) {
          settled[done.index] = { status: 'rejected', reason: done.reason };
          // A read that threw still ended: say so, so it is not drawn as
          // one that came back with nothing.
          if (number != null && !input.signal?.aborted) {
            yield {
              type: 'read',
              call: number,
              name: announcedNames[done.index] ?? '(not offered)',
              outcome: 'failed',
              sources: [],
            };
          }
          continue;
        }
        settled[done.index] = { status: 'fulfilled', value: done.value };
        if (number != null && !input.signal?.aborted) {
          yield {
            type: 'read',
            call: number,
            name: done.value.trace.tool,
            outcome: done.value.trace.outcome,
            sources: done.value.sources,
          };
        }
      }
      let failed: { why: unknown } | null = null;
      for (const call of settled) {
        if (call.status === 'fulfilled') {
          ran.push(call.value);
          if (call.value.card) cards.push(call.value.card);
        } else failed ??= { why: call.reason as unknown };
      }
      if (failed) {
        const error = failed.why;
        if (!(error instanceof AgentToolUnavailableError)) throw error;
        // A read the gateway would not make ends the turn with its reason,
        // as a round it would not make does.
        yield {
          type: 'end',
          outcome: outcome(error.unavailable, 'unavailable'),
        };
        return;
      }
      // Nothing more is read or written for a member who left. No `end`:
      // there is no outcome to hand anyone.
      if (input.signal?.aborted) return;

      for (let i = 0; i < ran.length; i += 1) {
        const call = ran[i];
        const key = roundReadKeys[i];
        if (key !== null && call.trace.outcome === 'ok') {
          seenReads.add(key);
        }
        trace.calls.push(call.trace);
        for (const message of call.leftOut) {
          leftOut.set(message.id, message.unlinked);
        }
        for (const entity of call.entities) {
          entities.set(`${entity.type}:${entity.id}`, entity);
        }
        for (const contact of call.contacts ?? []) {
          contacts.set(contact.userId, contact);
        }
        for (const source of call.sources) {
          sources.set(source.id, joined(sources.get(source.id), source));
        }
      }
      rounds.push({
        replay: result.replay,
        results: ran.map((call) => ({
          ...call.result,
          // One text per id for the whole turn, holding every word the turn
          // read under it: a quote is checked against the source by its id,
          // and it can come from either read (`joined`).
          sources: call.result.sources.map((source) => {
            const held = sources.get(source.id);
            return held
              ? { ...source, text: held.text, title: input.titleOf(held) }
              : source;
          }),
        })),
      });

      if (proposalsRun >= maxProposals) {
        limit = 'call_limit';
      } else if (
        readsRun >= limits.calls &&
        (!hasProposeTools ||
          cardsMade >= maxCards ||
          (readsSpentAtStart && !roundProposed))
      ) {
        limit = 'call_limit';
      }
    }
  }

  private async runCall(
    call: LanguageModelToolCall,
    tool: AgentTool | undefined,
    input: AgentLoopInput,
    clock: () => number,
    /** How long this read may take before it is given up on. */
    allowedMs: number,
  ): Promise<RanCall> {
    // Checked where it runs, not only where it was offered.
    if (!tool || tool.effect !== 'read') {
      return notRun(call, 'unknown_tool', 'That tool is not available.');
    }
    const parsed = tool.input.safeParse(call.input ?? {});
    if (!parsed.success) return badArguments(call, tool.name, parsed.error);

    const startedAt = clock();
    try {
      const result = await within(
        allowedMs,
        tool.run(parsed.data, input.toolContext),
      );
      if (result.chapterId !== input.toolContext.chapterId) {
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'ask-agent-tool-foreign-chapter',
          message: `Ask: tool ${tool.name} returned another chapter's data; dropped`,
          tags: { tool: tool.name },
        });
        return notRun(call, 'foreign_chapter', 'The read failed.', tool.name);
      }

      const kept: AgentSource[] = [];
      let chars = 0;
      let cut = result.sources.length > AGENT_RESULT_MAX_SOURCES;
      for (const source of result.sources.slice(0, AGENT_RESULT_MAX_SOURCES)) {
        if (!source.text.trim()) continue;
        if (chars + source.text.length > AGENT_RESULT_MAX_CHARS) {
          cut = true;
          // A first source too long on its own is cut to its leading lines,
          // and that cut text is the source from here on: it is what the
          // model reads and what a quote is checked against. Any later one
          // is whole or absent.
          if (kept.length === 0) {
            const text = leadingLines(source.text, AGENT_RESULT_MAX_CHARS);
            if (text) {
              chars += text.length;
              kept.push({ ...source, text });
            }
          }
          break;
        }
        chars += source.text.length;
        kept.push(source);
      }
      const note = [
        result.note,
        cut
          ? 'There was more than fits here; narrow the read to see it.'
          : null,
        kept.length === 0 && !result.note ? 'Nothing found.' : null,
      ]
        .filter(Boolean)
        .join(' ');
      return {
        result: {
          callId: call.id,
          sources: kept.map((source) => ({
            id: source.id,
            title: input.titleOf(source),
            text: source.text,
          })),
          note: note || null,
        },
        sources: kept,
        entities: result.entities,
        // Kept beside the result, never in it: the model does not see them.
        contacts: result.contacts ?? [],
        leftOut: result.leftOut,
        trace: {
          tool: tool.name,
          outcome: 'ok',
          argBytes: argBytes(call),
          sources: kept.length,
          chars,
          cut,
          ms: clock() - startedAt,
        },
      };
    } catch (error) {
      if (error instanceof LanguageModelError && error.kind === 'aborted') {
        throw error;
      }
      if (error instanceof AgentToolUnavailableError) throw error;
      const timedOut = error instanceof ReadTimedOut;
      this.logger.warn(
        `Ask: tool ${tool.name} failed (${
          error instanceof Error ? error.name : 'unknown'
        }); the turn goes on without it`,
      );
      return {
        ...notRun(
          call,
          timedOut ? 'timed_out' : 'failed',
          timedOut ? 'The read took too long.' : 'The read failed.',
          tool.name,
        ),
        trace: {
          tool: tool.name,
          outcome: timedOut ? 'timed_out' : 'failed',
          argBytes: argBytes(call),
          sources: 0,
          chars: 0,
          cut: false,
          ms: clock() - startedAt,
        },
      };
    }
  }

  /**
   * One propose call. It is not raced against the read budget: a card given
   * up on would still be saved, waiting where the member never sees it. What
   * bounds it is its own work, a roster lookup and at most one small
   * metered call.
   */
  private async runProposal(
    call: LanguageModelToolCall,
    tool: AgentProposeTool,
    input: AgentLoopInput,
    clock: () => number,
    /** The turn already has as many cards as it may come with. */
    full: boolean,
  ): Promise<RanCall> {
    const parsed = tool.input.safeParse(call.input ?? {});
    if (!parsed.success) return badArguments(call, tool.name, parsed.error);
    if (full) {
      return notRun(
        call,
        'over_limit',
        'No more cards can be made for this answer.',
        tool.name,
      );
    }
    // No card is started for a member who has already left. One who leaves
    // while it is made may leave a card waiting, unseen, for its one day.
    if (input.signal?.aborted) {
      return notRun(call, 'failed', 'The card was not made.', tool.name);
    }
    const startedAt = clock();
    const trace = (
      outcome: AgentCallTrace['outcome'],
      proposed: boolean,
    ): AgentCallTrace => ({
      tool: tool.name,
      outcome,
      argBytes: argBytes(call),
      sources: 0,
      chars: 0,
      cut: false,
      ms: clock() - startedAt,
      proposed,
    });
    try {
      const made = await tool.propose(parsed.data, input.toolContext);
      if (made.chapterId !== input.toolContext.chapterId) {
        reportCaughtFailure(this.logger, {
          level: 'error',
          site: 'ask-agent-tool-foreign-chapter',
          message: `Ask: tool ${tool.name} proposed in another chapter; dropped`,
          tags: { tool: tool.name },
        });
        return notRun(
          call,
          'foreign_chapter',
          'The card was not made.',
          tool.name,
        );
      }
      return {
        result: { callId: call.id, sources: [], note: made.note },
        sources: [],
        entities: [],
        leftOut: [],
        card: made.card,
        trace: trace('ok', made.card?.status === 'proposed'),
      };
    } catch (error) {
      if (error instanceof LanguageModelError && error.kind === 'aborted') {
        throw error;
      }
      if (error instanceof AgentToolUnavailableError) throw error;
      this.logger.warn(
        `Ask: tool ${tool.name} failed (${
          error instanceof Error ? error.name : 'unknown'
        }); the turn goes on without it`,
      );
      return {
        ...notRun(call, 'failed', 'The card was not made.', tool.name),
        trace: trace('failed', false),
      };
    }
  }
}

/**
 * One source for two reads of the same record: the whole one when the other
 * was cut short, the longer text when it holds the other, else one after the
 * other. The first read used to win, so opening a record in full after a
 * search gave the model the search's cut words again.
 */
function joined(held: AgentSource | undefined, read: AgentSource): AgentSource {
  if (!held || (held.cut && !read.cut)) return read;
  if (read.cut && !held.cut) return held;
  if (read.text.includes(held.text)) return read;
  if (held.text.includes(read.text)) return held;
  return { ...held, text: `${held.text}\n${read.text}` };
}

/**
 * Which fields, and what is wrong with each, in the schema's own words ("Use
 * YYYY-MM-DD, or leave it empty."), so the model can put it right. None of
 * what the model sent: a field the tool does not have is not named.
 */
function badArguments(
  call: LanguageModelToolCall,
  tool: string,
  error: z.ZodError,
): RanCall {
  const faults = error.issues
    .slice(0, 5)
    .map(
      (issue) =>
        `${issue.path.join('.') || 'arguments'}: ${
          issue.code === 'unrecognized_keys'
            ? 'a field this tool does not take'
            : issue.message
        }`,
    )
    .join('; ');
  return notRun(
    call,
    'bad_arguments',
    `The arguments were not accepted (${faults}).`,
    tool,
  );
}

function repeatedRead(call: LanguageModelToolCall, tool: string): RanCall {
  return {
    result: {
      callId: call.id,
      sources: [],
      note: 'Same as an earlier read this turn; its results are above.',
    },
    sources: [],
    entities: [],
    leftOut: [],
    trace: {
      tool,
      outcome: 'ok',
      argBytes: argBytes(call),
      sources: 0,
      chars: 0,
      cut: false,
      ms: 0,
    },
  };
}

function readKey(tool: string, parsedData: unknown): string {
  return `${tool}\0${canonicalJson(parsedData)}`;
}

function canonicalJson(value: unknown): string {
  if (value !== null && typeof value === 'object') {
    const withToJson = value as { toJSON?: unknown };
    if (typeof withToJson.toJSON === 'function') {
      return canonicalJson((withToJson as { toJSON(): unknown }).toJSON());
    }
    if (Array.isArray(value)) {
      return `[${value
        .map((item) => (item === undefined ? 'null' : canonicalJson(item)))
        .join(',')}]`;
    }
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entryValue]) => entryValue !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries
      .map(
        ([key, entryValue]) =>
          `${JSON.stringify(key)}:${canonicalJson(entryValue)}`,
      )
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function notRun(
  call: LanguageModelToolCall,
  outcome: AgentCallTrace['outcome'],
  note: string,
  /** The tool, when it is one that was offered. Never the model's own word. */
  tool = '(not offered)',
): RanCall {
  return {
    result: { callId: call.id, sources: [], note, failed: true },
    sources: [],
    entities: [],
    leftOut: [],
    trace: {
      tool,
      outcome,
      argBytes: argBytes(call),
      sources: 0,
      chars: 0,
      cut: false,
      ms: 0,
    },
  };
}

function argBytes(call: LanguageModelToolCall): number {
  try {
    return Buffer.byteLength(JSON.stringify(call.input ?? null), 'utf8');
  } catch {
    return 0;
  }
}

/**
 * `read`, or a rejection once `ms` have passed. The read itself is not
 * stopped, only no longer waited for, and what it settles with is dropped.
 */
async function within<T>(ms: number, read: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new ReadTimedOut()), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    // A read given up on may still reject, with nobody left to hear it.
    read.catch(() => undefined);
  }
}

/** The whole lines of `text` that fit in `max` characters. */
function leadingLines(text: string, max: number): string {
  const cut = text.slice(0, max);
  const end = cut.lastIndexOf('\n');
  return end > 0 ? cut.slice(0, end) : '';
}

/** A tool as the model is shown it. Throws for a schema that is not an object. */
export function toModelTool(tool: AgentTool): LanguageModelTool {
  // As input: an argument with a default is one the model may leave out.
  const schema = z.toJSONSchema(tool.input, { io: 'input' }) as Record<
    string,
    unknown
  >;
  if (schema.type !== 'object') {
    throw new ServerError(`Agent tool ${tool.name} must take an object`);
  }
  delete schema.$schema;
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: schema,
  };
}
