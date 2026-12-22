import { isServerBusy, statusOf } from "@repo/api-sdk";
import { abortReason, throwIfAborted } from "./abort";

/**
 * How long a call the API refused with 429 waits before asking again, one
 * wait per try. The API's limits count a minute per route and caller, so the
 * three waits together outlast one window whenever it started.
 */
export const RATE_LIMIT_WAITS_MS: readonly number[] = [15_000, 30_000, 45_000];

const realSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Settles when `signal` aborts, rejecting with its reason. */
function whenAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) reject(abortReason(signal));
    else
      signal.addEventListener("abort", () => reject(abortReason(signal)), {
        once: true,
      });
  });
}

/**
 * Runs `call`, and when the API's own rate limit answers 429 waits
 * (`RATE_LIMIT_WAITS_MS`) and runs it again, so a burst a person made by hand
 * (a handful of photos picked twice in a minute, a folder of files) finishes
 * late rather than failing. Any other failure, the 429 after the last wait,
 * and a busy server's 429 (`isServerBusy`, which the callers' own short
 * retries cover) are thrown as they came.
 *
 * `beforeEach` runs before every try (a check that the chapter or account
 * hasn't changed meanwhile); `onGaveUp` is told the 429 it stops at; `signal`
 * stops it at once, mid-wait too, with the signal's reason (a photo removed
 * while it waits never asks again).
 */
export async function waitOutRateLimit<T>(
  call: () => Promise<T>,
  options: {
    sleep?: (ms: number) => Promise<void>;
    beforeEach?: () => void | Promise<void>;
    onGaveUp?: (error: unknown) => void;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const sleep = options.sleep ?? realSleep;
  const { signal } = options;
  for (let attempt = 0; ; attempt += 1) {
    throwIfAborted(signal);
    await options.beforeEach?.();
    try {
      return await call();
    } catch (error) {
      if (statusOf(error) !== 429 || isServerBusy(error)) throw error;
      const wait = RATE_LIMIT_WAITS_MS[attempt];
      if (wait === undefined) {
        options.onGaveUp?.(error);
        throw error;
      }
      await (signal
        ? Promise.race([sleep(wait), whenAborted(signal)])
        : sleep(wait));
    }
  }
}
