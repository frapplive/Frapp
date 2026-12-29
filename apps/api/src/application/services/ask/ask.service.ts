import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  ASK_CONTACTS_MAX,
  joinNames,
  ASK_PROPOSALS_LEGACY_MAX,
  ASK_PROPOSALS_MAX,
  ASK_STREAM_VERSION,
  type AskAnswer,
  type AskDoor,
  type AskEffort,
  type AskEntity,
  type AskAttached,
  type AskAttachedShown,
  type AskFrom,
  type AskHistoryTurn,
  type AskSource,
  type AskStep,
  type AskStreamEvent,
  type AskUnavailableReason,
  addEventDays,
  askStepKind,
} from '@repo/validation';
import {
  LanguageModelError,
  type LanguageModelImage,
  type LanguageModelSource,
} from '#domain/adapters/language-model.interface';
import {
  aiCatalogEntry,
  type AiAgentTaskName,
} from '#domain/constants/ai-model-catalog';
import { SystemPermissions, WILDCARD } from '#domain/constants/permissions';
import {
  USER_REPOSITORY,
  type IUserRepository,
} from '#domain/repositories/user.repository.interface';
import {
  sealAskReportReceipt,
  type AskGivenRef,
} from '#domain/utils/ai-report-receipt';
import { localDateIn } from '#domain/utils/zoned-time';
import { placeCitations } from '#domain/utils/citation-placement';
import { aiStoredTextKeyRing } from '../../../config/ai-stored-text-config';
import { reportCaughtFailure } from '../../../infrastructure/observability/report-caught-failure';
import { runWithSharedReads } from '../../../infrastructure/supabase/request-reads';
import type {
  AiAgentRoundResult,
  AiUnavailable,
} from '../ai/ai-gateway.service';
import { aiConsentRefusal } from '../ai/ai-consent-refusal';
import { AiConsentService } from '../ai/ai-consent.service';
import { MemberService } from '../member.service';
import { RbacService } from '../rbac.service';
import {
  AgentLoopService,
  type AgentLoopEvent,
  type AgentLoopOutcome,
} from './agent/agent-loop.service';
import { askStepEnded } from './agent/agent-step';
import { agentTurnTrace, type AgentTurnEnd } from './agent/agent-turn-trace';
import {
  AGENT_PROPOSE_TOOLS,
  AGENT_READ_TOOLS,
  type AgentCard,
  type AgentContact,
  type AgentEntity,
  type AgentProposeTool,
  type AgentReadTool,
  type AgentSource,
  type AgentToolContext,
} from './agent/agent-tool';
import {
  ASK_AGENT_PROMPT_VERSION,
  ASK_CHAPTER_SOURCE_TITLE,
  ASK_FROM_SOURCE_TITLE,
  askAgentSystem,
  type AskNearDays,
} from './agent/ask-agent-prompt';
import { AiSuggestionChangeLogService } from '../ai-suggestion-change-log.service';
import {
  ASK_EDITS_ROWS_MAX,
  ASK_EDITS_SOURCE_ID,
  ASK_EDITS_SOURCE_TITLE,
  ASK_EDITS_WINDOW_DAYS,
  askEditsKindsFor,
  askEditsSource,
} from './agent/ask-edits-lessons';
import {
  ASK_CHAPTER_SOURCE_ID,
  AskChapterService,
} from './agent/ask-chapter.service';
import { AskFromService, type AskFromPart } from './agent/ask-from.service';
import { AskLinksService, citedTask } from './ask-links.service';
import { ownWords } from './agent/own-words';
import { AskTraceService } from './observe/ask-trace.service';
import {
  ASK_ASKER_SOURCE_TITLE,
  askAnswerMessages,
  askAskerSourceText,
  looksLikeAskerSourceTitle,
  titleStartsLike,
} from './ask-prompt';
import { toolsMemberMayUse } from './ask-tool';
import { nameInLine } from './ask-lines';
import {
  UNKNOWN_READ,
  channelRead,
  readOfOfficerSource,
  readOfSource,
  uniqueReads,
  type AskHistoryRead,
  type AskSourcesRead,
} from './ask-history-reads';

/** Ask's cards that change an event already on the calendar (#7997). */
const EDIT_CARD_TOOLS: ReadonlySet<string> = new Set([
  'add_agenda_items',
  'edit_event',
]);

/** The id of the source that says who is asking. */
const ASKER_SOURCE_ID = 'asker';

/** Where the asker source came from, for a posted answer's audience check. */
const ASKER_REF: AskGivenRef = {
  type: 'tool',
  name: ASKER_SOURCE_ID,
  reach: 'chapter',
};

/**
 * Where the recent-card changes came from. An answer never carries them (it
 * may not cite or mention the block), and what is in it is the chapter's
 * counts and the asker's own words, so, like the asker source, posting an
 * answer is not held back for it.
 */
const EDITS_REF: AskGivenRef = {
  type: 'tool',
  name: ASK_EDITS_SOURCE_ID,
  reach: 'chapter',
};

/** The role a chapter's alumni hold (`RbacService.getAlumniRoleId`). */
const ALUMNI_SYSTEM_KEY = 'ALUMNI';

/**
 * A round's words are held until this many are written, or the round ends:
 * a model sometimes says a line before it calls a tool, and that line is not
 * the answer. Past this it is taken to be writing the answer, and streams.
 */
const AGENT_TEXT_HOLD_CHARS = 160;

/** Which model call wrote an answer, and what it read with. */
interface AskRun {
  task: AiAgentTaskName;
  promptVersion: string;
  /** The reads that ran, by name. */
  tools: readonly string[];
  /**
   * What the model was given beside its sources, for Ask History's check
   * (#7425): what the member had open, and the channels the answer may name.
   */
  contextReads?: readonly AskHistoryRead[];
  /** The records History's chips name: attached, or the channel asked from. */
  attached?: readonly AskAttachedShown[];
}

export interface AskInput {
  /** From `ChapterGuard`. Never from the request body or a model. */
  chapterId: string;
  /** The asker, from the auth guard. */
  userId: string;
  question: string;
  /**
   * The conversation before this question, oldest first, as the client holds
   * it. Nothing here is trusted as a source: it is what the asker says was
   * said, and it reaches only the asker's own answer.
   */
  history?: readonly AskHistoryTurn[];
  /**
   * What the member had open when they asked. Ids from the client: each is
   * looked up as the asker before anything about it reaches a model
   * (`AskFromService`).
   */
  from?: AskFrom;
  /**
   * Records the member attached to the question (the field's chips), read
   * as `from` is.
   */
  attached?: readonly AskAttached[];
  /**
   * Photos attached to the question, read from storage for the model
   * (`AskPhotosService.load`). Seen with this question only.
   */
  images?: readonly LanguageModelImage[];
  /** {@link images}' upload paths, which a saved turn keeps with its chat. */
  photoPaths?: readonly string[];
  /** How hard to work on it (`AGENT_LIMITS`). */
  effort?: AskEffort;
  /** Where the member asked from. Counted in the turn's trace, never read. */
  door?: AskDoor;
  /** The chapter's module switches, as `ChapterGuard` read them. */
  enabledModules: Record<string, boolean> | null;
  /** The asker's IANA time zone. */
  timeZone: string;
  signal?: AbortSignal;
  /**
   * The client draws proposal cards, and how: `one` in place of an answer
   * (a `proposal` event, every build since the conversation), `many` on the
   * answer (`AskAnswer.proposals`). It then
   * offers a member who may have Frapp act the cards it can propose. Left
   * out, the turn only ever answers.
   */
  cards?: 'one' | 'many';
  /**
   * With `many`: the client draws up to `ASK_PROPOSALS_MAX` cards and the
   * event shapes of #6099 (`card_shapes`). Without it a turn makes at most
   * `ASK_PROPOSALS_LEGACY_MAX`, which is all a build from before it parses,
   * and only timed event cards.
   */
  cardShapes?: boolean;
  /**
   * With `cardShapes`: the client draws edits to an existing event (#7997).
   * Without it the tools that propose them are not offered.
   */
  cardEdits?: boolean;
  /**
   * Told, when an answer is settled and before `done` is sent, what the
   * model was given, cited or not: whose channel messages, and each record
   * and live read (`AskSourcesRead`). Ask History keeps the authors beside a
   * saved turn so the answer can be taken out when one of them stops sharing
   * with AI (#7364), and the reads sealed on it so each later open checks
   * them again as the member (#7425). Not told for a turn that ends
   * unavailable or in a card.
   */
  onSourcesRead?: (read: AskSourcesRead) => void;
}

/**
 * What a question yields: the stream's own events, or, from the tool loop
 * for a client that draws cards, the card the turn ended in place of an
 * answer. The route sends that one as a `proposal` event.
 */
export type AskTurnEvent = AskStreamEvent | { type: 'act'; outcome: AgentCard };

/** One source handed to the model, with what a citation of it shows. */
interface AskSourceEntry {
  model: LanguageModelSource;
  view: AskSource;
  chat: boolean;
  /** Chat: whose words are in it. Empty for every other source. */
  authorIds: readonly string[];
  /** Where it came from, for the report receipt (`AskGivenRef`). */
  ref: AskGivenRef;
  /**
   * The record it is, for Ask History's check on each open (#7425). Null
   * for a live read, which History keeps by its tool's name instead, unless
   * it needed an officer's permission.
   */
  read: AskHistoryRead | null;
  /** The asker's open tasks its lines are, on a list of them. */
  tasks?: AgentSource['tasks'];
}

type AskEventFields = AskStreamEvent extends infer E
  ? E extends AskStreamEvent
    ? Omit<E, 'v'>
    : never
  : never;

function event(fields: AskEventFields): AskStreamEvent {
  return { v: ASK_STREAM_VERSION, ...fields };
}

function emptyAnswer(
  status: AskAnswer['status'],
  fields: Partial<AskAnswer> = {},
): AskAnswer {
  return {
    status,
    reason: null,
    text: '',
    citations: [],
    sources: [],
    left_out_messages: 0,
    unlinked_messages: 0,
    unverified_citations: 0,
    truncated: false,
    saved: false,
    report_receipt: null,
    ...fields,
  };
}

/** Why a gateway call was not made, in the words the clients know. */
export function unavailableReason(result: AiUnavailable): AskUnavailableReason {
  if (result.reason === 'consent') {
    return result.detail === 'chapter_off' ? 'chapter_off' : 'consent_required';
  }
  if (result.reason === 'spend_cap') {
    if (result.detail === 'chapter_cap') return 'chapter_limit';
    if (result.detail === 'member_cap') return 'member_limit';
  }
  return 'not_available';
}

/** A day written out in full, in the asker's zone. Shared with Do (#718). */
export function longDate(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone,
  }).format(date);
}

/** The day `days` after the one a clock in `timeZone` shows, `YYYY-MM-DD`. */
function dayFrom(now: Date, days: number, timeZone: string): string {
  return addEventDays(localDateIn(now, timeZone), days) as string;
}

/** The days a member calls by a word, and how far each is from today. */
const NEAR_DAYS = { yesterday: -1, today: 0, tomorrow: 1 } as const;

/**
 * What the prompt says of today: its date, and the two beside it, so the
 * model never has to count.
 */
function nearDays(now: Date, timeZone: string): AskNearDays {
  const date = (days: number) =>
    longDate(new Date(`${dayFrom(now, days, timeZone)}T12:00:00Z`), 'UTC');
  return {
    yesterday: date(NEAR_DAYS.yesterday),
    today: date(NEAR_DAYS.today),
    tomorrow: date(NEAR_DAYS.tomorrow),
  };
}

/**
 * A source's day as the model reads it, in the asker's zone like the "Today
 * is" line beside it: a message sent Saturday evening in Los Angeles is
 * Saturday's, though its UTC timestamp is already Sunday. One from today,
 * yesterday or tomorrow says so, because a model handed only the date tells
 * the member what they did "on December 28" on December 28.
 */
function sourceDay(iso: string | null, timeZone: string, now: Date): string {
  if (!iso) return '';
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  const day = localDateIn(at, timeZone);
  const near = Object.entries(NEAR_DAYS).find(
    ([, days]) => dayFrom(now, days, timeZone) === day,
  );
  return `${longDate(at, timeZone)}${near ? ` (${near[0]})` : ''}`;
}

/** Before the title of one of Frapp's own help pages, and nothing else's. */
const ASK_HELP_SOURCE_TITLE = 'Frapp help page';

/** The kinds that come from the index. Every other kind is a live record. */
const INDEXED_KINDS: ReadonlySet<string> = new Set([
  'document',
  'minutes',
  'chat',
]);

/**
 * What the model reads as the name of something a tool returned. Chat is
 * labelled as chat, with its channel and day, and live data as read just
 * now (C8). Only the asker block may carry its title.
 */
function agentSourceTitle(
  source: AgentSource,
  timeZone: string,
  now: Date,
): string {
  const title = source.chat
    ? `Chat message in ${source.title}, ${sourceDay(source.date, timeZone, now)}`
    : source.kind === 'help'
      ? `${ASK_HELP_SOURCE_TITLE}: ${source.title}`
      : !INDEXED_KINDS.has(source.kind)
        ? `${source.title} (live data, read just now)`
        : [
            source.title,
            source.about,
            source.detail,
            sourceDay(source.date, timeZone, now),
          ]
            .filter(Boolean)
            .join(', ');
  // Only the server's own blocks say who is asking, where from, what is open
  // to them, or how members changed recent cards, and only Frapp's own pages
  // say they are.
  return looksLikeAskerSourceTitle(title) ||
    (source.kind !== 'help' && titleStartsLike(title, ASK_HELP_SOURCE_TITLE)) ||
    titleStartsLike(title, ASK_FROM_SOURCE_TITLE) ||
    titleStartsLike(title, ASK_CHAPTER_SOURCE_TITLE) ||
    titleStartsLike(title, ASK_EDITS_SOURCE_TITLE)
    ? `Chapter source: ${title}`
    : title;
}

/**
 * Who else may open a source the loop read, as the receipt keeps it for a
 * post to a channel (#4713). The tool said it (`AgentSourceAudience`); one
 * that said nothing is `other`, which is never treated as open to all, so
 * the asker is warned about it.
 */
function agentSourceRef(source: AgentSource): AskGivenRef {
  if (source.chat) return { type: 'chat' };
  const audience = source.audience;
  switch (audience?.type) {
    case 'document':
    case 'meeting':
      return { type: audience.type, id: audience.id };
    case 'chapter':
    case 'asker':
      return { type: 'tool', name: source.id, reach: audience.type };
    case 'events':
      return {
        type: 'tool',
        name: source.id,
        reach: 'events',
        ...(audience.limited.length > 0 ? { events: audience.limited } : {}),
      };
    default:
      return { type: 'other' };
  }
}

function agentSourceEntry(source: AgentSource, title: string): AskSourceEntry {
  return {
    chat: source.chat,
    authorIds: source.chat ? source.authorIds : [],
    ref: agentSourceRef(source),
    read: source.chat
      ? (readOfSource(source) ?? UNKNOWN_READ)
      : (readOfOfficerSource(source) ?? readOfSource(source)),
    model: { id: source.id, title, text: source.text },
    ...(source.tasks ? { tasks: source.tasks } : {}),
    view: {
      id: source.id,
      kind: source.kind,
      title: source.title,
      // A chat source's detail is whose message it is.
      detail: source.chat ? null : source.detail,
      date: source.date,
      target: source.target,
      ...(source.chat && source.detail ? { author: source.detail } : {}),
    },
  };
}

/**
 * "Here's how to reach @Jordan Lee.": the sentence a contact card comes
 * with when nothing the model wrote stands. A name is the one the tool used,
 * so `namedIn` links it.
 */
function contactSentence(
  contacts: readonly AgentContact[],
  entities: readonly AgentEntity[],
): string {
  const names = contacts.map((contact) => {
    const entity = entities.find(
      (e) => e.type === 'member' && e.id === contact.userId,
    );
    return entity ? `@${entity.name}` : contact.name;
  });
  return `Here's how to reach ${joinNames(names)}.`;
}

/**
 * Of the members and channels the tools named, the ones the answer names:
 * `@Name` for a member, `#name` for a channel, as the prompt asks for them.
 * A client links only these, so a name the model made up is plain text, and
 * so is a real name it did not mark.
 */
function namedIn(text: string, entities: readonly AgentEntity[]): AskEntity[] {
  // One name, one thing: two members called the same cannot be told apart
  // by a name in the text, so neither is linked.
  const byMark = new Map<string, AskEntity | null>();
  for (const entity of entities) {
    const name = entity.name.trim();
    if (!name) continue;
    const mark = `${entity.type === 'member' ? '@' : '#'}${name}`;
    const held = byMark.get(mark);
    if (held === undefined) {
      byMark.set(mark, { type: entity.type, id: entity.id, name });
    } else if (held !== null && held.id !== entity.id) byMark.set(mark, null);
  }
  const marks = [...byMark.keys()];
  return [...byMark].flatMap(([mark, entity]): AskEntity[] =>
    entity !== null && marksText(text, mark, marks) ? [entity] : [],
  );
}

/**
 * Whether `text` has `mark` standing on its own: not running on into more
 * of a word ("#general" in "#general-chat"), and not as the start of a
 * longer mark the tools also named ("@Sam" in "@Sam Lee").
 */
function marksText(
  text: string,
  mark: string,
  marks: readonly string[],
): boolean {
  const longer = marks.filter(
    (other) => other.length > mark.length && other.startsWith(mark),
  );
  for (
    let at = text.indexOf(mark);
    at !== -1;
    at = text.indexOf(mark, at + 1)
  ) {
    const rest = text.slice(at);
    if (/^[\p{L}\p{N}_-]/u.test(rest.slice(mark.length))) continue;
    if (!longer.some((other) => rest.startsWith(other))) return true;
  }
  return false;
}

/**
 * Frapp Intelligence (#450, #451, `spec/behavior/ai.md`): one member's question,
 * answered from what that member could open, with every claim tied to a
 * source the server checked.
 *
 * A question runs the tool loop (`AgentLoopService`, epic #4898), and each
 * rule is here, in the product, not in a prompt
 * (`frapp-internal/security/ai-injection-controls.mdx` C1 to C8):
 *
 * 1. **Only reads the asker may make.** A tool is offered only after its
 *    route's permission and module were checked for the asker, runs with the
 *    asker's chapter and id, and a result from any other chapter is dropped
 *    (C2, C4, C5). Chat is read only from members who said yes.
 * 2. **Who is asking is context, not proof** (#4890): it goes beside the
 *    question, is never shown as a source, and a citation of it backs
 *    nothing. An earlier turn is context too, never a source.
 * 3. **No answer without a source.** The gateway keeps only the quotes that
 *    are word for word in a source a tool returned; an answer left with none
 *    is replaced by "couldn't find that" (C6, C7). The clients replace what
 *    they streamed with this final answer.
 * 4. **A card, never a change.** A member who may have Frapp act, in a client
 *    that draws cards, can be offered a card to confirm; nothing is changed
 *    by the model.
 *
 * **What the stream says it is doing is what happened** (#4701): a step
 * carries tool names and a count, never a title or a passage.
 *
 * Nothing is stored here, and no question, answer or source text is logged.
 */
@Injectable()
export class AskService {
  private readonly logger = new Logger(AskService.name);

  constructor(
    private readonly consent: AiConsentService,
    private readonly rbac: RbacService,
    private readonly members: MemberService,
    @Inject(USER_REPOSITORY) private readonly users: IUserRepository,
    private readonly loop: AgentLoopService,
    @Inject(AGENT_READ_TOOLS)
    private readonly agentTools: readonly AgentReadTool[],
    private readonly trace: AskTraceService,
    private readonly from: AskFromService,
    private readonly chapter: AskChapterService,
    @Inject(AGENT_PROPOSE_TOOLS)
    private readonly proposeTools: readonly AgentProposeTool[],
    private readonly links: AskLinksService,
    @Optional()
    private readonly edits?: AiSuggestionChangeLogService,
  ) {}

  /** The live reads by name: what History checks by tool. */
  private readToolNamesCache: ReadonlySet<string> | null = null;
  private get readToolNames(): ReadonlySet<string> {
    this.readToolNamesCache ??= new Set(
      this.agentTools
        .filter((tool) => tool.effect === 'read')
        .map((tool) => tool.name),
    );
    return this.readToolNamesCache;
  }

  /**
   * Refuses, before any stream begins, a member who cannot ask: the
   * president has Ask off (`ai.chapter_off`), or the member has not said yes
   * on the AI sheet (`ai.consent.required`). The gateway checks the same
   * again before every call; this is so a client gets an ordinary error it
   * can act on instead of a stream that opens and ends.
   */
  async assertMayAsk(chapterId: string, userId: string): Promise<void> {
    const entry = aiCatalogEntry('ask.agent');
    const decision = await this.consent.check({
      chapterId,
      actingUserId: userId,
      task: 'ask.agent',
      family: entry.family,
      provider: entry.provider,
      model: entry.model,
      promptVersion: ASK_AGENT_PROMPT_VERSION,
    });
    if (!decision.allowed) throw aiConsentRefusal(decision.reason);
  }

  async *ask(
    input: AskInput,
    now: Date = new Date(),
  ): AsyncGenerator<AskTurnEvent, void, void> {
    const askId = randomUUID();
    yield event({ type: 'start', ask_id: askId });
    yield this.step('searching');

    const held = new Set(
      await this.rbac.getEffectivePermissions(input.chapterId, input.userId),
    );
    yield* this.askWithTools(input, askId, held, now);
  }

  /**
   * The tool loop (epic #4898). The model is offered the reads this member
   * may use and decides what to read; what it reads may lead it to read
   * more, as the asker, or, for a member who may have Frapp act in a client
   * that draws cards (`cards`), to prepare a card that member confirms
   * (`AgentLoopService` has the rules). Nothing is searched for it ahead of
   * time: a miss is the model saying so, or an answer left with no checked
   * source.
   *
   * Who is asking goes beside the question and is never a source; an answer
   * stands only with a citation the gateway found word for word in something
   * a tool returned.
   */
  private async *askWithTools(
    input: AskInput,
    askId: string,
    held: ReadonlySet<string>,
    now: Date,
  ): AsyncGenerator<AskTurnEvent, void, void> {
    const offered = toolsMemberMayUse(
      this.agentTools.filter((tool) => tool.effect === 'read'),
      held,
      input.enabledModules,
    );
    // Cards: only for a client that draws them, and a member who holds
    // `ai:act` with `members:view` (a card names members), as the request
    // route's guard requires. Then each action on its own route's rule.
    // `ActService` checks all of it again before it looks anything up.
    const mayAct =
      input.cards !== undefined &&
      (held.has(WILDCARD) ||
        (held.has(SystemPermissions.AI_ACT) &&
          held.has(SystemPermissions.MEMBERS_VIEW)));
    const proposable = mayAct
      ? toolsMemberMayUse(
          this.proposeTools.filter(
            (tool) =>
              tool.effect === 'propose' &&
              (input.cardEdits === true || !EDIT_CARD_TOOLS.has(tool.name)),
          ),
          held,
          input.enabledModules,
        )
      : [];
    // Set as each read comes back, before the next round can propose a card.
    let readChat = false;
    const toolContext: AgentToolContext = {
      chapterId: input.chapterId,
      userId: input.userId,
      now,
      timeZone: input.timeZone,
      permissions: held,
      enabledModules: input.enabledModules,
      ...(input.signal === undefined ? {} : { signal: input.signal }),
      askId,
      question: input.question,
      readChat: () => readChat,
      ...(input.cardShapes === true ? { cardShapes: true } : {}),
    };
    // Who is asking, what they had open, each looked up as them
    // (`AskFromService`), what is open and closed to them
    // (`AskChapterService`), and, when they may get cards, how members changed
    // this chapter's recent ones (2026-12-01, `ask-edits-lessons.ts`).
    const [asker, openAt, open, edits] = await runWithSharedReads(() =>
      Promise.all([
        this.asker(input, held),
        this.from.read(input.from, toolContext, input.attached),
        this.chapter.read(
          toolContext,
          this.agentTools.filter((tool) => tool.effect === 'read'),
          offered,
          this.proposeTools,
        ),
        proposable.length > 0 ? this.editsSource(input, now, proposable) : null,
      ]),
    );
    // No tool has run and no model has been asked for a member who has left.
    if (input.signal?.aborted) return;
    const context = [
      ...(asker ? [asker] : []),
      ...(open ? [open.source] : []),
      ...openAt.map(({ source }) => source),
      ...(edits ? [edits] : []),
    ];
    const titleOf = (source: AgentSource) =>
      agentSourceTitle(source, input.timeZone, now);
    // What the turn's trace says of it beside what the loop did (#4902).
    // Every way out below this line records one, and none holds any text.
    const began = Date.now();
    let recorded = false;
    const traced = (end: AgentTurnEnd): Promise<boolean> => {
      recorded = true;
      return this.trace.record(
        agentTurnTrace(
          {
            askId,
            chapterId: input.chapterId,
            userId: input.userId,
            door: input.door ?? 'ask',
            effort: input.effort ?? 'default',
            task: 'ask.agent',
            promptVersion: ASK_AGENT_PROMPT_VERSION,
            startedAt: now,
            durationMs: Date.now() - began,
            isFollowUp: (input.history?.length ?? 0) > 0,
            toolsOffered: [...offered, ...proposable].map((tool) => tool.name),
          },
          end,
        ),
      );
    };
    let pending = '';
    let writing = false;
    let outcome: AgentLoopOutcome | null = null;
    const turn = this.loop.run({
      task: 'ask.agent',
      promptVersion: ASK_AGENT_PROMPT_VERSION,
      system: askAgentSystem(
        nearDays(now, input.timeZone),
        {
          asker: asker !== null,
          from: openAt.length > 0,
          chapter: open !== null,
          cards: proposable.length > 0,
          edits: edits !== null,
          photos: (input.images?.length ?? 0) > 0,
        },
        input.effort === 'more',
      ),
      messages: askAnswerMessages(
        input.question,
        // A question tapped from the opening suggestions is not the
        // member's own words: it can name a record another member wrote.
        // So it is not among the earlier turns of a model that may propose
        // (C3), as it never was for the request reading.
        proposable.length > 0
          ? input.history?.filter((turn) => turn.suggested !== true)
          : input.history,
        input.images,
      ),
      context,
      tools: [...offered, ...proposable],
      // A client that draws a card only in place of an answer gets one.
      // A build from before #6099 refuses an answer with more than five.
      maxCards:
        input.cards !== 'many'
          ? 1
          : input.cardShapes === true
            ? ASK_PROPOSALS_MAX
            : ASK_PROPOSALS_LEGACY_MAX,
      toolContext,
      call: { chapterId: input.chapterId, actingUserId: input.userId },
      titleOf,
      ...(input.effort === undefined ? {} : { effort: input.effort }),
      ...(input.signal === undefined ? {} : { signal: input.signal }),
    });
    try {
      for (;;) {
        let next: IteratorResult<AgentLoopEvent, void>;
        try {
          next = await turn.next();
        } catch (error) {
          const kind =
            error instanceof LanguageModelError ? error.kind : 'unknown';
          // A call cut off because the member left did not fail.
          await traced(
            kind === 'aborted' || input.signal?.aborted
              ? { kind: 'stopped' }
              : { kind: 'error', errorKind: kind },
          );
          throw error;
        }
        if (next.done) break;
        const part = next.value;
        if (part.type === 'text') {
          pending += part.delta;
          if (writing || pending.length >= AGENT_TEXT_HOLD_CHARS) {
            if (!writing) {
              writing = true;
              yield this.step('writing');
            }
            yield event({ type: 'text', delta: pending });
            pending = '';
          }
        } else if (part.type === 'discard') {
          // The words were not the answer: they came before a call, or the
          // answer was sent back. Any that already went out come off.
          if (writing) yield event({ type: 'discard' });
          pending = '';
          writing = false;
        } else if (part.type === 'tool' && part.effect === 'propose') {
          // Said from the loop's own progress: a card is being worked out.
          yield this.step('proposing');
        } else if (part.type === 'tool') {
          yield event({
            type: 'status',
            step: 'reading',
            tool: part.name,
            label: part.reading,
            call: part.call,
            kind: askStepKind(part.name),
          });
        } else if (part.type === 'read') {
          if (part.sources.some((source) => source.chat)) readChat = true;
          yield event(askStepEnded(part));
        } else outcome = part.outcome;
      }
    } finally {
      // Whoever was reading this stream stopped (the member left, or the
      // turn became a card) while the loop was mid-round: close it, so the
      // model call under it is settled, and say so in the trace.
      if (outcome === null) {
        await turn.return(undefined);
        if (!recorded) await traced({ kind: 'stopped' });
      }
    }
    // The loop ends with nothing for a member who left.
    if (outcome === null) return;
    if (pending && outcome.result.status === 'ok') {
      if (!writing) yield this.step('writing');
      yield event({ type: 'text', delta: pending });
    }

    const entries = outcome.sources.map((source) =>
      agentSourceEntry(source, titleOf(source)),
    );
    const ran = new Set(
      outcome.rounds.flatMap((round) =>
        round.calls.flatMap((call) =>
          call.outcome === 'ok' ? [call.tool] : [],
        ),
      ),
    );
    const run: AskRun = {
      task: 'ask.agent',
      promptVersion: ASK_AGENT_PROMPT_VERSION,
      tools: [...ran],
      attached: openAt.flatMap((part) =>
        part.attached ? [part.attached] : [],
      ),
      contextReads: [
        // What the member had open, read beside the question.
        ...openAt.flatMap((part) => (part.read ? [part.read] : [])),
        // A channel a result named (a list of channels names them in one
        // source with no link), which the answer may name too.
        ...outcome.entities.flatMap((entity) =>
          entity.type === 'channel' ? [channelRead(entity.id)] : [],
        ),
      ],
    };
    let answer = this.answerFrom(
      outcome.result,
      entries,
      outcome.leftOutMessages,
      outcome.unlinkedMessages,
      input.images?.length ?? 0,
    );
    // A turn cut off at the length limit before it wrote anything that
    // stands did not look and find nothing. It is not an answer at all.
    if (
      outcome.result.status === 'ok' &&
      outcome.result.truncated &&
      answer.status === 'not_found'
    ) {
      answer = emptyAnswer('unavailable', { reason: 'not_available' });
    }
    // What the turn's propose calls came to (`AgentProposeTool`).
    const waiting = outcome.cards.filter(
      (card): card is Extract<AgentCard, { status: 'proposed' }> =>
        card.status === 'proposed',
    );
    // A card ends the turn in place of the answer, as a typed request's
    // does, in two cases. A client that draws one card at a time got one:
    // the card is the turn, whatever was written beside it. Or nothing was
    // proposed and nothing written stands, and a propose call came back
    // asking which event or for a detail left unsaid: the member is asked
    // on the card, in the app's own words, not in a model's uncited ones.
    // Beside an answer that stands, the model was told to say what it
    // needs, and that sentence is in the answer. Beside other cards with no
    // answer that stands, the ask is not shown: the cards are (#4899 notes
    // this as a gap for the client that draws cards on an answer).
    const inPlace: AgentCard | undefined =
      (input.cards === 'many' ? undefined : waiting[0]) ??
      (waiting.length === 0 && answer.status !== 'answered'
        ? outcome.cards[outcome.cards.length - 1]
        : undefined);
    if (inPlace) {
      // The chips of a saved card turn come from here (#8548).
      this.tellSourcesRead(input, entries, run);
      // Nothing is kept and no receipt is made, as for a typed request.
      await traced({
        kind: 'ended',
        outcome,
        status: 'proposal',
        citationsKept: 0,
        readChat: entries.some((entry) => entry.chat),
        truncated: false,
      });
      yield { type: 'act', outcome: inPlace };
      return;
    }
    if (waiting.length > 0) {
      // Cards under the answer. With no answer that stands, the cards are
      // the whole of it: no text, because none the model wrote had a source.
      if (answer.status !== 'answered') {
        answer = emptyAnswer('answered', {
          left_out_messages: outcome.leftOutMessages,
          unlinked_messages: outcome.unlinkedMessages,
          read_chat: entries.some((entry) => entry.chat),
        });
      }
      answer.proposals = waiting.map((card) => card.suggestion.id);
      // What each card says beside it, as a typed request's card does: a
      // name left off, or one that could be two members (#6645).
      const noted = waiting.filter((card) => card.notes.length > 0);
      if (noted.length > 0) {
        answer.proposal_notes = Object.fromEntries(
          noted.map((card) => [
            card.suggestion.id,
            card.notes.map((note) => ({ ...note })),
          ]),
        );
      }
    } else if (
      answer.status === 'not_found' &&
      outcome.result.status === 'ok' &&
      outcome.result.droppedCitations === 0 &&
      !outcome.result.truncated
    ) {
      // No citation stood, and none was tried and dropped: what the model
      // wrote may be a reply that rests on no source, which is shown as one
      // sentence in Frapp's own words (`own-words.ts`).
      const sentence = ownWords(outcome.result.text);
      if (sentence !== null) {
        answer = emptyAnswer('answered', {
          text: sentence,
          own_words: true,
          left_out_messages: outcome.leftOutMessages,
          unlinked_messages: outcome.unlinkedMessages,
          read_chat: entries.some((entry) => entry.chat),
        });
      }
    }
    // Contact cards (`member_contact`, Paul 2026-12-03): the email and phone
    // the asker could read on the profile, put under the answer by the
    // server. The model never saw them. When the model wrote nothing that
    // stands and nothing was tried and dropped, the cards come with one
    // sentence in Frapp's own words naming whose they are, so a client from
    // before cards still links the profile. A refusal, an unavailable turn
    // or dropped quotes keep their own status, with the cards under them.
    const contacts = outcome.contacts.slice(0, ASK_CONTACTS_MAX);
    if (contacts.length > 0) {
      if (
        answer.status === 'not_found' &&
        outcome.result.status === 'ok' &&
        outcome.result.droppedCitations === 0
      ) {
        answer = emptyAnswer('answered', {
          text: contactSentence(contacts, outcome.entities),
          own_words: true,
          left_out_messages: outcome.leftOutMessages,
          unlinked_messages: outcome.unlinkedMessages,
          read_chat: entries.some((entry) => entry.chat),
        });
      }
      answer.contacts = contacts.map((contact) => ({
        user_id: contact.userId,
        name: contact.name,
        email: contact.email,
        phone: contact.phone,
      }));
    }
    if (answer.status === 'answered') {
      answer.entities = namedIn(answer.text, [
        ...outcome.entities,
        ...(open?.entities ?? []),
      ]);
      // Which addresses in it are links (#8555): the ones a cited source
      // holds word for word, never one only the model wrote.
      const given = entries.map(({ model, tasks }) => ({
        id: model.id,
        text: model.text,
        ...(tasks ? { tasks } : {}),
      }));
      const links = await this.links.linksOf(input.chapterId, answer, given);
      if (links.length > 0) {
        answer.links = links;
        answer.link_task =
          held.has(WILDCARD) || held.has(SystemPermissions.TASKS_MANAGE)
            ? citedTask(answer, given)
            : null;
      }
    }
    const written = outcome.result.status === 'ok' ? outcome.result.text : '';
    // The channels the answer names from the block of what is open to them.
    // Only those are kept as read: the block lists every channel they are
    // in, and a saved answer is taken out once its member can't open one of
    // the channels kept with it (`AskHistoryAccessService`).
    const channelsNamed = namedIn(
      `${answer.text}\n${written}`,
      (open?.entities ?? []).filter((entity) => entity.type === 'channel'),
    );
    this.tellSourcesRead(input, entries, {
      ...run,
      contextReads: [
        ...(run.contextReads ?? []),
        ...channelsNamed.map((channel) => channelRead(channel.id)),
      ],
    });
    answer.report_receipt = this.receipt(
      askId,
      input,
      answer,
      written,
      entries,
      run,
      now,
      [...context, ...entries.map((entry) => entry.model)],
      openAt,
      channelsNamed.length > 0,
    );
    // An answer can be rated only when its trace was kept, so the id the
    // thumbs name goes out only then (`AskFeedbackService`).
    const kept = await traced({
      kind: 'ended',
      outcome,
      status: answer.status,
      citationsKept: answer.citations.length,
      readChat: answer.read_chat === true,
      truncated: answer.truncated,
    });
    if (kept) answer.ask_id = askId;
    yield this.done(answer);
  }

  /** Step 5 and 6: what the member is finally shown. */
  private answerFrom(
    result: AiAgentRoundResult | null,
    entries: readonly AskSourceEntry[],
    leftOut: number,
    unlinked = 0,
    /** Photos attached to the question (#8327). */
    photos = 0,
  ): AskAnswer {
    if (result === null) return emptyAnswer('not_found');
    if (result.status === 'unavailable') {
      return emptyAnswer('unavailable', { reason: unavailableReason(result) });
    }
    if (result.status === 'refused') return emptyAnswer('refused');
    const byId = new Map(entries.map((entry) => [entry.model.id, entry]));
    // The gateway already dropped every quote it could not find in the
    // source it names; a citation of something that was never handed over
    // cannot get past it, and is not trusted here either.
    const kept = result.citations.filter((citation) =>
      byId.has(citation.sourceId),
    );
    if (kept.length === 0) {
      // What the member's own photos show needs no source, as their own
      // words don't (#8327): an answer that cites nothing stands beside
      // photos, under Frapp's own-words line, unless it tried to cite the
      // chapter and every quote was dropped.
      const text = result.text.trim();
      if (
        photos > 0 &&
        text !== '' &&
        result.droppedCitations === 0 &&
        !('truncated' in result && result.truncated)
      ) {
        return emptyAnswer('answered', {
          text,
          own_words: true,
          left_out_messages: leftOut,
          unlinked_messages: unlinked,
        });
      }
      // No answer without a source: whatever the model wrote, nothing the
      // server could find in a source backs it.
      return emptyAnswer('not_found', {
        left_out_messages: leftOut,
        unlinked_messages: unlinked,
        unverified_citations: result.droppedCitations,
      });
    }

    const text = result.text.trimEnd();
    const sources: AskSource[] = [];
    const indexById = new Map<string, number>();
    const citations = placeCitations(text, kept).map((citation) => {
      let index = indexById.get(citation.sourceId);
      const entry = byId.get(citation.sourceId);
      if (index === undefined && entry) {
        index = sources.length;
        indexById.set(citation.sourceId, index);
        sources.push(entry.view);
      }
      return { source: index ?? 0, at: citation.at, quote: citation.quote };
    });
    return emptyAnswer('answered', {
      text,
      citations,
      sources,
      left_out_messages: leftOut,
      unlinked_messages: unlinked,
      unverified_citations: result.droppedCitations,
      truncated: result.truncated,
      // Said whether or not a chat source is cited: a sentence can draw on a
      // message whose quote was dropped, and the client must not send it
      // back as history either way.
      read_chat: entries.some((entry) => entry.chat),
    });
  }

  /**
   * How members changed this chapter's recent Ask cards of the kinds this
   * member may be offered, and the asker's own changes in their words, or
   * null when there is none to give. Never throws: the answer goes on
   * without it.
   */
  private async editsSource(
    input: AskInput,
    now: Date,
    proposable: readonly AgentProposeTool[],
  ): Promise<LanguageModelSource | null> {
    if (!this.edits) return null;
    const kinds = askEditsKindsFor(proposable.map((tool) => tool.name));
    if (kinds.size === 0) return null;
    try {
      const { rows, opened } = await this.edits.recentForAsk(
        input.chapterId,
        input.userId,
        now,
        { days: ASK_EDITS_WINDOW_DAYS, limit: ASK_EDITS_ROWS_MAX },
      );
      return askEditsSource(
        rows.filter((row) => kinds.has(row.kind)),
        opened,
      );
    } catch (error) {
      this.logger.warn(
        `Ask: recent card changes could not be read (${
          error instanceof Error ? error.name : 'unknown'
        }); answering without them`,
      );
      return null;
    }
  }

  /**
   * Who is asking, as a source (#4890): their name, the roles they hold and
   * whether they are an alum, which is what the roster shows of them. So it
   * is read only for a member who may open the roster, and nothing else
   * about them reaches a model (`ai.md` § Live structured data). A read that
   * fails means an answer that does not know the asker, not no answer.
   */
  private async asker(
    input: AskInput,
    held: ReadonlySet<string>,
  ): Promise<LanguageModelSource | null> {
    if (!held.has(WILDCARD) && !held.has(SystemPermissions.MEMBERS_VIEW)) {
      return null;
    }
    try {
      const [member, users, roles] = await Promise.all([
        this.members.findByUserAndChapter(input.userId, input.chapterId),
        this.users.findDisplayIdentitiesByIds([input.userId]),
        this.rbac.findByChapter(input.chapterId),
      ]);
      const name = nameInLine(users[0]?.display_name);
      if (!name) return null;
      // Role ids are compared lower-cased, as `RbacService` compares them:
      // a member's list can carry an id in another case, or a role since
      // deleted.
      const byId = new Map(roles.map((role) => [role.id.toLowerCase(), role]));
      const mine = [
        ...new Set((member.role_ids ?? []).map((id) => id.toLowerCase())),
      ].flatMap((id) => byId.get(id) ?? []);
      return {
        id: ASKER_SOURCE_ID,
        title: ASK_ASKER_SOURCE_TITLE,
        text: askAskerSourceText({
          name,
          // The commas between roles are this line's own, so a role's name
          // loses the characters that would read as another role or line.
          roles: mine.map((role) => nameInLine(role.name)).filter(Boolean),
          alumni: mine.some((role) => role.system_key === ALUMNI_SYSTEM_KEY),
        }),
      };
    } catch (error) {
      this.logger.warn(
        `Ask: who is asking could not be read (${
          error instanceof Error ? error.name : 'unknown'
        }); answering without it`,
      );
      return null;
    }
  }

  /**
   * Tells Ask History what a settled answer read
   * (`AskInput.onSourcesRead`). Every answer that is shown, and every card
   * in place of one, passes here.
   */
  private tellSourcesRead(
    input: AskInput,
    entries: readonly AskSourceEntry[],
    run: AskRun,
  ): void {
    input.onSourcesRead?.({
      authorIds: [...new Set(entries.flatMap((entry) => entry.authorIds))],
      ...(run.attached?.length ? { attached: run.attached } : {}),
      reads: uniqueReads([
        ...entries.flatMap((entry) => (entry.read ? [entry.read] : [])),
        ...(run.contextReads ?? []),
        ...run.tools
          .filter((name) => this.readToolNames.has(name))
          .map((name): AskHistoryRead => ({ type: 'tool', name })),
      ]),
    });
  }

  /**
   * "Report this" (#4315): the exchange, sealed into the answer so it can be
   * handed back with a report, and nothing stored now. Null when the server
   * holds no sealing key, or when no answer was attempted. Never throws: a
   * receipt that could not be made costs the member only the text in a
   * report, never their answer.
   */
  private receipt(
    askId: string,
    input: AskInput,
    answer: AskAnswer,
    written: string,
    entries: readonly AskSourceEntry[],
    run: AskRun,
    now: Date,
    /** What the model was handed, when it was handed anything. */
    given: readonly LanguageModelSource[] = [],
    /** What the member had open, which is in `given` beside the asker. */
    openAt: readonly AskFromPart[] = [],
    /** The answer names a channel the model knew from the asker's own list. */
    namesOwnChannel = false,
  ): string | null {
    if (answer.status === 'unavailable') return null;
    try {
      const entry = aiCatalogEntry(run.task);
      const quoted = new Set(entries.flatMap((source) => source.authorIds));
      quoted.delete(input.userId);
      return sealAskReportReceipt(
        aiStoredTextKeyRing(),
        {
          v: 1,
          ask_id: askId,
          issued_at: now.toISOString(),
          question: input.question,
          written,
          shown: {
            status: answer.status,
            reason: answer.reason,
            text: answer.text,
            citations: answer.citations,
            sources: answer.sources.map((source) => ({
              kind: source.kind,
              title: source.title,
              detail: source.detail,
              date: source.date,
              target: source.target,
              // What the chip showed, so a report holds what was seen.
              ...(source.author ? { author: source.author } : {}),
            })),
            left_out_messages: answer.left_out_messages,
            unlinked_messages: answer.unlinked_messages ?? 0,
            unverified_citations: answer.unverified_citations,
            truncated: answer.truncated,
          },
          // Who is asking is first when it was read, then what they had
          // open, then `entries` in order (`sourcesForModel`). Who is
          // asking is what the roster shows of them, so it is open to
          // whoever may open the roster (#4713).
          given: given.map(({ id, title, text }, index) => {
            const source = entries[index - (given.length - entries.length)];
            if (source) {
              return {
                title,
                text,
                ref: source.ref,
                label: source.view.title,
                kind: source.view.kind,
              };
            }
            const open = openAt.find((part) => part.source.id === id);
            if (open) return { title, text, ref: open.ref, label: open.label };
            // The asker's own words and the chapter's counts: theirs alone.
            if (id === ASK_EDITS_SOURCE_ID) {
              return { title, text, ref: EDITS_REF, label: title };
            }
            if (id === ASK_CHAPTER_SOURCE_ID) {
              // The offices are the roster's, open to the chapter. The
              // channels are the asker's own list, so an answer that names
              // one warns before it is posted.
              return {
                title,
                text,
                ref: {
                  type: 'tool',
                  name: ASK_CHAPTER_SOURCE_ID,
                  reach: namesOwnChannel ? 'asker' : 'chapter',
                },
                label: 'The channels you are in',
              };
            }
            return {
              title,
              text,
              ref: ASKER_REF,
              label: 'Your name and roles',
            };
          }),
          tools: [...run.tools],
          model: entry.model,
          prompt_version: run.promptVersion,
          quoted_user_ids: [...quoted],
          ...((input.history?.length ?? 0) > 0
            ? { followed_up: true as const }
            : {}),
        },
        { chapterId: input.chapterId, userId: input.userId },
      );
    } catch (error) {
      reportCaughtFailure(this.logger, {
        level: 'warning',
        site: 'ask-report-receipt',
        message: 'Ask: the report receipt could not be sealed',
        // A cipher or encoding error; neither carries the text.
        error,
      });
      return null;
    }
  }

  private step(step: AskStep): AskStreamEvent {
    return event({ type: 'status', step });
  }

  private done(answer: AskAnswer): AskStreamEvent {
    return event({ type: 'done', answer });
  }
}
