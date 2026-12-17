/**
 * Lets a message event be titled by its message (#8113).
 *
 * With `attachStacktrace` on (the browser SDK's default from `@sentry/core`
 * 11, and set explicitly by `@sentry/react-native`), `captureMessage` adds a
 * synthetic exception beside the message: one value whose `value` is the
 * message, with a stack, no `type`, and `mechanism.synthetic`. Sentry titles
 * an event with an exception from that exception, and with no type it falls
 * back to the top in-app frame's function. So the stalled-screen alarm
 * arrived titled `gate.onStall`, as did its email, instead of
 * `Screen stalled on loading: <screen> (<cause>)`.
 *
 * This removes that one shape, so Sentry titles the event from `message`.
 * Everything else is left as it is:
 *
 * - a real error (it has a `type`);
 * - a thrown non-Error, such as a string (the SDK gives it the type `Error`);
 * - an event with more than one exception value, or whose value differs from
 *   the message.
 *
 * Grouping is unchanged for every caller that sets a fingerprint, which every
 * app message report does. The API reaches the same title another way,
 * `attachStacktrace: false` (#3906); the clients keep the option on because
 * a thrown non-Error needs the stack it attaches.
 */

interface MessageEventFields {
  message?: unknown;
  exception?: { values?: unknown[] };
}

function isSyntheticMessageStack(value: unknown, message: string): boolean {
  if (!value || typeof value !== "object") return false;
  const v = value as {
    type?: unknown;
    value?: unknown;
    mechanism?: { synthetic?: unknown };
  };
  return (
    (v.type === undefined || v.type === null) &&
    v.value === message &&
    v.mechanism?.synthetic === true
  );
}

export function dropMessageStack<T>(event: T): T {
  const fields = event as MessageEventFields | null;
  if (!fields || typeof fields.message !== "string") return event;
  const values = fields.exception?.values;
  if (!Array.isArray(values) || values.length !== 1) return event;
  if (!isSyntheticMessageStack(values[0], fields.message)) return event;
  const rest = { ...fields };
  delete rest.exception;
  return rest as T;
}
