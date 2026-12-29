import type { z } from 'zod';
import type { AskSourceKind, AskSourceTarget } from '@repo/validation';
import type { AiUnavailable } from '../../ai/ai-gateway.service';
import type { ActOutcome } from '../../act/act-tool';
import type { AgentToolSpec } from '../ask-tool';

/**
 * The contract between Ask's agent loop and the tools it can call (epic
 * #4898, `spec/behavior/ai.md` § Frapp Intelligence). Paul approved the loop and the
 * rule changes it needs on 2026-11-13; this file is the shape every tool is
 * written against. `AgentLoopService` runs them.
 *
 * - **A tool takes arguments the model wrote.** `input` is their schema. The
 *   loop parses the model's arguments with it before `run` is called, and a
 *   tool never sees arguments that failed it. An argument can narrow a read
 *   (a channel, a name, a date range). It can never widen one: the chapter
 *   and the asker come from {@link AgentToolContext}, never from `args`, and
 *   an id in `args` is checked against what the asker can open like an id in
 *   a URL (`frapp-internal/security/ai-injection-controls.mdx` C2, C4).
 * - **A result is a list of sources.** The loop hands each one to the model
 *   as a citable block, and a claim in the answer is checked word for word
 *   against the source it cites (C6). So a source's `text` is plain, one
 *   fact per line where it is live data, and a tool that found nothing
 *   returns no sources and says so in `note`. A result's sources go to the
 *   model most useful first: the loop keeps whole sources until the size
 *   cap, and cuts only a first source that is over it on its own.
 * - **Left-out chat is counted once a turn.** Two reads, by one tool or two,
 *   can reach the same message, so a tool says which messages it left out
 *   ({@link LeftOutMessage}) and the loop counts each once. Only the count
 *   goes further: no id of one is in a source, a note, an event or a trace.
 * - **A result names the people and channels in it.** `entities` lets the
 *   answer show `@Jordan Lee` and `#general` as links without the model
 *   writing an id.
 *
 * And: a tool names the permission and module of the route
 * it mirrors and is offered only to a member who passes both
 * (`toolsMemberMayUse`); it reads through the same application service the
 * route calls; it says which chapter it read; no contact detail (email,
 * phone, address) is ever in what the model reads; and chat is read only
 * from members who said yes, never from a direct message. An email and a
 * phone number reach the asker only on a contact card ({@link AgentContact}),
 * which the server adds under the answer and the model never sees.
 */
export interface AgentToolContext {
  /** From `ChapterGuard`, never from a model or the request body. */
  chapterId: string;
  /** The asker, from the auth guard. */
  userId: string;
  now: Date;
  /** The asker's IANA time zone, for writing times the way they read them. */
  timeZone: string;
  /** The asker's effective permissions, resolved once for the turn. */
  permissions: ReadonlySet<string>;
  /** The chapter's module switches, as `ChapterGuard` read them. */
  enabledModules: Record<string, boolean> | null;
  signal?: AbortSignal;
  /** The turn's id (`ai_ask_traces.id`), for a card a propose tool makes. */
  askId?: string;
  /**
   * The member's question, for a propose tool to keep sealed on its card
   * for the change log (Paul, 2026-11-22). No read tool uses it.
   */
  question?: string;
  /**
   * Whether this turn has read channel messages so far, for a propose tool
   * to mark its card: a card drawn from chat keeps no words in the change
   * log (Paul, 2026-11-22).
   */
  readChat?: () => boolean;
  /**
   * The client draws the event shapes of #6099 (all day, time TBD,
   * tentative, on the calendar only; `card_shapes` on the request). A build
   * from before them reads only an event's times, so without it a propose
   * tool makes timed cards alone.
   */
  cardShapes?: boolean;
}

/**
 * Who else could open a source, which is what lets an answer built on it go
 * to a channel without a warning (#4713, `spec/behavior/ai.md` § Posting an
 * answer to the channel). The tool says it, because only the tool knows
 * which route it mirrors:
 *
 * - `document`, `meeting`: the record by id; the post asks that record's
 *   own rule about everyone in the channel.
 * - `chapter`: the same for every member who holds `members:view` (the
 *   roster, the standings). Never for a read an officer permission gates.
 * - `asker`: the asker's own records. Nobody else can open them.
 * - `events`: the calendar as the asker sees it; `limited` names the listed
 *   events that leave some member out.
 *
 * Left off a source, nobody else is taken to be able to open it. A channel
 * message never needs one: an answer that read chat is not posted at all.
 */
export type AgentSourceAudience =
  | { type: 'document'; id: string }
  | { type: 'meeting'; id: string }
  | { type: 'chapter' }
  | { type: 'asker' }
  | { type: 'events'; limited: string[] };

/**
 * One of the asker's open tasks in a list a tool read, so an answer that
 * cites its line can be tied back to the task (`citedTask`, #8555). The model
 * never sees the id.
 */
export interface AgentSourceTask {
  id: string;
  title: string;
  /** The title as the source's `text` writes it, quotation marks included. */
  named: string;
  /** The task's whole line in `text`. */
  line: string;
}

/** One thing a tool read, as the model reads it and as a citation shows it. */
export interface AgentSource {
  /**
   * Stable for the same thing across calls in one turn, so two tools that
   * read the same message or document yield one source:
   * `message:<id>`, `document:<id>:<chunk>`, `meeting:<id>`, `task:<id>`,
   * `event:<id>`, or `tool:<name>` for a list with no single record.
   */
  id: string;
  kind: AskSourceKind;
  /** What the member sees on the source chip: "#general", "Roster". */
  title: string;
  /** The section, page or author, when it has one. */
  detail: string | null;
  /**
   * What the record is, for the model only, beside its title: a document's
   * type, folder and uploader, who posted minutes (#5180). The member's chip
   * does not show it; the page it opens does. Left out when there is none.
   */
  about?: string | null;
  /** ISO time of the thing itself, or null for live data read just now. */
  date: string | null;
  /** Where a tap on the chip opens. */
  target: AskSourceTarget | null;
  /** What the model reads. Member-written text is on one line each. */
  text: string;
  /** `text` is only the start of the record, which a tool can give whole. */
  cut?: true;
  /** True for channel messages, which the answer labels as chat. */
  chat: boolean;
  /** Chat: whose words are in it. Empty for every other source. */
  authorIds: readonly string[];
  /** {@link AgentSourceAudience}. Left out: only the asker. */
  audience?: AgentSourceAudience;
  /** A list of the asker's open tasks: which ones its lines are. */
  tasks?: readonly AgentSourceTask[];
  /**
   * A permission beyond the tool's own that `text` needed: an officer's part
   * of a read every member has. Ask History asks for it again on each open
   * (`AskHistoryRead`). Only on a list's source (`tool:<name>`).
   */
  permission?: string;
}

/** A member or channel a result mentions, by the name the result uses. */
export interface AgentEntity {
  type: 'member' | 'channel';
  id: string;
  /** Exactly as it appears in a source's `text`. */
  name: string;
}

/**
 * A contact card under the answer (Paul, 2026-12-03): a member's email and
 * phone, as their profile shows them to anyone who holds `members:view`.
 * The loop never hands it to the model: it goes from the tool to the answer
 * the asker reads, so the privacy policy's promise that no contact detail
 * is sent to an AI provider holds.
 */
export interface AgentContact {
  userId: string;
  name: string;
  email: string | null;
  phone: string | null;
}

/**
 * A channel message left out because its author has not said yes, or was
 * imported from Discord and never linked. For the loop to count and nothing
 * else: whose it is, is not here.
 */
export interface LeftOutMessage {
  id: string;
  /** Imported from Discord by an author nobody has linked to a member (#8000). */
  unlinked: boolean;
}

export interface AgentToolResult {
  /** The chapter the rows were read from. The loop drops any other. */
  chapterId: string;
  sources: AgentSource[];
  entities: AgentEntity[];
  /**
   * Contact cards for the asker ({@link AgentContact}). Never in `sources`
   * or `note`, so never in what the model reads. Left out by every tool but
   * the one that looks a member's contact up.
   */
  contacts?: AgentContact[];
  /**
   * A line for the model that is not a source and cannot be cited: "No open
   * tasks.", "Showing the newest 50 of 212 messages.". Written by the tool,
   * never copied from member text.
   */
  note: string | null;
  /** Empty for a tool that reads no channel message. */
  leftOut: readonly LeftOutMessage[];
}

/** A read the model can call with arguments. It changes nothing. */
export interface AgentReadTool<Args = unknown> extends AgentToolSpec {
  readonly effect: 'read';
  /**
   * The arguments' schema. Keep it flat and small: strings, numbers, enums
   * and ISO dates, every field described, nothing required that has a
   * sensible default. The loop turns it into the JSON schema the model sees.
   */
  readonly input: z.ZodType<Args>;
  /** The read's words on the wire while it runs ("Searching messages"), which Ask shows until its answer begins. */
  readonly reading: string;
  run(args: Args, context: AgentToolContext): Promise<AgentToolResult>;
}

/**
 * What a turn can show for a propose call: a card to confirm, a choice of
 * event, or what was left unsaid. The same three a typed request ends in.
 */
export type AgentCard = Extract<
  ActOutcome,
  { status: 'proposed' | 'needs_event' | 'unclear' }
>;

export interface AgentProposeResult {
  /** The chapter the card was made in. The loop drops any other. */
  chapterId: string;
  /** What the turn shows for it, or null when nothing can be shown. */
  card: AgentCard | null;
  /**
   * What the model is told came of it. Written by the tool from the
   * outcome's kind alone: never a name, a title or any other member text,
   * and never the card's contents, which the member reads on the card.
   */
  note: string;
}

/**
 * A change the model can put in front of the asker as a card (#4899;
 * `frapp-internal/security/ai-injection-controls.mdx` C5 as changed 2026-11-13: the model
 * that reads may also propose). **It changes nothing.** `propose` saves a
 * proposal only the asker can open; the change is made when they press
 * Confirm, through the ordinary service, after the action's permission is
 * checked again. So what a turn read, including text someone planted, can at
 * most put a card in front of the asker, who reads exactly what it would do
 * before anything happens.
 *
 * Offered only to a member who holds `ai:act`, from a client that draws
 * cards, and like a read only when the mirrored route's permission is held
 * and its module is on. The arguments follow a read's rules: names and days
 * the model wrote, never an id, a chapter or a user.
 */
export interface AgentProposeTool<Args = unknown> extends AgentToolSpec {
  readonly effect: 'propose';
  readonly input: z.ZodType<Args>;
  /** The words on the wire while the card is worked out; clients since #6287 show "Thinking" instead. */
  readonly reading: string;
  propose(args: Args, context: AgentToolContext): Promise<AgentProposeResult>;
}

/** Anything the loop can be handed. */
export type AgentTool = AgentReadTool | AgentProposeTool;

/**
 * Thrown by a tool whose read went through the AI gateway and was not made:
 * the chapter or the member is past a cap, AI is off, or no provider is set
 * up. The loop ends the turn with that reason, as a refused model call
 * would, so the member is told why and not that nothing was found. For
 * nothing else: a read that failed some other way throws an ordinary error
 * and the turn goes on without it.
 */
export class AgentToolUnavailableError extends Error {
  constructor(readonly unavailable: AiUnavailable) {
    super('An agent tool could not read: AI is not available');
    this.name = 'AgentToolUnavailableError';
  }
}

/** The most text one result may hand the model; the loop cuts past it. */
export const AGENT_RESULT_MAX_CHARS = 12_000;

/**
 * The most sources one result may carry. A message is one source, so this
 * is also the most messages one read of a channel hands over; the character
 * cap is what bounds a result's cost.
 */
export const AGENT_RESULT_MAX_SOURCES = 60;

/** Injection token for the read tools the agent loop may offer. */
export const AGENT_READ_TOOLS = 'AGENT_READ_TOOLS';

/** Injection token for the cards the agent loop may propose. */
export const AGENT_PROPOSE_TOOLS = 'AGENT_PROPOSE_TOOLS';
