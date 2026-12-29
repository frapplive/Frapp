import type { AiCallContext } from '#domain/adapters/ai-call-context';
import type { LanguageModelMessage } from '#domain/adapters/language-model.interface';
import {
  MinutesPrivateOutputSchema,
  type MinutesPrivateOutput,
} from '#domain/utils/minutes-private';
import type { AiGatewayService, AiObjectResult } from './ai/ai-gateway.service';

/** How often one read may be asked for, and how long each may take. */
const TRIES = 2;
const TIMEOUT_MS = 90 * 1000;
/** The longest `readPrivateNames` can take, for a run's own time limit. */
export const PRIVATE_NAMES_READ_MAX_MS = TRIES * TIMEOUT_MS;

/**
 * Asks which lines say who owes the chapter money, of finished minutes
 * (`minutes-private.ts`) or of a transcript (`transcript-private.ts`). An
 * answer that doesn't fit, or that names someone its line doesn't write
 * (`missed`), is asked for once more; the second answer stands as it is.
 */
export async function readPrivateNames(
  gateway: Pick<AiGatewayService, 'generateObject'>,
  task: 'minutes.private' | 'transcript.private',
  prompt: {
    promptVersion: string;
    system: string;
    messages: LanguageModelMessage[];
  },
  missed: (answer: MinutesPrivateOutput) => number,
  signal: AbortSignal | undefined,
  context: AiCallContext,
): Promise<AiObjectResult<MinutesPrivateOutput>> {
  for (let left = TRIES - 1; ; left -= 1) {
    const limit = AbortSignal.timeout(TIMEOUT_MS);
    try {
      const read = await gateway.generateObject(
        task,
        {
          ...prompt,
          schema: MinutesPrivateOutputSchema,
          signal: signal ? AbortSignal.any([signal, limit]) : limit,
        },
        context,
      );
      signal?.throwIfAborted();
      if (left === 0) return read;
      if (read.status === 'ok' && missed(read.value) === 0) return read;
      if (read.status === 'refused' || read.status === 'unavailable') {
        return read;
      }
    } catch (error) {
      if (signal?.aborted || left === 0) throw error;
    }
  }
}
