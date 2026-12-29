/**
 * The models a bake-off can put under the same eval cases (#4311).
 *
 * A candidate is a provider, a model id and a price. The bake-off swaps the
 * candidate in below the gateway's port, so the gateway, the catalog's
 * output ceiling and effort, and Frapp's checks are exactly the product's;
 * only the model answering changes. Moving a feature to the winner is then
 * one edit to `src/domain/constants/ai-model-catalog.ts`.
 *
 * Prices are US dollars per million tokens, observed on the date given, and
 * are what the table's cost column uses. They are an estimate from token
 * counts, not an invoice. Claude's were read from Anthropic's model table
 * on 2026-11-11. Gemini's, and both Gemini model ids, come from search
 * results: the sessions that gathered them could not open Google's pages.
 * Check them in Model Garden before a paid run, and correct this file if they
 * differ.
 */
import type { AiProvider } from '#domain/adapters/language-model.interface';
import {
  AI_MODEL_CATALOG,
  aiCostMicroUsd,
} from '#domain/constants/ai-model-catalog';

/**
 * The incumbent's price is the catalog's, so the gateway's spend estimate
 * and the bake-off's cost column can't disagree. The minutes run on Opus
 * since #5410; Sonnet, which they ran on before, is read from a task that
 * still uses it, for the same reason.
 */
const INCUMBENT = AI_MODEL_CATALOG['minutes.draft'];
const SONNET = AI_MODEL_CATALOG['act.plan'];
const ASK = AI_MODEL_CATALOG['ask.agent'];

export interface CandidatePrice {
  /** First day this price applies, `YYYY-MM-DD`. */
  from: string;
  inputUsdPerMillionTokens: number;
  outputUsdPerMillionTokens: number;
  /**
   * Input read from the provider's cache and written to it. A candidate has
   * both or neither; without them all input is at the input price.
   */
  cacheReadUsdPerMillionTokens?: number;
  cacheWriteUsdPerMillionTokens?: number;
}

export interface BakeOffCandidate {
  /** What `--models` and `AI_EVALS_MODEL` take. */
  id: string;
  provider: AiProvider;
  /** The provider's model id, sent as is. */
  model: string;
  /** Oldest first. The price on a run's date is the last one not after it. */
  prices: CandidatePrice[];
  /** Where the prices came from, and whether anyone checked them at the source. */
  priceSource: string;
  /** False for the scripted model: no network, no cost, no key. */
  paid: boolean;
}

export const BAKE_OFF_CANDIDATES: readonly BakeOffCandidate[] = [
  {
    id: INCUMBENT.model,
    provider: INCUMBENT.provider,
    model: INCUMBENT.model,
    prices: [
      {
        from: '2026-01-01',
        inputUsdPerMillionTokens: INCUMBENT.inputUsdPerMillionTokens,
        outputUsdPerMillionTokens: INCUMBENT.outputUsdPerMillionTokens,
        cacheReadUsdPerMillionTokens: INCUMBENT.cacheReadUsdPerMillionTokens,
        cacheWriteUsdPerMillionTokens: INCUMBENT.cacheWriteUsdPerMillionTokens,
      },
    ],
    priceSource:
      "The model catalog's price (Anthropic's model table, read 2026-11-11)",
    paid: true,
  },
  {
    id: 'claude-opus-5-6',
    provider: 'anthropic',
    model: 'claude-opus-5-6',
    prices: [
      {
        from: '2026-01-01',
        inputUsdPerMillionTokens: 4,
        outputUsdPerMillionTokens: 20,
        cacheReadUsdPerMillionTokens: 0.2,
        cacheWriteUsdPerMillionTokens: 5,
      },
    ],
    priceSource:
      "Anthropic's model table, read 2026-12-27. Needs 30-day data retention",
    paid: true,
  },
  {
    id: ASK.model,
    provider: ASK.provider,
    model: ASK.model,
    prices: [
      {
        from: '2026-01-01',
        inputUsdPerMillionTokens: ASK.inputUsdPerMillionTokens,
        outputUsdPerMillionTokens: ASK.outputUsdPerMillionTokens,
        cacheReadUsdPerMillionTokens: ASK.cacheReadUsdPerMillionTokens,
        cacheWriteUsdPerMillionTokens: ASK.cacheWriteUsdPerMillionTokens,
      },
    ],
    priceSource:
      "The model catalog's price (Anthropic's model table, read 2026-12-28)",
    paid: true,
  },
  {
    id: SONNET.model,
    provider: SONNET.provider,
    model: SONNET.model,
    prices: [
      {
        from: '2026-01-01',
        inputUsdPerMillionTokens: SONNET.inputUsdPerMillionTokens,
        outputUsdPerMillionTokens: SONNET.outputUsdPerMillionTokens,
        cacheReadUsdPerMillionTokens: SONNET.cacheReadUsdPerMillionTokens,
        cacheWriteUsdPerMillionTokens: SONNET.cacheWriteUsdPerMillionTokens,
      },
    ],
    priceSource:
      "The model catalog's price (Anthropic's model table, read 2026-11-11)",
    paid: true,
  },
  {
    id: 'claude-haiku-5-5',
    provider: 'anthropic',
    model: 'claude-haiku-5-5',
    prices: [
      {
        from: '2026-01-01',
        inputUsdPerMillionTokens: 0.1,
        outputUsdPerMillionTokens: 0.5,
        cacheReadUsdPerMillionTokens: 0.01,
        cacheWriteUsdPerMillionTokens: 0.125,
      },
    ],
    priceSource:
      "Anthropic's model table, read 2026-11-11; 5x above 100k prompt tokens, which no case reaches",
    paid: true,
  },
  {
    id: 'gemini-3.8-flash',
    provider: 'google',
    model: 'gemini-3.8-flash',
    prices: [
      {
        from: '2026-01-01',
        inputUsdPerMillionTokens: 0.75,
        outputUsdPerMillionTokens: 3.75,
      },
      {
        from: '2027-01-01',
        inputUsdPerMillionTokens: 1.5,
        outputUsdPerMillionTokens: 7.5,
      },
    ],
    priceSource:
      'Search results, 2026-11-11; not read at Google. Model id unverified',
    paid: true,
  },
  {
    id: 'gemini-3.5-flash-lite',
    provider: 'google',
    model: 'gemini-3.5-flash-lite',
    prices: [
      {
        from: '2026-01-01',
        inputUsdPerMillionTokens: 0.3,
        outputUsdPerMillionTokens: 2.5,
      },
    ],
    priceSource:
      'Search results, 2026-11-11; not read at Google. Model id unverified',
    paid: true,
  },
  {
    id: 'scripted',
    provider: 'scripted',
    model: 'scripted',
    prices: [
      {
        from: '2026-01-01',
        inputUsdPerMillionTokens: 0,
        outputUsdPerMillionTokens: 0,
      },
    ],
    priceSource:
      'No model: canned replies, for CI and for checking the harness',
    paid: false,
  },
];

export function findCandidate(id: string): BakeOffCandidate {
  const candidate = BAKE_OFF_CANDIDATES.find((c) => c.id === id);
  if (!candidate) {
    throw new Error(
      `Unknown bake-off model "${id}". Known: ${BAKE_OFF_CANDIDATES.map((c) => c.id).join(', ')}.`,
    );
  }
  return candidate;
}

export function priceOn(
  candidate: BakeOffCandidate,
  day: string,
): CandidatePrice {
  const applicable = candidate.prices.filter((price) => price.from <= day);
  const price = applicable.at(-1);
  if (!price) throw new Error(`${candidate.id} has no price on ${day}`);
  return price;
}

/** What a call used. All four are needed: a price without the cache is not the bill. */
export interface BilledTokens {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens: number;
}

/**
 * What the provider bills, priced by the ledger's own arithmetic at the
 * candidate's prices. Both cache counts are already in `inputTokens`.
 */
export function billedUsd(price: CandidatePrice, tokens: BilledTokens): number {
  return (
    aiCostMicroUsd(
      {
        ...ASK,
        inputUsdPerMillionTokens: price.inputUsdPerMillionTokens,
        outputUsdPerMillionTokens: price.outputUsdPerMillionTokens,
        cacheReadUsdPerMillionTokens: price.cacheReadUsdPerMillionTokens,
        cacheWriteUsdPerMillionTokens: price.cacheWriteUsdPerMillionTokens,
      },
      { ...tokens, cacheCreationInputTokens: tokens.cacheWriteTokens },
    ) / 1_000_000
  );
}
