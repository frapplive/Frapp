/**
 * Where a plan that has not been built stands (#7187), as one rule every page
 * and tool reads. `agent_plans.state` stays `waiting` from the moment a plan
 * is posted until its build really starts, so by itself it cannot tell a plan
 * nobody has answered from one whose build is already in the start queue, or
 * one a person answered with something that builds nothing. Those read
 * "waits for a yes" for hours after the yes (Paul, 2026-12-06: five rows said
 * so, and every one had been answered).
 *
 * The standing is drawn from the plan's newest card and its build row in the
 * start queue (queue.ts):
 *
 * - `queued`, `starting`, `held`: its build row is in line, in that state.
 * - `no_build`: its card was answered with an option that builds nothing, or
 *   with typed words, and no build row waits for a yes. The plan can still be
 *   built from its issue's page or `start_agent`; nothing waits on a person.
 * - `waits`: anything else. Its card is open, or it has none, or its build
 *   was given back and needs a yes again. Only this one is "on a person".
 *
 * Only SQL and words here, and no import of queue.ts, so starts.ts and
 * agent-talk.ts can both read it without a cycle.
 */

import type { Db } from "./db.js";

export type PlanStanding =
  | { kind: "waits" }
  | { kind: "queued"; row: number; place: number }
  | { kind: "held"; row: number }
  | { kind: "starting"; row: number }
  | { kind: "no_build" };

/** True when `c`, an answered card, was answered with something that starts no build: typed words, or an option that does not build. */
export const NO_BUILD_ANSWER = "(c.answer_text is not null or (c.answer_option is not null and not coalesce((c.options -> c.answer_option::int ->> 'builds')::boolean, false)))";

/** The build rows of the start queue that are in line, a yes given: the runner will start them (`held` once it is let go). */
export const IN_LINE = "('waiting', 'held', 'starting')";

/** Why a build row left the line when its plan's card was answered with something that builds nothing (cards.ts, and the queue's pass). */
export const NO_BUILD_REASON = "Answered, no build.";

/** How many rows the runner will start stand at or before `q`: its place in line, as queue.ts counts it. */
export const PLACE = "(select count(*) from console.agent_queue o where o.state in ('waiting', 'starting') and (o.position < q.position or (o.position = q.position and o.id <= q.id)))";

/**
 * Joined to a query over `console.agent_plans p`: the plan's build row still
 * in the queue, with its place counted as queue.ts counts it (among the rows
 * the runner will start), and its newest card.
 */
export const STANDING_JOIN =
  `left join lateral (select q.id, q.state, ${PLACE} as place ` +
  "from console.agent_queue q where q.plan_id = p.id and q.kind = 'build' and q.state in ('needs_yes', 'waiting', 'held', 'starting') order by q.id desc limit 1) sq on true " +
  `left join lateral (select c.state, ${NO_BUILD_ANSWER} as no_build from console.agent_cards c where c.plan_id = p.id order by c.id desc limit 1) sc on true `;

/**
 * The build of a plan that is in line now, with its place: what a second yes is told. A held row (nothing holds one
 * yet: holding is #7018's next step) is counted as if it were let go now.
 */
export async function buildInLine(db: Db, plan: number): Promise<{ row: number; place: number } | null> {
  const { rows } = await db.query<{ id: string | number; place: string | number }>(
    `select q.id, ${PLACE} as place from console.agent_queue q where q.plan_id = $1 and q.kind = 'build' and q.state in ${IN_LINE} order by q.id desc limit 1`,
    [plan],
  );
  return rows[0] ? { row: Number(rows[0].id), place: Math.max(1, Number(rows[0].place)) } : null;
}

/** The columns `standingOf` reads, from `STANDING_JOIN`. */
export const STANDING_COLUMNS = "sq.id as line_row, sq.state as line_state, sq.place as line_place, sc.state as card_state, sc.no_build as card_no_build";

export interface StandingRecord {
  line_row: string | number | null;
  line_state: string | null;
  line_place: string | number | null;
  card_state: string | null;
  card_no_build: boolean | null;
}

/** Where a waiting plan stands, from the columns above. */
export function standingOf(record: StandingRecord): PlanStanding {
  const row = Number(record.line_row);
  if (record.line_state === "waiting") return { kind: "queued", row, place: Math.max(1, Number(record.line_place ?? 1)) };
  if (record.line_state === "starting") return { kind: "starting", row };
  if (record.line_state === "held") return { kind: "held", row };
  // A row waiting for a yes beside a card answered with no build is a build given back since (starts.ts `giveBack`): it needs a yes again.
  if (record.card_state === "answered" && record.card_no_build === true && record.line_state !== "needs_yes") return { kind: "no_build" };
  return { kind: "waits" };
}

export const WAITS: PlanStanding = { kind: "waits" };

/** True when the plan waits on a person: nobody has said yes, or the yes has to be given again. */
export const waitsForYes = (standing: PlanStanding | null | undefined) => (standing ?? WAITS).kind === "waits";

/** The standing as a symbol (one of the pages' status symbols, pages.ts `Symbol`) and a short label, the same on every page. */
export function standingWords(plan: number, standing: PlanStanding | null | undefined): { words: string; symbol: "wt" | "hand" | "run" | "off" } {
  const at = standing ?? WAITS;
  if (at.kind === "queued") return { words: `Build queued, place ${at.place}`, symbol: "wt" };
  if (at.kind === "held") return { words: "Build held in the queue", symbol: "hand" };
  if (at.kind === "starting") return { words: "Build starting", symbol: "run" };
  if (at.kind === "no_build") return { words: "Closed, no build", symbol: "off" };
  return { words: `Plan ${plan} waits for a yes`, symbol: "wt" };
}
