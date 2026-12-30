import type { QueryKey } from "@tanstack/react-query";

/**
 * The rules both kept-answer caches follow: web's shell cache
 * (`apps/web/lib/shell-cache/`, #5049) and the phone's kept shell rows
 * (`apps/mobile/lib/launch/kept-shell.ts`, #6061). Each keeps a query's last
 * answer as a named row filed under the member and chapter it was read for,
 * and only ever draws from it (`spec/ui/resilience/caching.md` § Shell cache).
 * Storage, keying and clearing stay with each client; what a row is, how long
 * it lives and when it is rewritten live here, so the two can't drift apart.
 */

/** A row older than this is dropped unread. */
export const KEPT_ROW_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * A row bigger than this isn't kept. The answers kept are a few kilobytes to
 * a few hundred; a chapter whose answer outgrows this loads it live.
 */
export const KEPT_ROW_MAX_CHARS = 500_000;

/** How long an unchanged answer goes before its row is written again. */
const KEPT_ROW_REWRITE_AFTER_MS = 60 * 60 * 1000;

/** How far ahead of this device's clock a row's time may be (clock skew). */
const KEPT_ROW_FUTURE_SLACK_MS = 60_000;

/**
 * The shape of what is kept. A row of another shape is dropped unread, so
 * nothing draws an answer it can't read; a row of this one outlives a new
 * version, so the first open after an update draws at once like any other.
 * Raise it when a kept answer's fields change: `kept-shape.spec.ts` fails
 * until you do.
 */
export const KEPT_ROW_SHAPE = 3;

/** One kept answer, as stored. */
export interface KeptRow {
  /** When the answer was fetched, ms since the epoch. */
  at: number;
  /** The {@link KEPT_ROW_SHAPE} it was written in. */
  shape: number;
  data: unknown;
}

/** A row as it is stored. */
export function keptRow(data: unknown, at: number): KeptRow {
  return { at, shape: KEPT_ROW_SHAPE, data };
}

/**
 * Whether a stored row may be drawn: of this shape, at most
 * {@link KEPT_ROW_MAX_AGE_MS} old, and not from the future.
 */
export function usableKeptRow(row: unknown, now: number): row is KeptRow {
  if (!row || typeof row !== "object") return false;
  const { at, shape } = row as Partial<KeptRow>;
  return (
    typeof at === "number" &&
    shape === KEPT_ROW_SHAPE &&
    at <= now + KEPT_ROW_FUTURE_SLACK_MS &&
    now - at <= KEPT_ROW_MAX_AGE_MS
  );
}

/** Same query key, element by element (these keys are flat strings and nulls). */
export function sameQueryKey(a: QueryKey, b: QueryKey): boolean {
  return a.length === b.length && a.every((part, i) => part === b[i]);
}

/**
 * Decides whether a fetched answer is written again. A refetch whose answer
 * didn't change keeps the same object (structural sharing), so it isn't
 * serialised and written again, except to move the row's age on once every
 * {@link KEPT_ROW_REWRITE_AFTER_MS}. Call it once an answer is known to be
 * worth keeping; a `true` records the write.
 */
export function createKeptRowRewriteGate(): (
  part: string,
  answer: unknown,
  now: number,
) => boolean {
  const written = new Map<string, { answer: unknown; at: number }>();
  return (part, answer, now) => {
    const last = written.get(part);
    if (
      last &&
      last.answer === answer &&
      now - last.at < KEPT_ROW_REWRITE_AFTER_MS
    ) {
      return false;
    }
    written.set(part, { answer, at: now });
    return true;
  };
}

/**
 * The named own fields of `row`, for a kept answer cut to an allowlist (the
 * Calendar's events, web's Activity), or undefined for anything that isn't a
 * plain object. One field-copy rule for every cut.
 */
export function pickFields(
  row: unknown,
  fields: readonly string[],
): Record<string, unknown> | undefined {
  if (!row || typeof row !== "object" || Array.isArray(row)) return undefined;
  const source = row as Record<string, unknown>;
  const kept: Record<string, unknown> = {};
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(source, field)) {
      kept[field] = source[field];
    }
  }
  return kept;
}
