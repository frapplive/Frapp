/**
 * Reading an `AbortSignal` the way every app here can.
 *
 * React Native's `AbortSignal` (the `abort-controller` package) has `aborted`
 * and the `abort` event and nothing else: no `throwIfAborted()`, and no
 * `reason`, whatever `abort()` was called with. Calling the first failed every
 * photo a member picked in chat on a phone, while the tests passed on Node's
 * full signal (#8708). Lint refuses both
 * (`packages/eslint-config/phone-runtime.js`), so ask here instead.
 *
 * In the SDK, beside `random-id.ts` and for its reason: the client here,
 * `@repo/chat-core` and `@repo/hooks` can all import it, and nothing lower
 * takes a signal.
 */

/** What a stopped call rejects with when its signal kept no reason. */
function abortError(): Error {
  const error = new Error("The operation was aborted.");
  // The name the error reporter reads as a cancel, not a failure.
  error.name = "AbortError";
  return error;
}

/** Why `signal` was aborted, or an `AbortError` where the phone kept none. */
export function abortReason(signal: AbortSignal | undefined): unknown {
  // eslint-disable-next-line phone/abort-signal -- the one reader
  return signal?.reason ?? abortError();
}

/** Throws {@link abortReason} once `signal` is aborted. */
export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw abortReason(signal);
}

/**
 * `promise`, or the abort's reason as soon as `signal` aborts: whoever stops
 * waiting is let go at once, and what they waited for still settles unheard.
 */
export function abortable<T>(
  promise: Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    promise.catch(() => undefined);
    return Promise.reject(abortReason(signal));
  }
  return new Promise<T>((resolve, reject) => {
    const stop = () => {
      promise.catch(() => undefined);
      reject(abortReason(signal));
    };
    signal.addEventListener("abort", stop, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", stop);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", stop);
        reject(error);
      },
    );
  });
}
