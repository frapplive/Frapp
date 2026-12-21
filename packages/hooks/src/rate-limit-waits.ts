import { statusOf } from "@repo/api-sdk";

/**
 * How long a call the API refused with 429 waits before asking again, one
 * wait per try. The API's limits count a minute per route and caller, so the
 * three waits together outlast one window whenever it started.
 */
export const RATE_LIMIT_WAITS_MS: readonly number[] = [15_000, 30_000, 45_000];

const realSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Runs `call`, and when the API answers 429 waits (`RATE_LIMIT_WAITS_MS`)
 * and runs it again, so a burst a person made by hand (a handful of photos
 * picked twice in a minute, a folder of files) finishes late rather than
 * failing. Any other failure, and the 429 after the last wait, is thrown as
 * it came. `beforeEach` runs before every try (a check that the chapter or
 * account hasn't changed meanwhile); `onGaveUp` is told the 429 it stops at.
 */
export async function waitOutRateLimit<T>(
  call: () => Promise<T>,
  options: {
    sleep?: (ms: number) => Promise<void>;
    beforeEach?: () => void | Promise<void>;
    onGaveUp?: (error: unknown) => void;
  } = {},
): Promise<T> {
  const sleep = options.sleep ?? realSleep;
  for (let attempt = 0; ; attempt += 1) {
    await options.beforeEach?.();
    try {
      return await call();
    } catch (error) {
      if (statusOf(error) !== 429) throw error;
      const wait = RATE_LIMIT_WAITS_MS[attempt];
      if (wait === undefined) {
        options.onGaveUp?.(error);
        throw error;
      }
      await sleep(wait);
    }
  }
}
