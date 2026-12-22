/**
 * Narrowing helpers for values parsed out of untrusted JSON: is this field
 * usable, or absent in one of the several ways a foreign payload can be absent?
 * `null` is the single "no", so a call site can `??` a fallback in one step.
 */

/** A non-empty string, or `null` for anything else — `""` included. */
export function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/** A plain JSON object, or `null`. Arrays are not records and are rejected. */
export function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}
