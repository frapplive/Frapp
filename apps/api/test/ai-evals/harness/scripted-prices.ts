/**
 * The scripted model with its replies changed, or at a price, for a test of
 * what a run records and reports. Each returns the function that undoes it.
 */
import type {
  LanguageModelRequest,
  LanguageModelResult,
} from '#domain/adapters/language-model.interface';
import { ScriptedLanguageModel } from '../../../src/infrastructure/ai/scripted-language-model';
import { findCandidate } from '../bake-off/candidates';

/** Every reply of the scripted model, changed on its way back. */
export function onEveryReply(
  change: (
    request: LanguageModelRequest,
    result: LanguageModelResult,
  ) => LanguageModelResult,
): () => void {
  const generate = ScriptedLanguageModel.prototype.generate;
  const spy = jest
    .spyOn(ScriptedLanguageModel.prototype, 'generate')
    .mockImplementation(async function (
      this: ScriptedLanguageModel,
      request: LanguageModelRequest,
    ): Promise<LanguageModelResult> {
      return change(request, await generate.call(this, request));
    });
  return () => spy.mockRestore();
}

/** What every call uses at `atAPrice`: 600 tokens read plain, 300 from the cache and 100 stored in it, 50 written. */
export const PRICED_CALL = {
  inputTokens: 1_000,
  cachedInputTokens: 300,
  cacheCreationInputTokens: 100,
  outputTokens: 50,
};

/** What that comes to: 600 at $200 a million, 300 at $20, 100 at $250, 50 at $1,000. */
export const PRICED_CALL_USD = 0.12 + 0.006 + 0.025 + 0.05;

/** The scripted model at a price, so what a run spends can be seen. */
export function atAPrice(): () => void {
  const undo = onEveryReply((_request, result) => ({
    ...result,
    usage: PRICED_CALL,
  }));
  const prices = jest.replaceProperty(findCandidate('scripted'), 'prices', [
    {
      from: '2026-01-01',
      inputUsdPerMillionTokens: 200,
      cacheReadUsdPerMillionTokens: 20,
      cacheWriteUsdPerMillionTokens: 250,
      outputUsdPerMillionTokens: 1_000,
    },
  ]);
  return () => {
    undo();
    prices.restore();
  };
}
