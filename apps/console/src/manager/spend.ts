/**
 * The manager's hard monthly cap (#6877): the console refuses a model call
 * that could take the calendar month (UTC) past MONTHLY_CAP_USD.
 *
 * A call is reserved before it is made, at its worst-case cost, in one step
 * under a lock: the month's settled costs and open reservations are summed,
 * this call's worst case is added, and a total over the cap is refused with
 * no row written. Two calls arriving together cannot both pass, because the
 * second waits for the first's row. The reservation is then settled with
 * the real cost, or failed: a call that may have reached Anthropic keeps its
 * worst case (an answer that never came may still be billed, the rule
 * starts.ts keeps for a start that got none), and one that provably never
 * left costs nothing.
 *
 * The same limit is meant to be set on Anthropic's side too, so a bug here
 * cannot overspend (docs/guides/developer-console.md § The manager).
 */

import type { Db } from "../db.js";
import { costOf, PRICES_READ, usdText } from "./prices.js";

export const MONTHLY_CAP_USD = 40;
const CAP_NANOS = MONTHLY_CAP_USD * 1e9;
/** Held for the length of one reservation's transaction; other locks are migrate.ts's and starts.ts's. */
const SPEND_LOCK = 67_680_013;

export class OverCap extends Error {
  readonly reason = "over_cap";
}

/** The first moment of the calendar month (UTC) `now` is in, and of the next. */
export function monthOf(now: Date): { from: Date; to: Date } {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  return { from: new Date(Date.UTC(year, month, 1)), to: new Date(Date.UTC(year, month + 1, 1)) };
}

/** What a row counts toward the month: its cost once known, its worst case until then. */
const COUNTED = "coalesce(cost_usd, reserved_usd)";

export interface Reservation {
  id: number;
  model: string;
  reservedNanos: number;
}

/**
 * Reserves a call's worst case, or throws OverCap with nothing written.
 * `reason` is a short code naming what asked (`idle_account`), never text.
 */
export async function reserve(
  db: Db,
  ask: { model: string; maxInputTokens: number; maxOutputTokens: number; reason: string },
  now: Date,
): Promise<Reservation> {
  // Throws for a model with no price, before anything is locked or written.
  const worst = costOf(ask.model, ask.maxInputTokens, ask.maxOutputTokens);
  const { from, to } = monthOf(now);
  return db.transaction(async (tx) => {
    await tx.query("select pg_advisory_xact_lock($1::bigint)", [SPEND_LOCK]);
    // The comparison is Postgres's, in numeric, so it is exact at the boundary.
    const { rows } = await tx.query<{ over: boolean }>(
      `select coalesce(sum(${COUNTED}), 0) + $3::numeric > $4::numeric as over from console.manager_calls where asked_at >= $1 and asked_at < $2`,
      [from, to, usdText(worst), usdText(CAP_NANOS)],
    );
    if (rows[0]?.over) throw new OverCap(`The manager has reached its $${MONTHLY_CAP_USD} for this month.`);
    const { rows: made } = await tx.query<{ id: string | number }>(
      "insert into console.manager_calls (asked_at, model, reserved_usd, price_table, reason) values ($1, $2, $3::numeric, $4, $5) returning id",
      [now, ask.model, usdText(worst), PRICES_READ, ask.reason],
    );
    return { id: Number(made[0]?.id), model: ask.model, reservedNanos: worst };
  });
}

/** Records what the call really used and cost. */
export async function settle(db: Db, reservation: Reservation, usage: { inputTokens: number; outputTokens: number }, now: Date): Promise<void> {
  const cost = costOf(reservation.model, usage.inputTokens, usage.outputTokens);
  await db.query(
    "update console.manager_calls set state = 'settled', settled_at = $2, input_tokens = $3, output_tokens = $4, cost_usd = $5::numeric where id = $1 and state = 'reserved'",
    [reservation.id, now, usage.inputTokens, usage.outputTokens, usdText(cost)],
  );
}

/**
 * Ends a call that got no answer. `sent` false only when the request
 * provably never left this machine; otherwise it keeps its worst case.
 */
export async function fail(db: Db, reservation: Reservation, { sent }: { sent: boolean }, now: Date): Promise<void> {
  await db.query("update console.manager_calls set state = 'failed', settled_at = $2, cost_usd = $3::numeric where id = $1 and state = 'reserved'", [
    reservation.id,
    now,
    usdText(sent ? reservation.reservedNanos : 0),
  ]);
}

export interface MonthSpend {
  /** Settled costs and open reservations this month, in dollars. */
  spentUsd: number;
  /** The same in whole cents, rounded down by Postgres from the exact sum, for showing. */
  spentCents: number;
  /** Calls this month that reached Anthropic, or may have. */
  calls: number;
}

/** This month's spend, for Health. */
export async function monthSpend(db: Db, now: Date): Promise<MonthSpend> {
  const { from, to } = monthOf(now);
  const { rows } = await db.query<{ spent: string | number | null; cents: string | number; calls: string | number }>(
    `select coalesce(sum(${COUNTED}), 0)::text as spent, floor(coalesce(sum(${COUNTED}), 0) * 100)::bigint as cents, count(*) filter (where state <> 'failed' or cost_usd > 0) as calls ` +
      "from console.manager_calls where asked_at >= $1 and asked_at < $2",
    [from, to],
  );
  return { spentUsd: Number(rows[0]?.spent ?? 0), spentCents: Number(rows[0]?.cents ?? 0), calls: Number(rows[0]?.calls ?? 0) };
}
