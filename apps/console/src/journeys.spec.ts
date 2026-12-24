import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { announce, onAnnounce, type Change } from "./changes.js";
import type { Db } from "./db.js";
import { JOURNEY_END_WORD, JOURNEY_ENDS, JOURNEY_STAGE_WORD, JOURNEY_STAGES, PLAN_WORD } from "./facts.js";
import { partOf } from "./github-copy.js";
import { backfillJourneys, issuesToRefresh, journeyOfPlan, journeysFor, keepJourneys, listJourneys, refreshJourneys, type JourneyRow } from "./journeys.js";
import { createLive } from "./live.js";
import { testDatabase } from "./testing/harness.js";

const NOW = new Date("2026-12-07T18:00:00Z");
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);

let db: Db;
let connection = 0;
let sessions = 0;
beforeEach(async () => {
  db = await testDatabase();
  const { rows } = await db.query<{ id: number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id) values (1, 'pdcarlson', 'Frapp Devs Admin', 'client') returning id",
  );
  connection = Number(rows[0]!.id);
});
afterEach(async () => {
  await db.close();
});

// ── Records, as the console writes them ─────────────────────────────────────

async function plan(issue: number, posted: Date, over: { state?: string; decidedBy?: string; decidedAt?: Date } = {}): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    "insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, posted_at, state, decided_by_login, decided_at) values ($1, 'The plan.', 1, 'pdcarlson', 'Frapp Devs Admin', $2, $3, $4, $5) returning id",
    [issue, posted, over.state ?? "waiting", over.decidedBy ?? null, over.decidedAt ?? null],
  );
  return Number(rows[0]!.id);
}

/** A build start, and the session that took it when `session` is given. */
async function build(
  issue: number,
  at: Date,
  over: { account?: string; outcome?: string; reason?: string; givenBackAt?: Date; plan?: number; session?: { branch?: string; state?: string; lastSeen?: Date } } = {},
): Promise<number> {
  let bound: string | null = null;
  if (over.session) {
    bound = `s${++sessions}`;
    await db.query("insert into console.agent_sessions (id, connection_id, started_at, last_seen_at, working_on, branch, state) values ($1, $2, $3, $4, $5, $6, $7)", [
      bound,
      connection,
      at,
      over.session.lastSeen ?? hoursAgo(0.1),
      issue,
      over.session.branch ?? null,
      over.session.state ?? "working",
    ]);
  }
  const { rows } = await db.query<{ id: number }>(
    "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, reason, created_at, given_back_at, bound_session) " +
      "values (1, 'pdcarlson', $1, 'build', $2, 1, 'pdcarlson', $3, $4, $5, $6, $7) returning id",
    [over.account ?? "Frapp Devs Admin", issue, over.outcome ?? "started", over.reason ?? null, at, over.givenBackAt ?? null, bound],
  );
  const id = Number(rows[0]!.id);
  if (over.plan) await db.query("update console.agent_plans set state = 'built', build_start_id = $2 where id = $1", [over.plan, id]);
  return id;
}

async function queued(planId: number, issue: number, state: string, start: number | null = null, at: Date = hoursAgo(1)) {
  await db.query(
    "insert into console.agent_queue (kind, issue, plan_id, by_github_id, by_login, position, state, start_id, created_at) values ('build', $1, $2, 1, 'shawnatomklein-eng', 1, $3, $4, $5)",
    [issue, planId, state, start, at],
  );
}

const OPTIONS = JSON.stringify([
  { label: "Build it", effect: "Builds.", recommended: true, builds: true },
  { label: "Hold", effect: "Nothing.", recommended: false, builds: false },
]);

async function card(planId: number, issue: number, answer: number | null, at: Date = hoursAgo(2)) {
  await db.query(
    "insert into console.agent_cards (issue, by_github_id, by_login, by_label, plan_id, question, options, reason, state, answer_option, answered_by_login, answered_at) " +
      "values ($1, 1, 'pdcarlson', 'Frapp Devs Admin', $2, 'Build it?', $3::jsonb, 'Why.', $4, $5, $6, $7)",
    [issue, planId, OPTIONS, answer === null ? "open" : "answered", answer, answer === null ? null : "pdcarlson", answer === null ? null : at],
  );
}

async function pull(number: number, opened: Date, over: { body?: string; merged?: Date; closed?: boolean; head?: string; draft?: boolean } = {}) {
  const fixes = [...(over.body ?? "").matchAll(/\bfixes\s+#(\d+)/gi)].map((match) => Number(match[1]));
  await db.query(
    "insert into console.github_items (number, is_pull, title, state, draft, merged_at, body, closes, created_at, updated_at) values ($1, true, 'A pull request', $2, $3, $4, $5, $6::jsonb, $7, $7)",
    [number, over.merged || over.closed ? "closed" : "open", over.draft ?? false, over.merged ?? null, over.body ?? null, JSON.stringify(fixes), opened],
  );
  if (over.head) {
    await db.query("insert into console.github_pulls (number, head_sha, head_ref, base_ref, item_updated_at, read_at) values ($1, 'abc', $2, 'main', $3, $3)", [number, over.head, opened]);
  }
}

async function journey(planId: number): Promise<JourneyRow> {
  const found = await journeyOfPlan(db, planId);
  if (!found) throw new Error(`plan ${planId} has no journey`);
  return found;
}

const refresh = (issues?: number[]) => refreshJourneys(db, { issues, now: NOW });

// ── The rule ─────────────────────────────────────────────────────────────────

describe("a plan's journey", () => {
  it("has a word for every stage and end, from the glossary", () => {
    expect(Object.keys(JOURNEY_STAGE_WORD)).toEqual([...JOURNEY_STAGES]);
    expect(Object.keys(JOURNEY_END_WORD)).toEqual([...JOURNEY_ENDS]);
    expect(JOURNEY_STAGE_WORD.waiting_for_yes).toBe(PLAN_WORD.waiting);
  });

  it("waits for a yes, then stands in line once a person says yes", async () => {
    const waits = await plan(1, hoursAgo(5));
    await card(waits, 1, null);
    const inLine = await plan(2, hoursAgo(5));
    await card(inLine, 2, 0);
    await queued(inLine, 2, "waiting");
    await refresh([1, 2]);
    expect(await journey(waits)).toMatchObject({ stage: "waiting_for_yes", end: null, word: "Waiting for a yes", approvedAt: null });
    expect(await journey(inLine)).toMatchObject({ stage: "in_line", end: null, approvedBy: "pdcarlson", word: "Build in line" });
  });

  it("ends held while its build is held in the queue, and refused when its card was answered with no build", async () => {
    const held = await plan(1, hoursAgo(5));
    await queued(held, 1, "held");
    const refused = await plan(2, hoursAgo(5));
    await card(refused, 2, 1);
    await refresh([1, 2]);
    expect(await journey(held)).toMatchObject({ stage: "in_line", end: "held", word: "Held" });
    expect(await journey(refused)).toMatchObject({ stage: "waiting_for_yes", end: "refused", word: "Refused", approvedAt: null });
  });

  it("is building while its build's session works, and has a pull request open once one says Fixes", async () => {
    const building = await plan(1, hoursAgo(5));
    await build(1, hoursAgo(4), { plan: building, session: { branch: "claude/one" } });
    const open = await plan(2, hoursAgo(5));
    await build(2, hoursAgo(4), { plan: open, session: { branch: "claude/two" } });
    await pull(102, hoursAgo(2), { body: "Fixes #2" });
    await refresh([1, 2]);
    expect(await journey(building)).toMatchObject({ stage: "building", end: null, builds: [expect.objectContaining({ outcome: "started", account: "Frapp Devs Admin" })] });
    expect(await journey(open)).toMatchObject({ stage: "pull_open", end: null, pulls: [expect.objectContaining({ number: 102, how: "fixes", state: "open" })] });
  });

  it("merges in one journey when the build ran in one account and the pull request came from another", async () => {
    const id = await plan(1, hoursAgo(10));
    await card(id, 1, 0, hoursAgo(9));
    const start = await build(1, hoursAgo(8), { account: "Burner", plan: id, session: { branch: "claude/a", state: "done" } });
    await queued(id, 1, "started", start, hoursAgo(9));
    // Opened by a session in another account, on another branch: Fixes ties it.
    await pull(201, hoursAgo(6), { body: "Fixes #1", merged: hoursAgo(1) });
    await refresh([1]);
    const found = await journey(id);
    expect(found).toMatchObject({ stage: "merged", end: null, approvedBy: "pdcarlson", word: "Merged" });
    expect(found.approvedAt).toEqual(hoursAgo(9));
    expect(found.mergedAt).toEqual(hoursAgo(1));
    expect(found.builds).toHaveLength(1);
    expect(await journeysFor(db, [1])).toHaveLength(1);
  });

  it("keeps a rebuild after a dead account in the same journey, with both builds", async () => {
    const id = await plan(1, hoursAgo(10));
    const dead = await build(1, hoursAgo(8), { account: "Burner", outcome: "failed", reason: "never_picked_up", givenBackAt: hoursAgo(7.5) });
    await queued(id, 1, "removed", dead, hoursAgo(9));
    const again = await build(1, hoursAgo(7), { account: "Frapp Devs Admin", plan: id, session: { branch: "claude/b" } });
    await queued(id, 1, "started", again, hoursAgo(7.2));
    await pull(301, hoursAgo(3), { body: "Fixes #1", merged: hoursAgo(1) });
    await refresh([1]);
    const found = await journey(id);
    expect(found.stage).toBe("merged");
    expect(found.builds.map((one) => [one.account, one.outcome])).toEqual([
      ["Burner", "given_back"],
      ["Frapp Devs Admin", "started"],
    ]);
    expect(await journeysFor(db, [1])).toHaveLength(1);
  });

  it("ends not picked up when its build was given back and none began since", async () => {
    const id = await plan(1, hoursAgo(10));
    await build(1, hoursAgo(8), { outcome: "failed", reason: "never_picked_up", givenBackAt: hoursAgo(7.5), plan: id });
    await refresh([1]);
    expect(await journey(id)).toMatchObject({ stage: "in_line", end: "never_picked_up", word: "Not picked up" });
  });

  it("ends without a pull request when the build is done, went quiet past the flag time, or failed to start", async () => {
    const done = await plan(1, hoursAgo(10));
    await build(1, hoursAgo(8), { plan: done, session: { state: "done", lastSeen: hoursAgo(5) } });
    const quiet = await plan(2, hoursAgo(10));
    await build(2, hoursAgo(8), { plan: quiet, session: { state: "working", lastSeen: hoursAgo(4) } });
    const failed = await plan(3, hoursAgo(10));
    // A start Anthropic refused, from before the queue: the plan was never built, and the window ties it.
    await build(3, hoursAgo(8), { outcome: "failed", reason: "http_500" });
    await refresh([1, 2, 3]);
    for (const id of [done, quiet, failed]) expect(await journey(id)).toMatchObject({ stage: "building", end: "ended_without_pull", word: "Ended without a pull request" });
  });

  it("moves back to a pull request open when a quiet build comes back and opens one", async () => {
    const id = await plan(1, hoursAgo(10));
    await build(1, hoursAgo(8), { plan: id, session: { branch: "claude/late", lastSeen: hoursAgo(4) } });
    await refresh([1]);
    expect((await journey(id)).end).toBe("ended_without_pull");
    await pull(401, hoursAgo(0.5), { body: "Fixes #1" });
    await refresh([1]);
    expect(await journey(id)).toMatchObject({ stage: "pull_open", end: null });
  });

  it("finds a Part of pull request, and a stacked one by its build's branch", async () => {
    const partly = await plan(1, hoursAgo(10));
    await build(1, hoursAgo(8), { plan: partly, session: { branch: "claude/part", state: "done" } });
    await pull(501, hoursAgo(6), { body: "Part of #1. Step two follows.", merged: hoursAgo(2) });
    const stacked = await plan(2, hoursAgo(10));
    await build(2, hoursAgo(8), { plan: stacked, session: { branch: "claude/stacked", state: "waiting_for_review" } });
    // A stacked pull request names only the one below it.
    await pull(502, hoursAgo(5), { body: "Stacked on #501", head: "claude/stacked" });
    await refresh([1, 2]);
    expect(await journey(partly)).toMatchObject({ stage: "merged", pulls: [expect.objectContaining({ number: 501, how: "part_of" })] });
    expect(await journey(stacked)).toMatchObject({ stage: "pull_open", pulls: [expect.objectContaining({ number: 502, how: "branch" })] });
    expect(partOf("Part of #12, and part of #12 again; not #13")).toEqual([12]);
  });

  it("ends a plan replaced by a re-plan, and links the two both ways", async () => {
    const first = await plan(1, hoursAgo(10), { state: "replaced", decidedAt: hoursAgo(5) });
    const second = await plan(1, hoursAgo(5));
    // A pull request opened after the re-plan belongs to the new plan.
    await pull(601, hoursAgo(2), { body: "Fixes #1" });
    await refresh([1]);
    expect(await journey(first)).toMatchObject({ end: "replaced", supersededBy: second, follows: null, word: "Superseded by a re-plan", approvedAt: null, pulls: [] });
    expect(await journey(second)).toMatchObject({ stage: "pull_open", follows: first, supersededBy: null });
  });

  it("ties a build made before the queue to the plan whose window holds it", async () => {
    const first = await plan(1, hoursAgo(10), { state: "replaced" });
    const second = await plan(1, hoursAgo(5));
    await build(1, hoursAgo(9), { outcome: "started", session: { state: "done", lastSeen: hoursAgo(8) } });
    await build(1, hoursAgo(4), { session: { branch: "claude/new" } });
    await refresh([1]);
    expect((await journey(first)).builds).toHaveLength(1);
    expect(await journey(second)).toMatchObject({ stage: "building", builds: [expect.objectContaining({ outcome: "started" })] });
    // The build itself was the yes.
    expect((await journey(second)).approvedAt).toEqual(hoursAgo(4));
  });

  it("keeps a build that waits on a person going, and reads the owner's flag time", async () => {
    const blocked = await plan(1, hoursAgo(10));
    await build(1, hoursAgo(8), { plan: blocked, session: { state: "blocked", lastSeen: hoursAgo(6) } });
    const quiet = await plan(2, hoursAgo(10));
    await build(2, hoursAgo(8), { plan: quiet, session: { state: "working", lastSeen: hoursAgo(4) } });
    await db.query("insert into console.settings (key, value, set_at) values ('stall_flag_hours', to_jsonb(8), now())");
    await refresh([1, 2]);
    expect(await journey(blocked)).toMatchObject({ stage: "building", end: null });
    // Four hours quiet is under the owner's eight.
    expect(await journey(quiet)).toMatchObject({ stage: "building", end: null });
  });

  it("waits for a yes again when its start failed and the queue asked for the yes again", async () => {
    const id = await plan(1, hoursAgo(10));
    await card(id, 1, null);
    await build(1, hoursAgo(8), { outcome: "failed", reason: "http_429" });
    await queued(id, 1, "needs_yes", null, hoursAgo(9));
    await refresh([1]);
    expect(await journey(id)).toMatchObject({ stage: "waiting_for_yes", end: null, approvedAt: null });
  });

  it("ends refused when its build row left the line before it started, and without a pull request when its only one closed unmerged", async () => {
    const removed = await plan(1, hoursAgo(10));
    await card(removed, 1, 0, hoursAgo(9));
    await queued(removed, 1, "removed", null, hoursAgo(9));
    const closed = await plan(2, hoursAgo(10));
    await pull(801, hoursAgo(5), { body: "Fixes #2", closed: true });
    await refresh([1, 2]);
    expect(await journey(removed)).toMatchObject({ stage: "in_line", end: "refused" });
    expect(await journey(closed)).toMatchObject({ stage: "pull_open", end: "ended_without_pull", pulls: [expect.objectContaining({ number: 801, state: "closed" })] });
  });

  it("reads Part of over Fixes for the same issue, as close-on-merge does", async () => {
    const id = await plan(1, hoursAgo(10));
    await pull(802, hoursAgo(5), { body: "Fixes #1\n\nPart of #1: step two follows." });
    await refresh([1]);
    expect((await journey(id)).pulls).toEqual([expect.objectContaining({ number: 802, how: "part_of" })]);
  });

  it("keeps the builds and pull requests it found once their sessions, starts and copy are gone", async () => {
    const id = await plan(1, hoursAgo(10));
    await build(1, hoursAgo(8), { plan: id, session: { branch: "claude/stacked", state: "done" } });
    await pull(901, hoursAgo(6), { body: "Stacked on #900", head: "claude/stacked", merged: hoursAgo(2) });
    await refresh([1]);
    const before = await journey(id);
    expect(before).toMatchObject({ stage: "merged", pulls: [expect.objectContaining({ how: "branch" })] });
    // Sessions and starts pruned after 180 days, and a restored console before it reads GitHub again.
    await db.query("delete from console.agent_sessions");
    await db.query("delete from console.agent_starts");
    await db.query("delete from console.github_pulls");
    await db.query("delete from console.github_items");
    expect(await refresh([1])).toBe(0);
    expect(await journey(id)).toEqual(before);
  });

  it("ends not picked up from the records a real give-back leaves: plan waiting again, row asking for a yes, card open", async () => {
    const id = await plan(1, hoursAgo(10));
    await card(id, 1, null);
    // starts.ts giveBack: the plan's build_start_id is cleared, and the row asks for a yes again with no start.
    await build(1, hoursAgo(8), { outcome: "failed", reason: "never_picked_up", givenBackAt: hoursAgo(7.5) });
    await queued(id, 1, "needs_yes", null, hoursAgo(9));
    await refresh([1]);
    expect(await journey(id)).toMatchObject({ end: "never_picked_up", builds: [expect.objectContaining({ outcome: "given_back" })] });
    // A new yes puts it back in line.
    await queued(id, 1, "waiting", null, hoursAgo(1));
    await refresh([1]);
    expect(await journey(id)).toMatchObject({ stage: "in_line", end: null });
  });

  it("ties a build to its plan by build_start_id or its queue row, even outside the plan's window", async () => {
    const first = await plan(1, hoursAgo(10), { state: "replaced" });
    const second = await plan(1, hoursAgo(5));
    // Made in the first plan's window, but the yes was to the second.
    const byPlan = await build(1, hoursAgo(6), { plan: second });
    const byRow = await build(1, hoursAgo(7), {});
    await queued(second, 1, "started", byRow, hoursAgo(7));
    await refresh([1]);
    expect((await journey(first)).builds).toEqual([]);
    expect((await journey(second)).builds.map((one) => one.start)).toEqual([byRow, byPlan]);
  });

  it("finds a build's session by the Claude session its link names, when it never called get_start", async () => {
    const id = await plan(1, hoursAgo(10));
    const start = await build(1, hoursAgo(8), { plan: id });
    await db.query("update console.agent_starts set session_id = 'session_01Abc' where id = $1", [start]);
    await db.query(
      "insert into console.agent_sessions (id, connection_id, started_at, last_seen_at, working_on, branch, state, session_link) values ('linked', $1, $2, $3, 1, 'claude/linked', 'working', 'https://claude.ai/code/session_01Abc')",
      [connection, hoursAgo(7.9), hoursAgo(0.1)],
    );
    await pull(1001, hoursAgo(1), { body: "Stacked on #1000", head: "claude/linked" });
    await refresh([1]);
    expect(await journey(id)).toMatchObject({ stage: "pull_open", pulls: [expect.objectContaining({ number: 1001, how: "branch" })] });
  });
});

// ── Writing and reading ──────────────────────────────────────────────────────

describe("the journeys table", () => {
  it("is backfilled once for every plan, and a second run writes nothing", async () => {
    const ids = [await plan(1, hoursAgo(30)), await plan(1, hoursAgo(20)), await plan(2, hoursAgo(10))];
    await build(2, hoursAgo(9), { plan: ids[2], session: { state: "done" } });
    expect(await backfillJourneys(db, NOW)).toBe(3);
    const { rows } = await db.query<{ plan_id: number }>("select plan_id from console.plan_journeys order by plan_id");
    expect(rows.map((row) => Number(row.plan_id))).toEqual(ids);
    expect(await backfillJourneys(db, NOW)).toBe(0);
    expect(await refresh()).toBe(0);
  });

  it("reproduces the 12-07 loss check: only the four plans whose builds left no pull request end without one", async () => {
    // #7035, #7049, #7026 and #6672: built, and no pull request came of it.
    const lost: number[] = [];
    for (const issue of [7035, 7049, 7026, 6672]) {
      const id = await plan(issue, hoursAgo(40));
      await card(id, issue, 0, hoursAgo(39));
      await build(issue, hoursAgo(38), { plan: id, session: { branch: `claude/lost-${issue}`, state: "working", lastSeen: hoursAgo(30) } });
      lost.push(id);
    }
    // Built plans whose pull requests the old funnel missed: one says only "Part of", one is stacked and names only the one below.
    const partly = await plan(7178, hoursAgo(40));
    await build(7178, hoursAgo(38), { plan: partly, session: { branch: "claude/journeys", state: "done" } });
    await pull(7300, hoursAgo(35), { body: "Part of #7178", merged: hoursAgo(20) });
    const stacked = await plan(7177, hoursAgo(40));
    await build(7177, hoursAgo(38), { plan: stacked, session: { branch: "claude/stack-top", state: "waiting_for_review", lastSeen: hoursAgo(30) } });
    await pull(7301, hoursAgo(34), { body: "Stacked on #7300", head: "claude/stack-top", merged: hoursAgo(10) });
    // And one built the plain way.
    const plain = await plan(7100, hoursAgo(40));
    await build(7100, hoursAgo(38), { plan: plain, session: { branch: "claude/plain", state: "done" } });
    await pull(7302, hoursAgo(33), { body: "Fixes #7100", merged: hoursAgo(8) });

    await backfillJourneys(db, NOW);
    const ended = await listJourneys(db, { end: "ended_without_pull" });
    expect(ended.map((one) => one.issue).sort()).toEqual([6672, 7026, 7035, 7049]);
    expect((await listJourneys(db, { stage: "merged" })).map((one) => one.issue).sort()).toEqual([7100, 7177, 7178]);
    expect(await listJourneys(db, { end: "none", since: hoursAgo(50) })).toHaveLength(3);
    expect(await listJourneys(db, { since: hoursAgo(1) })).toHaveLength(0);
  });

  it("names the issues whose journeys can still change: no journey yet, still going, or the issue still open", async () => {
    const merged = await plan(1, hoursAgo(10));
    await pull(701, hoursAgo(5), { body: "Fixes #1", merged: hoursAgo(1) });
    await db.query("insert into console.github_items (number, is_pull, title, state, created_at, updated_at) values (1, false, 'Done', 'closed', $1, $1)", [hoursAgo(20)]);
    await plan(2, hoursAgo(10));
    await refresh([1, 2]);
    expect(await journeyOfPlan(db, merged)).toMatchObject({ stage: "merged" });
    expect(await issuesToRefresh(db)).toEqual([2]);
    await plan(3, hoursAgo(1));
    expect((await issuesToRefresh(db)).sort()).toEqual([2, 3]);
  });

  it("is worked out again when a change names its issue, several changes together", async () => {
    const live = createLive();
    const heard: Change[] = [];
    onAnnounce(live, (change) => void heard.push(change));
    const keeper = keepJourneys({ db, live, log: () => {}, waitMs: 10 });
    try {
      const id = await plan(1, hoursAgo(1));
      announce(live, ["plans"], 1);
      announce(live, ["cards"], 1);
      // A check-in's "agents", and the copy's "pulls", with no issue rework nothing.
      announce(live, ["agents"]);
      announce(live, ["pulls", "health"]);
      await expect.poll(() => journeyOfPlan(db, id), { timeout: 2_000 }).toMatchObject({ stage: "waiting_for_yes" });
      await queued(id, 1, "waiting");
      // A pass that wrote a journey says so, for what reads journeys (Shipping); one that changed nothing is silent.
      expect(heard.filter((change) => change.areas.includes("journeys"))).toHaveLength(1);
      await keeper.sweep();
      expect((await journey(id)).stage).toBe("in_line");
      expect(heard.filter((change) => change.areas.includes("journeys"))).toHaveLength(2);
      await keeper.sweep();
      expect(heard.filter((change) => change.areas.includes("journeys"))).toHaveLength(2);
    } finally {
      keeper.stop();
    }
  });
});
