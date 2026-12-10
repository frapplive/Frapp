/**
 * A plan's journey (#7178, step 4 of #7174): one record per plan that follows
 * it from its post to its merge, or to the reason it stopped. Before this the
 * funnel (metrics.ts) matched starts to pull requests itself, in each
 * account, and missed a "Part of" or stacked pull request and counted a
 * rebuild after a dead account twice. A journey is the one answer to "what
 * became of plan N", whatever account each part of it ran in.
 *
 * `journeyOf` is the rule, pure, from the records one issue's plans touch.
 * `refreshJourneys` reads those records and keeps `console.plan_journeys` in
 * step with it; the backfill at boot and every later write go through it, so
 * the two cannot disagree. Journeys only read plans, starts, the start
 * queue, cards, sessions and the copy of GitHub: they change none of them.
 *
 * What ties a part to a plan:
 *
 * - A build start: the plan's `build_start_id`, or a start-queue row whose
 *   `plan_id` is the plan. A build start tied to no plan (one made before
 *   the queue) belongs to the plan on its issue whose window holds it: from
 *   that plan's post to the next plan's on the issue.
 * - A pull request: its head branch is one a build of the plan checked in
 *   with (a stacked pull request may name only the one below it), or it
 *   says "Fixes #N" or "Part of #N" for the plan's issue and was opened in
 *   the plan's window. The title's "(#N)" is not read: it is too loose.
 */

import { announce, onAnnounce, type Area } from "./changes.js";
import type { Db } from "./db.js";
import { JOURNEY_ENDS, JOURNEY_STAGES, journeyWord, pastFlagTime, pullStateOf, type JourneyEnd, type JourneyStage, type PullState } from "./facts.js";
import { partOf } from "./github-copy.js";
import type { Live } from "./live.js";
import { BUILD_ANSWER, NO_BUILD_ANSWER } from "./plan-standing.js";
import { SESSION_OF } from "./session-ties.js";
import { stallSettings } from "./settings.js";

// ── The rule ─────────────────────────────────────────────────────────────────

/** A plan as the rule reads it. */
interface PlanRecord {
  id: number;
  issue: number;
  postedAt: Date;
  state: string;
  decidedBy: string | null;
  decidedAt: Date | null;
  buildStartId: number | null;
}

/** A build start on the plan's issue, or one tied to the plan from elsewhere. */
interface BuildRecord {
  id: number;
  issue: number | null;
  account: string;
  login: string;
  by: string;
  at: Date;
  outcome: string;
  reason: string | null;
  givenBackAt: Date | null;
  /**
   * Its sessions, when any is known (session-ties.ts `SESSION_OF`): the newest one's state and last call decide, as there
   * (#7196), and every branch any of them checked in with ties pull requests.
   */
  session: { branches: string[]; state: string | null; lastSeenAt: Date } | null;
}

/** A start-queue row for a build of the plan. */
interface QueueRecord {
  planId: number;
  state: string;
  startId: number | null;
  by: string;
  createdAt: Date;
}

/** The plan's newest card. */
interface CardRecord {
  planId: number;
  state: string;
  /** Answered with an option that builds. */
  builds: boolean;
  /** Answered with typed words or an option that builds nothing. */
  noBuild: boolean;
  answeredBy: string | null;
  answeredAt: Date | null;
}

/** A pull request from the copy. */
interface PullRecord {
  number: number;
  state: string;
  draft: boolean;
  mergedAt: Date | null;
  createdAt: Date;
  body: string | null;
  closes: number[];
  headRef: string | null;
}

/** Everything the rule reads for the plans on one issue. */
interface IssueFacts {
  /** Every plan on the issue. */
  plans: PlanRecord[];
  builds: BuildRecord[];
  queue: QueueRecord[];
  cards: CardRecord[];
  pulls: PullRecord[];
  /**
   * Pull requests a journey already holds, with how each was tied. Once found a tie is kept: the sessions that named
   * a branch are pruned after 180 days and are not in a backup, and a restored console has no copy of GitHub until it
   * reads it again, so working it out afresh would drop it.
   */
  kept: { planId: number; pull: PullRecord; how: JourneyPull["how"] }[];
  /** Build starts a journey already holds whose start row is gone, by the plan they are tied to. */
  tied: Map<number, number>;
}

interface JourneyBuild {
  start: number;
  account: string;
  login: string;
  at: string;
  outcome: string;
  reason: string | null;
}

interface JourneyPull {
  number: number;
  state: PullState;
  opened: string;
  merged: string | null;
  how: "fixes" | "part_of" | "branch";
}

interface Journey {
  planId: number;
  issue: number;
  stage: JourneyStage;
  end: JourneyEnd | null;
  approvedAt: Date | null;
  approvedBy: string | null;
  builds: JourneyBuild[];
  pulls: JourneyPull[];
  openedAt: Date | null;
  mergedAt: Date | null;
  follows: number | null;
  supersededBy: number | null;
}

const byTime = <T>(at: (item: T) => Date) => (a: T, b: T) => at(a).getTime() - at(b).getTime();

/** Session states that wait on a person, which the Agents page never calls finished however long they are quiet (facts.ts `stateSentence`). */
const WAITS_ON_A_PERSON = new Set(["blocked", "limit_hit", "waiting_for_review"]);

/**
 * True while a build may still open a pull request: its call is with Anthropic, or its session is at work or waits
 * on a person. As on the Agents page, a session that said it is done, or made no call for the owner's flag time,
 * is finished.
 */
function buildGoesOn(build: BuildRecord, now: Date, flagHours: number): boolean {
  if (build.outcome === "asked") return true;
  if (build.outcome !== "started" || build.givenBackAt) return false;
  if (build.session) {
    if (build.session.state === "done") return false;
    return WAITS_ON_A_PERSON.has(build.session.state ?? "") || !pastFlagTime(build.session.lastSeenAt, now, flagHours);
  }
  // Not taken yet: the give-back pass (starts.ts) frees it within minutes, and the flag time is the outer bound.
  return !pastFlagTime(build.at, now, flagHours);
}

/**
 * Every journey on one issue: one per plan, whatever became of it. `facts`
 * holds every plan on the issue, since a plan's window ends where the next
 * one's begins.
 */
function journeysOf(facts: IssueFacts, now: Date, flagHours: number): Journey[] {
  const plans = [...facts.plans].sort((a, b) => a.postedAt.getTime() - b.postedAt.getTime() || a.id - b.id);
  const windowEnd = (index: number) => plans[index + 1]?.postedAt ?? null;
  const inWindow = (index: number, at: Date) => {
    const plan = plans[index];
    const end = windowEnd(index);
    return Boolean(plan) && at.getTime() >= plan!.postedAt.getTime() && (!end || at.getTime() < end.getTime());
  };

  // Builds: tied by the plan or the queue first, then by the window.
  const tied = new Map<number, number>(facts.tied);
  for (const plan of plans) if (plan.buildStartId !== null) tied.set(plan.buildStartId, plan.id);
  for (const row of facts.queue) if (row.startId !== null && !tied.has(row.startId)) tied.set(row.startId, row.planId);
  const buildsOf = new Map<number, BuildRecord[]>(plans.map((plan) => [plan.id, []]));
  for (const build of facts.builds) {
    let planId = tied.get(build.id);
    if (planId === undefined || !buildsOf.has(planId)) {
      const index = plans.findIndex((_, at) => inWindow(at, build.at));
      planId = index >= 0 ? plans[index]!.id : undefined;
    }
    if (planId !== undefined) buildsOf.get(planId)!.push(build);
  }

  // Pull requests: the ties a journey already holds, then by a build's branch, then by what the body says and the window.
  const pullsOf = new Map<number, { pull: PullRecord; how: JourneyPull["how"] }[]>(plans.map((plan) => [plan.id, []]));
  const placed = new Set<number>();
  for (const { planId, pull, how } of facts.kept) {
    if (placed.has(pull.number) || !pullsOf.has(planId)) continue;
    placed.add(pull.number);
    pullsOf.get(planId)!.push({ pull, how });
  }
  for (const plan of plans) {
    const branches = new Set(buildsOf.get(plan.id)!.flatMap((build) => build.session?.branches ?? []));
    for (const pull of facts.pulls) {
      if (placed.has(pull.number) || !pull.headRef || !branches.has(pull.headRef)) continue;
      placed.add(pull.number);
      pullsOf.get(plan.id)!.push({ pull, how: "branch" });
    }
  }
  plans.forEach((plan, index) => {
    for (const pull of facts.pulls) {
      if (placed.has(pull.number) || !inWindow(index, pull.createdAt)) continue;
      // "Part of" wins over "Fixes" for the same issue, as close-on-merge.ts reads it: the pull request did only some of it.
      const how = partOf(pull.body).includes(plan.issue) ? "part_of" : pull.closes.includes(plan.issue) ? "fixes" : null;
      if (!how) continue;
      placed.add(pull.number);
      pullsOf.get(plan.id)!.push({ pull, how });
    }
  });

  return plans.map((plan, index) => {
    const builds = buildsOf.get(plan.id)!.sort(byTime((build) => build.at));
    const pulls = pullsOf.get(plan.id)!.sort(byTime(({ pull }) => pull.createdAt));
    const queue = facts.queue.filter((row) => row.planId === plan.id).sort(byTime((row) => row.createdAt));
    const card = facts.cards.find((one) => one.planId === plan.id) ?? null;
    const states = pulls.map(({ pull }) => pullStateOf({ state: pull.state, draft: pull.draft, merged_at: pull.mergedAt }));
    const merged = pulls.flatMap(({ pull }) => (pull.mergedAt ? [pull.mergedAt] : [])).sort((a, b) => a.getTime() - b.getTime());
    const newer = plans[index + 1] ?? null;

    // The yes: a card answered with an option that builds, the plan's own decision once built, a build row in the
    // queue, or, for a build older than the queue (the plan has no row), the first build itself.
    const yesRow = queue.find((row) => row.state !== "needs_yes" && row.state !== "removed" && row.state !== "refused");
    const approved =
      card?.state === "answered" && card.builds && card.answeredAt
        ? { at: card.answeredAt, by: card.answeredBy }
        : plan.state === "built" && plan.decidedAt
          ? { at: plan.decidedAt, by: plan.decidedBy }
          : yesRow
            ? { at: yesRow.createdAt, by: yesRow.by }
            : builds[0] && !queue.length
              ? { at: builds[0].at, by: builds[0].by }
              : null;

    const latestRow = queue.at(-1) ?? null;
    const inLine = latestRow?.state === "waiting" || latestRow?.state === "starting";
    const latestBuild = builds.at(-1) ?? null;
    const answeredNoBuild = card?.state === "answered" && card.noBuild;
    // The furthest it got: a build given back never began, and a build that failed to start sent back for a yes did not either.
    const began = builds.some((build) => !build.givenBackAt && !(build.outcome === "failed" && latestRow?.state === "needs_yes"));
    const reached: JourneyStage = pulls.length ? "pull_open" : began ? "building" : approved ? "in_line" : "waiting_for_yes";

    let stage: JourneyStage = reached;
    let end: JourneyEnd | null = null;
    if (merged.length) stage = "merged";
    else if (states.some((state) => state === "open" || state === "draft")) stage = "pull_open";
    else if (latestBuild && buildGoesOn(latestBuild, now, flagHours) && !newer) stage = "building";
    else if (newer) end = "replaced";
    // A rebuild in line (after a build that stopped, or one given back) is where it stands now.
    else if (inLine) stage = "in_line";
    else if (latestRow?.state === "held") end = "held";
    else if (latestBuild?.givenBackAt) end = answeredNoBuild ? "refused" : "never_picked_up";
    // Its start failed and the queue asked for the yes again (queue.ts `backToYes`): it waits for a yes, as at first.
    else if (latestRow?.state === "needs_yes" && !began) stage = "waiting_for_yes";
    // A build began, or a pull request was opened and closed unmerged: nothing is open or merged.
    else if (latestBuild || pulls.length) end = "ended_without_pull";
    else if (answeredNoBuild) end = "refused";
    // Its build was taken out of the line before it started (cancelled, or its issue closed).
    else if (latestRow?.state === "removed" || latestRow?.state === "refused") end = "refused";

    return {
      planId: plan.id,
      issue: plan.issue,
      stage,
      end,
      approvedAt: approved?.at ?? null,
      approvedBy: approved?.by ?? null,
      builds: builds.map((build) => ({ start: build.id, account: build.account, login: build.login, at: build.at.toISOString(), outcome: build.givenBackAt ? "given_back" : build.outcome, reason: build.reason })),
      pulls: pulls.map(({ pull, how }, at) => ({ number: pull.number, state: states[at]!, opened: pull.createdAt.toISOString(), merged: pull.mergedAt?.toISOString() ?? null, how })),
      openedAt: pulls[0]?.pull.createdAt ?? null,
      mergedAt: merged[0] ?? null,
      follows: plans[index - 1]?.id ?? null,
      supersededBy: newer?.id ?? null,
    };
  });
}

// ── Reading the records ──────────────────────────────────────────────────────

type Stamp = Date | string;
type Id = number | string;
const date = (value: Stamp) => (value instanceof Date ? value : new Date(value));
const maybe = (value: Stamp | null) => (value === null ? null : date(value));

/** Reads what `journeysOf` needs for the plans on `issues`, by issue. */
async function readFacts(db: Db, issues: number[]): Promise<Map<number, IssueFacts>> {
  const byIssue = new Map<number, IssueFacts>();
  const plans = await db.query<{ id: Id; issue: number; posted_at: Stamp; state: string; decided_by_login: string | null; decided_at: Stamp | null; build_start_id: Id | null }>(
    "select id, issue, posted_at, state, decided_by_login, decided_at, build_start_id from console.agent_plans where issue = any($1::int[])",
    [issues],
  );
  for (const row of plans.rows) {
    const facts: IssueFacts = byIssue.get(row.issue) ?? { plans: [], builds: [], queue: [], cards: [], pulls: [], kept: [], tied: new Map() };
    facts.plans.push({
      id: Number(row.id),
      issue: row.issue,
      postedAt: date(row.posted_at),
      state: row.state,
      decidedBy: row.decided_by_login,
      decidedAt: maybe(row.decided_at),
      buildStartId: row.build_start_id === null ? null : Number(row.build_start_id),
    });
    byIssue.set(row.issue, facts);
  }
  if (!byIssue.size) return byIssue;
  const planIds = plans.rows.map((row) => Number(row.id));
  const issueOfPlan = new Map(plans.rows.map((row) => [Number(row.id), row.issue]));

  const [queue, cards] = await Promise.all([
    db.query<{ plan_id: Id; state: string; start_id: Id | null; by_login: string; created_at: Stamp }>(
      "select plan_id, state, start_id, by_login, created_at from console.agent_queue where kind = 'build' and plan_id = any($1::bigint[]) order by id",
      [planIds],
    ),
    db.query<{ plan_id: Id; state: string; builds: boolean | null; no_build: boolean | null; answered_by_login: string | null; answered_at: Stamp | null }>(
      "select distinct on (c.plan_id) c.plan_id, c.state, " +
        `${BUILD_ANSWER} as builds, ` +
        `${NO_BUILD_ANSWER} as no_build, c.answered_by_login, c.answered_at ` +
        "from console.agent_cards c where c.plan_id = any($1::bigint[]) order by c.plan_id, c.id desc",
      [planIds],
    ),
  ]);
  const tiedStarts = new Set<number>();
  for (const row of queue.rows) {
    const issue = issueOfPlan.get(Number(row.plan_id));
    if (issue === undefined) continue;
    byIssue.get(issue)!.queue.push({ planId: Number(row.plan_id), state: row.state, startId: row.start_id === null ? null : Number(row.start_id), by: row.by_login, createdAt: date(row.created_at) });
    if (row.start_id !== null) tiedStarts.add(Number(row.start_id));
  }
  for (const plan of plans.rows) if (plan.build_start_id !== null) tiedStarts.add(Number(plan.build_start_id));
  for (const row of cards.rows) {
    const issue = issueOfPlan.get(Number(row.plan_id));
    if (issue === undefined) continue;
    byIssue.get(issue)!.cards.push({ planId: Number(row.plan_id), state: row.state, builds: row.builds === true, noBuild: row.no_build === true, answeredBy: row.answered_by_login, answeredAt: maybe(row.answered_at) });
  }

  // Build starts, each with its sessions as the queue ties them (session-ties.ts `SESSION_OF`): the newest decides, every branch counts.
  const starts = await db.query<{
    id: Id;
    issue: number | null;
    account_label: string;
    account_login: string;
    by_login: string;
    created_at: Stamp;
    outcome: string;
    reason: string | null;
    given_back_at: Stamp | null;
    branches: string[] | null;
    session_state: string | null;
    last_seen_at: Stamp | null;
  }>(
    "select s.id, s.issue, s.account_label, s.account_login, s.by_login, s.created_at, s.outcome, s.reason, s.given_back_at, " +
      "g.state as session_state, g.last_seen_at, b.branches from console.agent_starts s " +
      `left join lateral (select g.state, g.last_seen_at from console.agent_sessions g where ${SESSION_OF} order by g.last_seen_at desc, g.started_at desc, g.id desc limit 1) g on true ` +
      `left join lateral (select array_agg(distinct g.branch) filter (where g.branch is not null) as branches from console.agent_sessions g where ${SESSION_OF}) b on true ` +
      "where s.kind = 'build' and (s.issue = any($1::int[]) or s.id = any($2::bigint[]))",
    [issues, [...tiedStarts]],
  );
  const planOfStart = new Map<number, number>();
  for (const row of queue.rows) if (row.start_id !== null) planOfStart.set(Number(row.start_id), Number(row.plan_id));
  for (const row of plans.rows) if (row.build_start_id !== null) planOfStart.set(Number(row.build_start_id), Number(row.id));
  for (const row of starts.rows) {
    const tiedPlan = planOfStart.get(Number(row.id));
    const issue = tiedPlan !== undefined ? issueOfPlan.get(tiedPlan) : row.issue;
    const facts = issue === undefined || issue === null ? undefined : byIssue.get(issue);
    if (!facts) continue;
    facts.builds.push({
      id: Number(row.id),
      issue: row.issue,
      account: row.account_label,
      login: row.account_login,
      by: row.by_login,
      at: date(row.created_at),
      outcome: row.outcome,
      reason: row.reason,
      givenBackAt: maybe(row.given_back_at),
      session: row.last_seen_at === null ? null : { branches: row.branches ?? [], state: row.session_state, lastSeenAt: date(row.last_seen_at) },
    });
  }

  // What the journeys already hold: a build start pruned since (starts are kept 180 days) stays in its journey as it
  // was last read, and so does every pull request tie (`IssueFacts.kept`).
  const stored = await db.query<{ plan_id: Id; builds: JourneyBuild[]; pulls: JourneyPull[] }>("select plan_id, builds, pulls from console.plan_journeys where plan_id = any($1::bigint[])", [planIds]);
  const read = new Set(starts.rows.map((row) => Number(row.id)));
  const storedPulls = new Map<number, { planId: number; pull: JourneyPull }>();
  for (const row of stored.rows) {
    const planId = Number(row.plan_id);
    const facts = byIssue.get(issueOfPlan.get(planId)!)!;
    for (const build of Array.isArray(row.builds) ? row.builds : []) {
      if (read.has(build.start)) continue;
      const at = new Date(build.at);
      facts.builds.push({ id: build.start, issue: facts.plans[0]!.issue, account: build.account, login: build.login, by: build.login, at, outcome: build.outcome === "given_back" ? "failed" : build.outcome, reason: build.reason, givenBackAt: build.outcome === "given_back" ? at : null, session: null });
      facts.tied.set(build.start, planId);
    }
    for (const pull of Array.isArray(row.pulls) ? row.pulls : []) storedPulls.set(pull.number, { planId, pull });
  }

  // Pull requests that may be on these issues: the body names one, the head branch is a build's, or a journey holds it.
  const branches = [...new Set(starts.rows.flatMap((row) => row.branches ?? []))];
  const pulls = await db.query<{ number: number; state: string; draft: boolean; merged_at: Stamp | null; created_at: Stamp; body: string | null; closes: unknown; head_ref: string | null }>(
    "select i.number, i.state, i.draft, i.merged_at, i.created_at, i.body, i.closes, p.head_ref from console.github_items i " +
      "left join console.github_pulls p on p.number = i.number where i.is_pull and (" +
      "exists (select 1 from jsonb_array_elements_text(i.closes) c where c::int = any($1::int[])) " +
      "or i.body ilike any($2::text[]) or p.head_ref = any($3::text[]) or i.number = any($4::int[]))",
    [issues, issues.map((issue) => `%part of%#${issue}%`), branches, [...storedPulls.keys()]],
  );
  for (const row of pulls.rows) {
    const closes = Array.isArray(row.closes) ? (row.closes as unknown[]).map(Number) : [];
    const record: PullRecord = { number: row.number, state: row.state, draft: row.draft, mergedAt: maybe(row.merged_at), createdAt: date(row.created_at), body: row.body, closes, headRef: row.head_ref };
    const held = storedPulls.get(row.number);
    if (held) {
      // A tie already held keeps its plan and how; the copy says where the pull request stands now.
      byIssue.get(issueOfPlan.get(held.planId)!)!.kept.push({ planId: held.planId, pull: record, how: held.pull.how });
      storedPulls.delete(row.number);
      continue;
    }
    // Every issue this one may belong to reads it; journeysOf keeps it only where it is placed.
    for (const [issue, facts] of byIssue) {
      const named = closes.includes(issue) || partOf(row.body).includes(issue);
      const branched = Boolean(row.head_ref) && facts.builds.some((build) => build.session?.branches.includes(row.head_ref!) ?? false);
      if (named || branched) facts.pulls.push(record);
    }
  }
  // A held pull request the copy does not have (a restored console before it reads GitHub again) stays as it was last read.
  for (const { planId, pull } of storedPulls.values()) {
    const merged = pull.merged ? new Date(pull.merged) : null;
    const record: PullRecord = { number: pull.number, state: pull.state === "open" || pull.state === "draft" ? "open" : "closed", draft: pull.state === "draft", mergedAt: merged, createdAt: new Date(pull.opened), body: null, closes: [], headRef: null };
    byIssue.get(issueOfPlan.get(planId)!)!.kept.push({ planId, pull: record, how: pull.how });
  }
  return byIssue;
}

// ── Keeping the table ────────────────────────────────────────────────────────

/**
 * Works the journeys out again for the plans on `issues`, or on every issue
 * with a plan when left out, and writes the rows that changed. Returns how
 * many rows were written; a second run over unchanged records writes none.
 */
export async function refreshJourneys(db: Db, options: { issues?: readonly number[]; now?: Date } = {}): Promise<number> {
  const now = options.now ?? new Date();
  const { flagHours } = await stallSettings(db);
  const issues = options.issues
    ? [...new Set(options.issues)]
    : (await db.query<{ issue: number }>("select distinct issue from console.agent_plans")).rows.map((row) => row.issue);
  let written = 0;
  // A few dozen issues at a time keeps each read small.
  for (let at = 0; at < issues.length; at += 50) {
    const facts = await readFacts(db, issues.slice(at, at + 50));
    for (const one of facts.values()) {
      for (const journey of journeysOf(one, now, flagHours)) {
        const { rows } = await db.query(
          "insert into console.plan_journeys (plan_id, issue, stage, end_reason, approved_at, approved_by, builds, pulls, opened_at, merged_at, follows, superseded_by, worked_out_at) " +
            "values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11, $12, $13) " +
            "on conflict (plan_id) do update set issue = excluded.issue, stage = excluded.stage, end_reason = excluded.end_reason, approved_at = excluded.approved_at, " +
            "approved_by = excluded.approved_by, builds = excluded.builds, pulls = excluded.pulls, opened_at = excluded.opened_at, merged_at = excluded.merged_at, " +
            "follows = excluded.follows, superseded_by = excluded.superseded_by, worked_out_at = excluded.worked_out_at " +
            "where (plan_journeys.issue, plan_journeys.stage, plan_journeys.end_reason, plan_journeys.approved_at, plan_journeys.approved_by, plan_journeys.builds, " +
            "plan_journeys.pulls, plan_journeys.opened_at, plan_journeys.merged_at, plan_journeys.follows, plan_journeys.superseded_by) is distinct from " +
            "(excluded.issue, excluded.stage, excluded.end_reason, excluded.approved_at, excluded.approved_by, excluded.builds, excluded.pulls, excluded.opened_at, " +
            "excluded.merged_at, excluded.follows, excluded.superseded_by) returning plan_id",
          [
            journey.planId,
            journey.issue,
            journey.stage,
            journey.end,
            journey.approvedAt,
            journey.approvedBy,
            JSON.stringify(journey.builds),
            JSON.stringify(journey.pulls),
            journey.openedAt,
            journey.mergedAt,
            journey.follows,
            journey.supersededBy,
            now,
          ],
        );
        written += rows.length;
      }
    }
  }
  return written;
}

/**
 * The issues whose journeys can still change: one not merged and with no
 * end, or on an issue still open (a build that comes back can still open a
 * pull request), and any plan with no journey yet.
 */
export async function issuesToRefresh(db: Db): Promise<number[]> {
  const { rows } = await db.query<{ issue: number }>(
    "select distinct p.issue from console.agent_plans p left join console.plan_journeys j on j.plan_id = p.id left join console.github_items i on i.number = p.issue " +
      "where j.plan_id is null or (j.end_reason is null and j.stage <> 'merged') or i.state is distinct from 'closed'",
  );
  return rows.map((row) => row.issue);
}

/** At boot: when any plan has no journey, every journey is worked out, back to the first plan. Returns how many rows were written. */
export async function backfillJourneys(db: Db, now?: Date): Promise<number> {
  const { rows } = await db.query("select 1 from console.agent_plans p where not exists (select 1 from console.plan_journeys j where j.plan_id = p.id) limit 1");
  return rows.length ? refreshJourneys(db, { now }) : 0;
}

// ── Reading journeys ─────────────────────────────────────────────────────────

/** A journey as a read gives it: what the table holds, and its one word. */
export interface JourneyRow extends Journey {
  postedAt: Date;
  word: string;
  workedOutAt: Date;
}

type Row = {
  plan_id: Id;
  posted_at: Stamp;
  issue: number;
  stage: string;
  end_reason: string | null;
  approved_at: Stamp | null;
  approved_by: string | null;
  builds: JourneyBuild[];
  pulls: JourneyPull[];
  opened_at: Stamp | null;
  merged_at: Stamp | null;
  follows: Id | null;
  superseded_by: Id | null;
  worked_out_at: Stamp;
};

/** A journey's columns and its plan's post time, over `console.plan_journeys j join console.agent_plans p`. */
const COLUMNS =
  "j.plan_id, p.posted_at, j.issue, j.stage, j.end_reason, j.approved_at, j.approved_by, j.builds, j.pulls, j.opened_at, j.merged_at, j.follows, j.superseded_by, j.worked_out_at";
const FROM = "console.plan_journeys j join console.agent_plans p on p.id = j.plan_id";

function rowOf(row: Row): JourneyRow {
  const stage = (JOURNEY_STAGES as readonly string[]).includes(row.stage) ? (row.stage as JourneyStage) : "waiting_for_yes";
  const end = row.end_reason && (JOURNEY_ENDS as readonly string[]).includes(row.end_reason) ? (row.end_reason as JourneyEnd) : null;
  return {
    planId: Number(row.plan_id),
    postedAt: date(row.posted_at),
    issue: row.issue,
    stage,
    end,
    word: journeyWord({ stage, end }),
    approvedAt: maybe(row.approved_at),
    approvedBy: row.approved_by,
    builds: Array.isArray(row.builds) ? row.builds : [],
    pulls: Array.isArray(row.pulls) ? row.pulls : [],
    openedAt: maybe(row.opened_at),
    mergedAt: maybe(row.merged_at),
    follows: row.follows === null ? null : Number(row.follows),
    supersededBy: row.superseded_by === null ? null : Number(row.superseded_by),
    workedOutAt: date(row.worked_out_at),
  };
}

/** The journeys of the plans on `issues`, oldest plan first: step 3's JSON reads and step 11's funnel read this. */
export async function journeysFor(db: Db, issues: readonly number[]): Promise<JourneyRow[]> {
  const { rows } = await db.query<Row>(`select ${COLUMNS} from ${FROM} where j.issue = any($1::int[]) order by j.plan_id`, [[...issues]]);
  return rows.map(rowOf);
}

/** One plan's journey, or null before it was worked out. */
export async function journeyOfPlan(db: Db, plan: number): Promise<JourneyRow | null> {
  const { rows } = await db.query<Row>(`select ${COLUMNS} from ${FROM} where j.plan_id = $1`, [plan]);
  return rows[0] ? rowOf(rows[0]) : null;
}

/** A journey with who posted its plan: the account (person and name) the Metrics page counts it under, with its builds' accounts. */
export interface PostedJourney extends JourneyRow {
  postedBy: string;
  /** The poster's GitHub login: two people's connections may share a name (#7377). */
  postedLogin: string;
}

type PostedRow = Row & { by_label: string; by_login: string };
const postedOf = (row: PostedRow): PostedJourney => ({ ...rowOf(row), postedBy: row.by_label, postedLogin: row.by_login });

/**
 * Every journey whose plan was posted from `from` to `to`, oldest first: the
 * Metrics page (metrics.ts) counts each one once. Bounded by the plan's
 * post time, which has no index of its own (only with its issue, and for
 * waiting plans), so this reads the plans table through: a few hundred rows.
 */
export async function journeysPosted(db: Db, from: Date, to: Date): Promise<PostedJourney[]> {
  const { rows } = await db.query<PostedRow>(
    `select ${COLUMNS}, p.by_label, p.by_login from ${FROM} where p.posted_at >= $1 and p.posted_at <= $2 order by p.posted_at, j.plan_id`,
    [from, to],
  );
  return rows.map(postedOf);
}

/** Every journey that merged from `from` to `to`, oldest merge first, whenever its plan was posted: Metrics' merge counts. */
export async function journeysMerged(db: Db, from: Date, to: Date): Promise<PostedJourney[]> {
  const { rows } = await db.query<PostedRow>(
    `select ${COLUMNS}, p.by_label, p.by_login from ${FROM} where j.merged_at >= $1 and j.merged_at <= $2 order by j.merged_at, j.plan_id`,
    [from, to],
  );
  return rows.map(postedOf);
}

/** The most `listJourneys` answers. */
export const JOURNEYS_MOST = 200;

/**
 * Journeys by stage, by end, and posted since a time, newest plan first.
 * `end: "none"` keeps the ones that have not stopped.
 */
export async function listJourneys(db: Db, filter: { stage?: JourneyStage; end?: JourneyEnd | "none"; since?: Date } = {}): Promise<JourneyRow[]> {
  const { rows } = await db.query<Row>(
    `select ${COLUMNS} from ${FROM} ` +
      "where ($1::text is null or j.stage = $1) and ($2::text is null or ($2 = 'none' and j.end_reason is null) or j.end_reason = $2) and ($3::timestamptz is null or p.posted_at >= $3) " +
      `order by p.posted_at desc, j.plan_id desc limit ${JOURNEYS_MOST}`,
    [filter.stage ?? null, filter.end ?? null, filter.since ?? null],
  );
  return rows.map(rowOf);
}

/** A journey as a tool answers it. */
export function journeyAnswer(journey: JourneyRow) {
  return {
    plan: journey.planId,
    issue: journey.issue,
    posted: journey.postedAt.toISOString(),
    stage: journey.stage,
    end: journey.end,
    word: journey.word,
    approved: journey.approvedAt ? { at: journey.approvedAt.toISOString(), by: journey.approvedBy } : null,
    builds: journey.builds,
    pulls: journey.pulls,
    opened: journey.openedAt?.toISOString() ?? null,
    merged: journey.mergedAt?.toISOString() ?? null,
    follows: journey.follows,
    superseded_by: journey.supersededBy,
  };
}

// ── Keeping it current ───────────────────────────────────────────────────────

/** What a change has to name for the journeys it touches to be worked out again. */
const TOUCHES: readonly Area[] = ["plans", "cards", "agents", "pulls"];

/**
 * Keeps the journeys current while the console runs: a change that names
 * plans, cards, agents or pull requests (changes.ts) reworks its issue's
 * journeys a few seconds later, several changes at once together; a plan or
 * card change that names no issue reworks every journey that can still
 * change. `sweep` does that too, for the five-minute pass that catches what
 * no change carried. Whenever a pass writes a journey it announces
 * "journeys", which it does not itself listen to.
 */
export function keepJourneys({ db, live, log, waitMs = 5_000 }: { db: Db; live: Live; log: (line: string) => void; waitMs?: number }) {
  const issues = new Set<number>();
  let everyOpen = false;
  let timer: NodeJS.Timeout | null = null;
  let running: Promise<void> | null = null;

  const run = async () => {
    const asked = [...issues];
    const open = everyOpen;
    issues.clear();
    everyOpen = false;
    try {
      const list = open ? [...new Set([...asked, ...(await issuesToRefresh(db))])] : asked;
      // A journey written is announced on its own: a plan, card or pull request change reaches it seconds later, and what
      // reads journeys (the Metrics funnel) would otherwise have read them before they moved. Nothing here hears it back.
      if (list.length && (await refreshJourneys(db, { issues: list })) > 0) announce(live, ["journeys"]);
    } catch (error) {
      log(JSON.stringify({ event: "journeys_failed", reason: error instanceof Error ? error.message : String(error) }));
    }
  };
  const flush = async () => {
    timer = null;
    // One pass at a time: what arrives during a pass waits for the next.
    while (running) await running;
    running = run().finally(() => (running = null));
    await running;
  };
  const later = () => {
    timer ??= setTimeout(() => void flush(), waitMs);
    timer.unref?.();
  };
  const stopHearing = onAnnounce(live, (change) => {
    if (!change.areas.some((area) => TOUCHES.includes(area))) return;
    if (change.issue) issues.add(change.issue);
    // With no issue named: a plan or card changed somewhere (a give-back, the queue's pass). A check-in's "agents" and
    // the copy of GitHub's "pulls" arrive with every call and every delivery, so those wait for the five-minute sweep.
    else if (change.areas.includes("plans") || change.areas.includes("cards")) everyOpen = true;
    else return;
    later();
  });
  return {
    /** Reworks every journey that can still change, now. */
    sweep: async () => {
      everyOpen = true;
      await flush();
    },
    stop: () => {
      stopHearing();
      if (timer) clearTimeout(timer);
    },
  };
}
