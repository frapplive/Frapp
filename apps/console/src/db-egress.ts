/**
 * The console's own count of what it reads from its database (#7776): the
 * free Supabase plan allows 5.5 GB of egress a month, and Supabase's usage
 * API is not reachable from here, so the bytes are counted on our side, on
 * each pooled connection's socket (db.ts `received`), and added into
 * `console.db_egress_days` every minute. Health shows the day's total and
 * the statements that cost most since the process started.
 *
 * Counted after TLS, so it is a few percent under what Supabase bills; the
 * Health line says it is an estimate.
 */

import type { Db } from "./db.js";

/** A day over this is amber on Health: 150 MB a day leaves headroom under the free plan's 5.5 GB a month. */
export const EGRESS_WARN_BYTES = 150 * 1024 * 1024;
/** A day over this is red: 5.5 GB over a 31-day month. */
export const EGRESS_LIMIT_BYTES = Math.floor((5.5 * 1024 * 1024 * 1024) / 31);
/** How many statements the meter keeps by name; the rest are counted under one. */
const LABELS_MOST = 500;
const OTHER = "(other statements)";

/** One day's count, as stored. */
export interface EgressDay {
  day: string;
  bytes: number;
}

/** A statement and what it read since the process started. */
export interface EgressTop {
  label: string;
  bytes: number;
}

export interface EgressMeter {
  /** Called by db.ts with each chunk a connection received, and the statement it was running then (null between statements). */
  received(bytes: number, statement: string | null): void;
  /** Adds what was counted since the last flush into today's row. A failed write keeps the bytes for the next one. */
  flush(db: Db, now: Date): Promise<void>;
  /** The statements that read most since the process started, most first. */
  top(most?: number): EgressTop[];
}

/** A statement as the meter names it: its first words, spaces folded, so the same query with other values is one name. */
export function statementLabel(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, 80);
}

/** The UTC day a moment falls on, as Postgres takes a date. */
const dayOf = (now: Date) => now.toISOString().slice(0, 10);

export function createEgressMeter(): EgressMeter {
  let pending = 0;
  const byLabel = new Map<string, number>();
  return {
    received(bytes, statement) {
      pending += bytes;
      const label = statement === null ? "(between statements)" : statementLabel(statement);
      const key = byLabel.has(label) || byLabel.size < LABELS_MOST ? label : OTHER;
      byLabel.set(key, (byLabel.get(key) ?? 0) + bytes);
    },
    async flush(db, now) {
      const bytes = pending;
      if (bytes === 0) return;
      pending = 0;
      try {
        await db.query(
          "insert into console.db_egress_days (day, bytes, updated_at) values ($1::date, $2, $3) " +
            "on conflict (day) do update set bytes = console.db_egress_days.bytes + excluded.bytes, updated_at = excluded.updated_at",
          [dayOf(now), bytes, now],
        );
      } catch (error) {
        pending += bytes;
        throw error;
      }
    },
    top(most = 10) {
      return [...byLabel.entries()]
        .map(([label, bytes]) => ({ label, bytes }))
        .sort((a, b) => b.bytes - a.bytes || a.label.localeCompare(b.label))
        .slice(0, most);
    },
  };
}

/** The last eight days' counts, newest first. */
export async function egressDays(db: Db, now: Date): Promise<EgressDay[]> {
  const { rows } = await db.query<{ day: string; bytes: string | number }>(
    "select day::text as day, bytes from console.db_egress_days where day > $1::date - 8 order by day desc",
    [dayOf(now)],
  );
  return rows.map((row) => ({ day: row.day.slice(0, 10), bytes: Number(row.bytes) }));
}

/** Forgets days older than ninety. Returns how many went. */
export async function pruneEgress(db: Db, now: Date): Promise<number> {
  const { rows } = await db.query<{ n: string | number }>(
    "with gone as (delete from console.db_egress_days where day < $1::date - 90 returning 1) select count(*) as n from gone",
    [dayOf(now)],
  );
  return Number(rows[0]?.n ?? 0);
}

/** "42 MB", "1.2 GB", "800 KB". */
export function bytesWords(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  return `${Math.max(0, Math.round(bytes / 1024))} KB`;
}

/** What Health says of the count: the day so far, yesterday, the week's average, and the statements that cost most. */
export function egressSummary(days: readonly EgressDay[], top: readonly EgressTop[], now: Date): { state: "ok" | "warn" | "over" | "none"; value: string } {
  const today = dayOf(now);
  const yesterday = dayOf(new Date(now.getTime() - 86_400_000));
  const of = (day: string) => days.find((one) => one.day === day)?.bytes ?? null;
  const todayBytes = of(today);
  const yesterdayBytes = of(yesterday);
  if (todayBytes === null && yesterdayBytes === null) return { state: "none", value: "Not counted yet" };
  // The week's average over the full days before today.
  const full = days.filter((one) => one.day < today).slice(0, 7);
  const average = full.length ? full.reduce((sum, one) => sum + one.bytes, 0) / full.length : null;
  const worst = Math.max(todayBytes ?? 0, yesterdayBytes ?? 0);
  const state = worst >= EGRESS_LIMIT_BYTES ? "over" : worst >= EGRESS_WARN_BYTES ? "warn" : "ok";
  const parts = [
    `Today ${bytesWords(todayBytes ?? 0)} so far`,
    ...(yesterdayBytes === null ? [] : [`yesterday ${bytesWords(yesterdayBytes)}`]),
    ...(average === null ? [] : [`${full.length}-day average ${bytesWords(average)} a day`]),
  ];
  const most = top.slice(0, 3).map((one) => `${one.label} (${bytesWords(one.bytes)})`);
  return {
    state,
    value: `${parts.join(" · ")}. Estimate counted here; warns at ${bytesWords(EGRESS_WARN_BYTES)} a day, the free plan allows about ${bytesWords(EGRESS_LIMIT_BYTES)}.${most.length ? ` Most since the console started: ${most.join("; ")}` : ""}`,
  };
}
