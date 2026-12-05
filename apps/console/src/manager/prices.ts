/**
 * What a manager call costs (#6877), from Anthropic's own price list, read
 * on the date below. A model with no row here cannot be called: `costOf`
 * throws for it, so a call is never made at a price nobody wrote down.
 *
 * Prices are kept in nanodollars per token (a millionth of a dollar per
 * million tokens), so every cost is a whole number and sums exactly.
 * Only base input and output are priced. The manager sends no cache
 * control, so it is billed neither cache writes nor cache reads; a step that
 * adds caching adds those prices here first.
 *
 * Re-read the page and change PRICES_READ in the same edit when a price
 * changes or a model is added; never write a price from memory.
 */

export const PRICES_READ = "2026-12-05";
export const PRICES_SOURCE = "https://platform.claude.com/docs/en/about-claude/pricing";

interface Price {
  /** Per input token, in nanodollars ($ per million tokens × 1,000). */
  input: number;
  output: number;
  /** A request whose prompt is longer than this pays `over` instead. */
  longPrompt?: { over: number; input: number; output: number };
}

/** The models the manager may use, with the first-party API's standard (global) prices. */
export const PRICES: Readonly<Record<string, Price>> = {
  // $0.10 / $0.50 per MTok for a prompt up to 100,000 tokens; $0.50 / $2.50 over it.
  "claude-haiku-5-5": { input: 100, output: 500, longPrompt: { over: 100_000, input: 500, output: 2_500 } },
  // $2 / $10 per MTok across the whole context window.
  "claude-sonnet-5-5": { input: 2_000, output: 10_000 },
};

export class UnpricedModel extends Error {}

/** What a call costs, in nanodollars. Throws for a model the table does not price. */
export function costOf(model: string, inputTokens: number, outputTokens: number): number {
  const price = Object.hasOwn(PRICES, model) ? PRICES[model] : undefined;
  if (!price) throw new UnpricedModel(`The manager has no price for ${model}. Add it to src/manager/prices.ts from Anthropic's price list first.`);
  for (const count of [inputTokens, outputTokens]) {
    if (!Number.isSafeInteger(count) || count < 0) throw new RangeError("A token count is a whole number, zero or more.");
  }
  const rate = price.longPrompt && inputTokens > price.longPrompt.over ? price.longPrompt : price;
  return inputTokens * rate.input + outputTokens * rate.output;
}

/** Nanodollars as the decimal string Postgres stores in a `numeric(14, 9)`, exactly. */
export function usdText(nanos: number): string {
  if (!Number.isSafeInteger(nanos) || nanos < 0) throw new RangeError("An amount is a whole number of nanodollars, zero or more.");
  const whole = Math.floor(nanos / 1e9);
  const fraction = String(nanos % 1e9).padStart(9, "0");
  return `${whole}.${fraction}`;
}
