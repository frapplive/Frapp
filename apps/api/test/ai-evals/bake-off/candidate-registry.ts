/**
 * Puts one bake-off candidate behind the gateway's port.
 *
 * The gateway resolves the catalog's provider for a task; this registry
 * answers every provider with the candidate's adapter, and rewrites the
 * request's model id to the candidate's. Everything else the gateway sends
 * (the prompt, the sources, the schema, the output ceiling, the effort) is
 * unchanged, so the comparison is between models and nothing else.
 *
 * Each call is also measured here, below the gateway: how long it took and
 * how it ended.
 *
 * A paid candidate needs two things, so no test run spends money by
 * accident: its provider's credentials in the environment (the same names
 * the API reads, `ENV_REFERENCE.md`), and `AI_EVALS_ALLOW_PAID=1`. CI sets
 * neither.
 */
import {
  type AiProvider,
  type EmbeddingRequest,
  type EmbeddingResult,
  type ILanguageModel,
  type ILanguageModelRegistry,
  LanguageModelError,
  type LanguageModelEffort,
  type LanguageModelRequest,
  type LanguageModelResult,
  type LanguageModelStreamEvent,
  type LanguageModelUsage,
} from '#domain/adapters/language-model.interface';
import { buildLanguageModelRegistry } from '../../../src/infrastructure/ai/language-model-registry';
import {
  ScriptedLanguageModel,
  type ScriptedReplies,
} from '../../../src/infrastructure/ai/scripted-language-model';
import type { BakeOffCandidate, BilledTokens } from './candidates';

/** One provider call, measured. No text. */
export interface MeteredCall {
  task: string;
  latencyMs: number;
  outcome: 'completed' | 'refused' | 'error';
  /** What the adapter said it cost in tokens. Null when it never said. */
  usage: LanguageModelUsage | null;
}

/** A finished reply, before anything of Frapp's checks it. */
export type CandidateReply = Extract<
  LanguageModelResult,
  { outcome: 'completed' }
>;

/** Everything the calls used, for the price (`billedUsd`). */
export function tokensOf(
  calls: readonly Pick<MeteredCall, 'usage'>[],
): BilledTokens {
  const sum = (of: (usage: LanguageModelUsage) => number | undefined) =>
    calls.reduce((total, { usage }) => total + ((usage && of(usage)) ?? 0), 0);
  return {
    inputTokens: sum((usage) => usage.inputTokens),
    outputTokens: sum((usage) => usage.outputTokens),
    cachedInputTokens: sum((usage) => usage.cachedInputTokens),
    cacheWriteTokens: sum((usage) => usage.cacheCreationInputTokens),
  };
}

export interface CandidateRegistry {
  registry: ILanguageModelRegistry;
  calls: MeteredCall[];
}

export interface CandidateOptions {
  /**
   * Run every generation at this effort instead of the catalog's, so one
   * model can be compared with itself at two efforts (#4903). Left out, the
   * catalog's effort stands and the run is the product's.
   */
  effort?: LanguageModelEffort;
  /**
   * The output ceiling of every generation, instead of the catalog's. A
   * model's thinking is spent from the same tokens as its answer, so a high
   * effort can need a higher one. Left out, the catalog's stands.
   */
  maxOutputTokens?: number;
  /**
   * Called with each request as it goes to the model, before the call. For a
   * check on what a model was shown; the caller must keep no text from it.
   */
  onRequest?: (request: LanguageModelRequest) => void;
  /** Called with what the model wrote and asked for, before anything of Frapp's checks it. */
  onReply?: (reply: CandidateReply) => void;
}

export const ALLOW_PAID_ENV = 'AI_EVALS_ALLOW_PAID';

type Env = Record<string, string | undefined>;

function liveAdapter(candidate: BakeOffCandidate, env: Env): ILanguageModel {
  if (env[ALLOW_PAID_ENV] !== '1') {
    throw new Error(
      `${candidate.id} is a paid model. Set ${ALLOW_PAID_ENV}=1 to let this run spend money.`,
    );
  }
  // The API's own registry, in live mode, so a candidate is built from the
  // same environment variables the API reads.
  const adapter = buildLanguageModelRegistry({
    ...env,
    AI_PROVIDER: 'live',
  }).resolve(candidate.provider);
  if (!adapter) {
    const needs: Record<AiProvider, string> = {
      anthropic: 'ANTHROPIC_API_KEY',
      google: 'GOOGLE_VERTEX_PROJECT and GOOGLE_VERTEX_CREDENTIALS_JSON',
      // A transcription vendor: no language model here to bake off.
      assemblyai: 'a language model, which AssemblyAI is not,',
      scripted: '',
    };
    throw new Error(`${candidate.id} needs ${needs[candidate.provider]} set.`);
  }
  return adapter;
}

class MeteredModel implements ILanguageModel {
  readonly provider: AiProvider;

  constructor(
    private readonly inner: ILanguageModel,
    private readonly model: string,
    private readonly calls: MeteredCall[],
    private readonly options: CandidateOptions = {},
  ) {
    this.provider = inner.provider;
  }

  async generate(request: LanguageModelRequest): Promise<LanguageModelResult> {
    const startedAt = performance.now();
    const call: MeteredCall = {
      task: request.task,
      latencyMs: 0,
      outcome: 'error',
      usage: null,
    };
    try {
      const sent: LanguageModelRequest = {
        ...request,
        model: this.model,
        ...(this.options.effort === undefined
          ? {}
          : { effort: this.options.effort }),
        ...(this.options.maxOutputTokens === undefined
          ? {}
          : { maxOutputTokens: this.options.maxOutputTokens }),
      };
      this.options.onRequest?.(sent);
      const result = await this.inner.generate(sent);
      call.outcome = result.outcome;
      call.usage = result.usage;
      if (result.outcome === 'completed') this.options.onReply?.(result);
      return result;
    } catch (error) {
      // A reply that could not be read was still written, and still billed.
      if (error instanceof LanguageModelError) {
        call.usage = error.details.usage ?? null;
      }
      throw error;
    } finally {
      call.latencyMs = performance.now() - startedAt;
      this.calls.push(call);
    }
  }

  async *stream(
    request: LanguageModelRequest,
  ): AsyncIterable<LanguageModelStreamEvent> {
    // The bake-off grades whole answers. A stream is the same call.
    const result = await this.generate(request);
    if (result.outcome === 'completed') {
      yield { type: 'text', delta: result.text };
    }
    yield { type: 'done', result };
  }

  embed(request: EmbeddingRequest): Promise<EmbeddingResult> {
    return this.inner.embed({ ...request, model: this.model });
  }
}

export function candidateRegistry(
  candidate: BakeOffCandidate,
  scriptedReplies: ScriptedReplies,
  env: Env = process.env,
  options: CandidateOptions = {},
): CandidateRegistry {
  const adapter = candidate.paid
    ? liveAdapter(candidate, env)
    : new ScriptedLanguageModel(scriptedReplies);
  const calls: MeteredCall[] = [];
  const metered = new MeteredModel(adapter, candidate.model, calls, options);
  return { registry: { resolve: () => metered }, calls };
}
