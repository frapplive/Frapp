import type { AiFeatureFamily } from '../adapters/ai-call-context';
import type {
  AiProvider,
  LanguageModelEffort,
} from '../adapters/language-model.interface';

/**
 * The model catalog: one model per task.
 *
 * A feature asks the AI gateway for a task by name. This file says which
 * provider and model run it, how much it may write, and what a token costs.
 * **Changing a feature's model is an edit to this file**, and the eval suite
 * is what says whether the edit is safe (the bake-off, #4311).
 *
 * A new task is a new entry here. `kind` is what the task returns, and the
 * gateway refuses a call that asks a task for another kind.
 *
 * Prices are US dollars per million tokens, which is also millionths of a
 * dollar per token, the unit the ledger keeps. The Claude prices were read
 * from Anthropic's published model table on 2026-11-11. Cache prices were
 * read from Anthropic's prompt caching page on 2026-12-20, using the 5-minute
 * write rate. The embedding entry's model id and price are planning figures
 * from search results and were not checked against Google's table. The Google
 * adapter exists (#4311); both are confirmed at Google before its first
 * paid call, and corrected here if they differ. All of them are for the caps and
 * the ledger's estimate, not an invoice: the provider's bill is the bill.
 *
 * In scripted mode a call is recorded with provider `scripted` and still
 * costed at these prices, so a local run exercises the caps.
 */
interface CatalogEntryBase {
  family: AiFeatureFamily;
  provider: AiProvider;
  model: string;
}

export interface GenerationCatalogEntry extends CatalogEntryBase {
  kind: 'structured' | 'agent';
  maxOutputTokens: number;
  effort: LanguageModelEffort;
  /**
   * What changes when the member asks the task to think harder. Only a task
   * that offers that has one; without it the task always runs as above. The
   * ceiling rises with the effort because a model's thinking is spent from
   * the same output tokens as its answer, and what a call may cost is
   * reserved from this ceiling.
   */
  more?: { effort: LanguageModelEffort; maxOutputTokens: number };
  inputUsdPerMillionTokens: number;
  outputUsdPerMillionTokens: number;
  cacheWriteUsdPerMillionTokens?: number;
  cacheReadUsdPerMillionTokens?: number;
  /**
   * The task's system text (and, for an agent task, its tools and earlier
   * rounds) is marked for the provider's 5-minute cache, which pays only when
   * the same prefix is sent again within five minutes, one call after another.
   */
  promptCaching?: true;
}

export interface EmbeddingCatalogEntry extends CatalogEntryBase {
  kind: 'embedding';
  dimensions: number;
  inputUsdPerMillionTokens: number;
}

/**
 * A recording in, its transcript out (#712). Priced by the hour of audio,
 * not by the token, and served by a transcriber
 * (`domain/adapters/transcription.interface.ts`) through
 * `AiTranscriptionService`, never by `AiGatewayService`.
 */
export interface TranscriptionCatalogEntry extends CatalogEntryBase {
  kind: 'transcription';
  usdPerAudioHour: number;
}

/** A task priced by the token: what `AiGatewayService` serves. */
export type AiTokenCatalogEntry =
  GenerationCatalogEntry | EmbeddingCatalogEntry;

export type AiCatalogEntry = AiTokenCatalogEntry | TranscriptionCatalogEntry;

/**
 * The strongest model, for work where a weaker answer costs the chapter
 * more than the tokens do: the minutes (Paul, 2026-11-17: "I would rather
 * do a good job first and figure out how to optimize tokens later").
 */
const CLAUDE_OPUS = {
  provider: 'anthropic',
  model: 'claude-opus-5-5',
  inputUsdPerMillionTokens: 4,
  outputUsdPerMillionTokens: 20,
  cacheWriteUsdPerMillionTokens: 5,
  cacheReadUsdPerMillionTokens: 0.2,
} as const;

const CLAUDE_SONNET = {
  provider: 'anthropic',
  model: 'claude-sonnet-5-5',
  inputUsdPerMillionTokens: 2,
  outputUsdPerMillionTokens: 10,
  cacheWriteUsdPerMillionTokens: 2.5,
  cacheReadUsdPerMillionTokens: 0.1,
} as const;

/**
 * Frapp Intelligence's own model, apart from `CLAUDE_SONNET` so a move here
 * moves nothing else. Picked on the real-question eval (#9380): at the same
 * price as the model before it, right on more of the questions kept apart. The
 * stronger and the harder-thinking arms gained nothing for their cost, and
 * less thinking saved under a second.
 */
const CLAUDE_SONNET_ASK = {
  ...CLAUDE_SONNET,
  model: 'claude-sonnet-5-6',
} as const;

/**
 * The smallest, fastest model, for short proposals read in a glance (Paul,
 * 2026-11-18, #5522: "a small, fast model"). Prices are Anthropic's
 * published rates for Claude Haiku 5.5 as the Claude API reference listed
 * them on 2026-11-18 (prompts up to 100K tokens; $0.50 / $2.50 beyond),
 * confirmed at Anthropic before the first paid call, like the others.
 */
const CLAUDE_HAIKU = {
  provider: 'anthropic',
  model: 'claude-haiku-5-5',
  inputUsdPerMillionTokens: 0.1,
  outputUsdPerMillionTokens: 0.5,
  cacheWriteUsdPerMillionTokens: 0.125,
  cacheReadUsdPerMillionTokens: 0.01,
} as const;

export const AI_MODEL_CATALOG = {
  /** An officer's notes in, minutes in the chapter's template out (#4312). */
  'minutes.draft': {
    ...CLAUDE_OPUS,
    family: 'meetings',
    kind: 'structured',
    maxOutputTokens: 32_000,
    effort: 'high',
  },
  /**
   * The meeting written up as notes, topic by topic, from every source read
   * whole (#5410, `minutes-notes.ts`). Its own pass, beside the draft's
   * extraction, so the notes are written by something whose only job is
   * the notes.
   */
  'minutes.notes': {
    ...CLAUDE_OPUS,
    family: 'meetings',
    kind: 'structured',
    maxOutputTokens: 32_000,
    effort: 'high',
  },
  /**
   * Which of the follow-ups a draft found are tasks, and which of them are
   * one job, from every source read whole (`minutes-tasks.ts`). On the same
   * model as the draft: what this leaves out no officer sees.
   */
  'minutes.tasks': {
    ...CLAUDE_OPUS,
    family: 'meetings',
    kind: 'structured',
    maxOutputTokens: 32_000,
    effort: 'high',
  },
  /**
   * Which lines of a finished draft say who owes the chapter money (#9375,
   * `minutes-private.ts`). The finished text in, line numbers and names out,
   * so it writes little; it takes reading, not reasoning.
   */
  'minutes.private': {
    ...CLAUDE_OPUS,
    family: 'meetings',
    kind: 'structured',
    maxOutputTokens: 16_000,
    effort: 'medium',
  },
  /**
   * Which lines of a recording's transcript say who owes the chapter money
   * (#9375, `transcript-private.ts`), before members read it. The same
   * question as `minutes.private`, of everything that was said.
   */
  'transcript.private': {
    ...CLAUDE_OPUS,
    family: 'meetings',
    kind: 'structured',
    maxOutputTokens: 16_000,
    effort: 'medium',
  },
  /**
   * Suggested agenda items (#5534): an upcoming meeting, who it invites and
   * what their roles do, recent minutes of meetings with the same audience,
   * and what the chapter added and dismissed before, in; a few short items
   * out, which the caller checks. In the `meetings` family: it reads posted
   * minutes, so it stands behind the meeting-notes switch and the officer's
   * own yes.
   */
  'agenda.suggest': {
    ...CLAUDE_HAIKU,
    family: 'meetings',
    kind: 'structured',
    maxOutputTokens: 1_000,
    effort: 'low',
  },
  /**
   * One round of Ask's tool loop (#4899): the model is offered the read
   * tools this member may use and either calls some or writes the answer.
   * A question is several of these, each admitted against the caps on its
   * own. Medium effort, where the plan page starts; the bake-off (#4903)
   * decides the model and the effort with numbers.
   */
  'ask.agent': {
    ...CLAUDE_SONNET_ASK,
    family: 'ask',
    kind: 'agent',
    maxOutputTokens: 4_000,
    effort: 'medium',
    promptCaching: true,
    // "Think harder" (`AskEffort` `more`), with the loop's wider bounds.
    more: { effort: 'high', maxOutputTokens: 8_000 },
  },
  /**
   * Dictation in Ask's field (#5276): the words the phone's own recogniser
   * heard in, the same words tidied out (fillers and false starts gone,
   * punctuation in), never answered. Paul picked on-device speech and then
   * this cleanup on 2026-11-17. In the `ask` family, so it stands behind the
   * Ask switch and the member's yes. Small and latency-bound: the ceiling
   * fits 1,000 characters back; a cheaper model is the bake-off's call.
   */
  'ask.dictation': {
    ...CLAUDE_SONNET,
    family: 'ask',
    kind: 'structured',
    maxOutputTokens: 600,
    effort: 'low',
  },
  /**
   * An officer's request, read into one action and its details (#718). It is
   * shown the request and the actions that officer may take, and nothing
   * else. Small; a cheaper model is the bake-off's call.
   */
  'act.plan': {
    ...CLAUDE_SONNET,
    family: 'ask',
    kind: 'structured',
    maxOutputTokens: 600,
    effort: 'low',
  },
  /**
   * A name the roster lookup could not place, matched to a member of the
   * chapter or to nobody (#718). Runs only when a typed name is left over.
   */
  'act.match': {
    ...CLAUDE_SONNET,
    family: 'ask',
    kind: 'structured',
    maxOutputTokens: 400,
    effort: 'low',
  },
  /**
   * Chat hints (#6296): the member's own message, just sent, read for an
   * event it names or a to-do it asks of someone (#6301), into the acting agent's plan. Runs only on a message the
   * shared gate passed (`chatHintGate`), for its author, so it is small and
   * cheap on purpose.
   */
  'chat.hint': {
    ...CLAUDE_HAIKU,
    family: 'ask',
    kind: 'structured',
    maxOutputTokens: 500,
    effort: 'low',
  },
  /**
   * Catch me up (#3946): a channel's new messages or one thread in, a few
   * points out, each naming the message it rests on with a quote the caller
   * checks. In the `ask` family: a summary is the member's own use of AI, so
   * it stands behind the Ask switch and the member's yes.
   */
  'chat.catch-up': {
    ...CLAUDE_SONNET,
    family: 'ask',
    kind: 'structured',
    maxOutputTokens: 2_000,
    effort: 'low',
  },
  /**
   * Asking for more time on a task (#6096): the task's title and the
   * member's reason in, whether the reason is a valid one for a day's
   * extension and a short note out. Nothing else about the member is sent.
   * In the `nudges` family, whose switch covers AI over a member's own
   * tasks and starts on (Paul, 2026-11-17); a chapter with it off, or a member who said No,
   * has every request go to an officer.
   */
  'tasks.extension-reason': {
    ...CLAUDE_HAIKU,
    family: 'nudges',
    kind: 'structured',
    maxOutputTokens: 200,
    effort: 'low',
  },
  /**
   * Backwork draft fill (#5233): one bulk-uploaded file's redacted text in,
   * its course, professor, term, type and tags out, matched to the chapter's
   * own names where it can. Only the stored, flattened file's text is read,
   * so a word under a redaction box never reaches the model. The uploader
   * checks every value before anything is filed.
   */
  'backwork.fill': {
    ...CLAUDE_SONNET,
    family: 'backwork',
    kind: 'structured',
    maxOutputTokens: 800,
    effort: 'low',
    promptCaching: true,
  },
  /**
   * The upload's sort (#9546): up to ten files of one folder in, by their
   * names and opening words, each one's class, professor, term, type and copy
   * out, with the guesses named. Words under a box are taken out on the
   * uploader's device before anything is sent, and the uploader checks every
   * detail before a file is filed.
   */
  'backwork.sort': {
    ...CLAUDE_SONNET,
    family: 'backwork',
    kind: 'structured',
    maxOutputTokens: 6_000,
    effort: 'low',
    promptCaching: true,
  },
  /**
   * Where the names are on one scanned page (#9546), so the upload can cover
   * them. It is shown the page uncovered, which Paul allowed on 2027-01-02
   * and the privacy page says; the picture is never stored.
   */
  'backwork.find-names': {
    ...CLAUDE_SONNET,
    family: 'backwork',
    kind: 'structured',
    maxOutputTokens: 2_500,
    effort: 'low',
  },
  /**
   * Corpus embeddings (#720). Gemini Embedding at 1,536 dimensions, the
   * width of the corpus column. Model id and price unverified (see above).
   * Served by the Google adapter once `GOOGLE_VERTEX_PROJECT` and its key are set; until then, outside
   * scripted mode, the gateway answers "not available".
   */
  'corpus.embed': {
    family: 'corpus',
    kind: 'embedding',
    provider: 'google',
    model: 'gemini-embedding-001',
    dimensions: 1536,
    inputUsdPerMillionTokens: 0.15,
  },
  /**
   * A member's question, embedded to search the corpus (#720). The same
   * model and width as `corpus.embed`, or the two could not be compared. It
   * is its own task because it is a different act: indexing sends the
   * chapter's records and stands behind the chapter's switch, and this sends
   * a member's own words, so it sits in the `ask` family and the gateway
   * asks for that member's yes.
   */
  'ask.embed-query': {
    family: 'ask',
    kind: 'embedding',
    provider: 'google',
    model: 'gemini-embedding-001',
    dimensions: 1536,
    inputUsdPerMillionTokens: 0.15,
  },
  /**
   * A meeting's recording, written out with speaker labels (#712).
   *
   * **The vendor is not chosen.** It waits on a bake-off on one real recorded
   * meeting between AssemblyAI and Google's transcription model, and #712
   * stays open for it. Both adapters exist. This entry names AssemblyAI
   * because it is the only one of the two that takes a whole chapter meeting
   * in one request: Google's model stops at 30 minutes with speaker labels,
   * and Frapp does not cut audio into pieces. Moving it to Google is this
   * entry's `provider`, `model` and price (`gemini-3.5-transcribe`, about
   * $0.35 an hour), and taking AssemblyAI off the AI sheet
   * (`ai-consent-sheet.ts`).
   *
   * The model id and the price ($0.21 an hour, and $0.02 for speaker labels)
   * are the research's figures of 2026-11-11, read from search results, and
   * are confirmed at the vendor before the first paid call.
   */
  'meetings.transcribe': {
    family: 'meetings',
    kind: 'transcription',
    provider: 'assemblyai',
    model: 'universal-3-5-pro',
    usdPerAudioHour: 0.23,
  },
} as const satisfies Record<string, AiCatalogEntry>;

export type AiTaskName = keyof typeof AI_MODEL_CATALOG;

type TasksOfKind<K extends AiCatalogEntry['kind']> = {
  [T in AiTaskName]: (typeof AI_MODEL_CATALOG)[T]['kind'] extends K ? T : never;
}[AiTaskName];

export type AiStructuredTaskName = TasksOfKind<'structured'>;
export type AiAgentTaskName = TasksOfKind<'agent'>;
export type AiEmbeddingTaskName = TasksOfKind<'embedding'>;
export type AiTranscriptionTaskName = TasksOfKind<'transcription'>;

export function aiCatalogEntry(task: AiTaskName): AiCatalogEntry {
  return AI_MODEL_CATALOG[task];
}

/**
 * What a call costs at the catalog's prices, in millionths of a US dollar,
 * rounded up so a cap is never under-counted. When the entry defines cache
 * write and read rates, cached reads and cache writes (which are included in
 * `inputTokens`) are priced at those rates and the remaining uncached input
 * (clamped at zero) at the base input rate.
 */
export function aiCostMicroUsd(
  entry: AiTokenCatalogEntry,
  tokens: {
    inputTokens: number;
    outputTokens: number;
    cachedInputTokens?: number;
    cacheCreationInputTokens?: number;
  },
): number {
  const input =
    entry.kind !== 'embedding' &&
    entry.cacheWriteUsdPerMillionTokens !== undefined &&
    entry.cacheReadUsdPerMillionTokens !== undefined
      ? (() => {
          const cachedRead = tokens.cachedInputTokens ?? 0;
          const cacheWrite = tokens.cacheCreationInputTokens ?? 0;
          const uncached = Math.max(
            0,
            tokens.inputTokens - cachedRead - cacheWrite,
          );
          return (
            uncached * entry.inputUsdPerMillionTokens +
            cacheWrite * entry.cacheWriteUsdPerMillionTokens +
            cachedRead * entry.cacheReadUsdPerMillionTokens
          );
        })()
      : tokens.inputTokens * entry.inputUsdPerMillionTokens;
  const output =
    entry.kind === 'embedding'
      ? 0
      : tokens.outputTokens * entry.outputUsdPerMillionTokens;
  return Math.ceil(input + output);
}

/**
 * What transcribing `seconds` of audio costs at the catalog's price, in
 * millionths of a US dollar, rounded up.
 */
export function aiTranscriptionCostMicroUsd(
  entry: TranscriptionCatalogEntry,
  seconds: number,
): number {
  return Math.ceil(
    (Math.max(0, seconds) * entry.usdPerAudioHour * 1_000_000) / 3600,
  );
}
