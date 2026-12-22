/**
 * Reading an `AbortSignal` the way every app here can.
 *
 * React Native's `AbortSignal` (the `abort-controller` package) has `aborted`
 * and the `abort` event and nothing else: no `throwIfAborted()`, and no
 * `reason`, whatever `abort()` was called with. Calling the first threw on
 * every photo a member picked on a phone, while the tests passed on Node's
 * full one (#8708). Lint refuses both by name
 * (`packages/eslint-config/phone-runtime.js`), so ask here instead.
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
  // eslint-disable-next-line no-restricted-properties -- its one reader
  return signal?.reason ?? abortError();
}

/** Throws {@link abortReason} once `signal` is aborted. */
export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw abortReason(signal);
}
