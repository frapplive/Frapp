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
 * Only SQL here, and no import of queue.ts, so starts.ts and agent-talk.ts can
 * both read it without a cycle. The standing itself, the rule that draws it
 * from these columns (`standingOf`) and its words are facts.ts's, with every
 * other state word (#7175); they are passed on from here for the readers.
 */

import type { Db } from "./db.js";

export { standingOf, standingWords, waitsForYes, WAITS, type PlanStanding, type StandingRecord } from "./facts.js";

/** True when `c`, an answered card, was answered with something that starts no build: typed words, or an option that does not build. */
export const NO_BUILD_ANSWER = "(c.answer_text is not null or (c.answer_option is not null and not coalesce((c.options -> c.answer_option::int ->> 'builds')::boolean, false)))";

/** True when `c`, an answered card, was answered with an option that builds: the yes a card gives. */
export const BUILD_ANSWER = "(c.answer_option is not null and coalesce((c.options -> c.answer_option::int ->> 'builds')::boolean, false))";

/** The build rows of the start queue that are in line, a yes given: the runner will start them (`held` once it is let go). */
export const IN_LINE = "('waiting', 'held', 'starting')";

/** Why a build row left the line when its plan's card was answered with something that builds nothing (cards.ts, and the queue's pass). */
export const NO_BUILD_REASON = "Answered, no build.";

/** True when row `alias` of the start queue has nothing to wait after: no `after`, or that issue closed, or a pull request that closes it merged. */
export const afterMet = (alias: string) =>
  `(${alias}.after_issue is null or exists (select 1 from console.github_items a where a.number = ${alias}.after_issue and a.state <> 'open') ` +
  `or exists (select 1 from console.github_items m where m.is_pull and m.merged_at is not null and m.closes @> to_jsonb(array[${alias}.after_issue])))`;

/**
 * Row `q`'s place in line: how many rows that wait only for a slot stand at or before it (#7353). Null for a row that waits on
 * something else first (its `after` has not happened) or is not waiting or starting. The one count the Queue page, a plan's
 * standing, the notice after a start and a second yes all read.
 */
export const PLACE =
  `(case when q.state in ('waiting', 'starting') and ${afterMet("q")} then (select count(*) from console.agent_queue o where o.state in ('waiting', 'starting') and ${afterMet("o")} ` +
  "and (o.position < q.position or (o.position = q.position and o.id <= q.id))) end)";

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
export async function buildInLine(db: Db, plan: number): Promise<{ row: number; place: number | null } | null> {
  const { rows } = await db.query<{ id: string | number; place: string | number | null }>(
    `select q.id, ${PLACE} as place from console.agent_queue q where q.plan_id = $1 and q.kind = 'build' and q.state in ${IN_LINE} order by q.id desc limit 1`,
    [plan],
  );
  return rows[0] ? { row: Number(rows[0].id), place: rows[0].place === null ? null : Math.max(1, Number(rows[0].place)) } : null;
}

/** The columns `standingOf` reads, from `STANDING_JOIN`. */
export const STANDING_COLUMNS = "sq.id as line_row, sq.state as line_state, sq.place as line_place, sc.state as card_state, sc.no_build as card_no_build";
