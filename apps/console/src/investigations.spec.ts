import type { ItemData, WorkData } from "../web/routes.js";
import { afterEach, describe, expect, it } from "vitest";
import { MODEL_ASK } from "./tools-hub.js";

import { createCards } from "./cards.js";
import { createQueue } from "./queue.js";
import type { Db } from "./db.js";
import { createActs } from "./github-act.js";
import { storeItems } from "./github-copy.js";
import { incidentFacts, investigateView, investigateViews, startInvestigation, type IncidentKey } from "./investigations.js";
import { nowLine } from "./issue-now.js";
import { findingHref } from "./http/pages.js";
import { createStarts, INCIDENT_BUILD_STEPS, NotStarted, notStartable, sealKey, START_STEPS, type Fire } from "./starts.js";
import { fakeGithub, issue, type Stored } from "./testing/fake-github.js";
import { OWNER, start, STRANGER, testDatabase, textOf, type Running } from "./testing/harness.js";
import type { ToolContext } from "./tool-kit.js";
import { toolNamed } from "./tools.js";

/**
 * "Investigate" on an incident (#7059): which incidents show the button, the
 * one start a press makes (no plan, no card), a second press that starts
 * nothing, the steps its agent reads, the narrow exception that lets only
 * that agent post a plan on an incident and only that plan be built, and
 * the button on Health and the incident's page. Anthropic is
 * never called: `fire` records what it was handed.
 */

const NOON = new Date("2026-12-06T17:00:00Z");
const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire";
const TOKEN_A = "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY = sealKey("a secret only the machine holds");
const minutesAgo = (minutes: number) => new Date(NOON.getTime() - minutes * 60_000);
const hoursAgo = (hours: number) => minutesAgo(hours * 60);
const SESSION_I = "i".repeat(43);

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const INCIDENT: IncidentKey = { number: 20, incident: true, open: true };

describe("which incidents show the button", () => {
  it("is every open incident with no investigation under way, no finding waiting and nobody live, and never another issue", () => {
    expect(investigateView(INCIDENT, undefined)).toEqual({ kind: "investigate" });
    expect(investigateView(INCIDENT, { investigating: { account: "Frapp Devs Admin", start: 3 }, finding: null, on: null })).toEqual({ kind: "investigating", account: "Frapp Devs Admin" });
    expect(investigateView(INCIDENT, { investigating: null, finding: { plan: 9, card: 4 }, on: null })).toEqual({ kind: "finding", plan: 9, card: 4 });
    // A finding posted is the end of the investigation, even while its session still checks in.
    expect(investigateView(INCIDENT, { investigating: { account: "A", start: 3 }, finding: { plan: 9, card: 4 }, on: null })).toEqual({ kind: "finding", plan: 9, card: 4 });
    expect(investigateView(INCIDENT, { investigating: null, finding: null, on: "Shawn's agent" })).toEqual({ kind: "on", words: "Shawn's agent is on it" });
    expect(investigateView({ ...INCIDENT, incident: false }, undefined)).toBeNull();
    expect(investigateView({ ...INCIDENT, open: false }, undefined)).toBeNull();
  });

  it("lets only an investigation, or a build, through notStartable on an incident, and no investigation on any other issue", () => {
    const incident = { number: 20, isPull: false, state: "triage", labels: ["incident"], byHand: false };
    const plain = { number: 21, isPull: false, state: "backlog", labels: [], byHand: false };
    expect(notStartable(incident)).toBe("#20 is a live alert, which stays with its owner. Investigate it instead.");
    expect(notStartable(incident, "plan")).toMatch(/live alert/);
    expect(notStartable(incident, "chore")).toMatch(/live alert/);
    expect(notStartable(incident, "investigate")).toBeNull();
    // A build is let through here, and `claim` allows it only on an investigation's plan.
    expect(notStartable(incident, "build")).toBeNull();
    expect(notStartable({ ...incident, state: "done" }, "investigate")).toBe("#20 is closed.");
    // The owner's holds still hold on an incident.
    expect(notStartable({ ...incident, labels: ["incident", "parked"] }, "build")).toBe("#20 is parked by its owner.");
    expect(notStartable({ ...incident, byHand: true }, "investigate")).toBe("#20 is a person's to do by hand.");
    expect(notStartable(plain, "investigate")).toBe("#21 is not an incident. Investigate is for an open incident.");
    expect(notStartable(plain, "plan")).toBeNull();
  });
});

// ── With the copy ────────────────────────────────────────────────────────────

const incidentItem = (number: number, over: Parameters<typeof issue>[1] = {}) => issue(number, { title: `Alert ${number}`, labelled: ["incident"], assignees: [{ login: OWNER.login }], ...over } as Parameters<typeof issue>[1]);

async function copied(items: Stored[]) {
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, items, NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  return db;
}

async function connection(db: Db, account: { id: number; login: string }, label: string): Promise<number> {
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, $3, 'frapp-console', 'Claude', $4) returning id",
    [account.id, account.login, label, NOON],
  );
  return Number(rows[0]?.id);
}

async function session(db: Db, connectionId: number, id: string, workingOn: number | null, { at = NOON, seen = undefined as Date | undefined, state = "working" } = {}) {
  await db.query(
    "insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, state, checked_in_at) values ($1, $2, 'claude', $3, $4, $5, $6, $4)",
    [id, connectionId, at, seen ?? at, workingOn, state],
  );
}

/** An investigate start already in the log, bound to `bound` when given. */
const investigation = (db: Db, issueNumber: number, at: Date, { outcome = "started", reason = null as string | null, bound = null as string | null } = {}) =>
  db.query(
    "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, reason, created_at, bound_session) values ($1, $2, 'Account A', 'investigate', $3, $1, $2, $4, $5, $6, $7)",
    [OWNER.id, OWNER.login, issueNumber, outcome, reason, at, bound],
  );

/** A plan posted on an issue by a session, with its card. */
async function plan(db: Db, issueNumber: number, bySession: string, at: Date): Promise<{ plan: number; card: number }> {
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, by_session, posted_at) values ($1, 'Root cause: x.', $2, $3, 'Account A', $4, $5) returning id",
    [issueNumber, OWNER.id, OWNER.login, bySession, at],
  );
  const id = Number(rows[0]?.id);
  const { rows: cards } = await db.query<{ id: string | number }>(
    "insert into console.agent_cards (issue, by_github_id, by_login, by_label, by_session, plan_id, question, options, reason, created_at) values ($1, $2, $3, 'Account A', $4, $5, 'Fix it?', $6::jsonb, 'Because.', $7) returning id",
    [issueNumber, OWNER.id, OWNER.login, bySession, id, JSON.stringify([{ label: "Code fix", effect: "Builds it.", recommended: true, builds: true }, { label: "Re-run", effect: "Nothing.", recommended: false, builds: false }]), at],
  );
  return { plan: id, card: Number(cards[0]?.id) };
}

/** Anthropic's answer to a fire: a `session_…` pair here, while production answers with `cse_…` ones (queue.spec.ts). */
function fakeFire(answer = { sessionId: "session_01", sessionUrl: "https://claude.ai/code/session_01" }) {
  const fired: { url: string; token: string; text: string }[] = [];
  const fire: Fire = (url, token, text) => {
    fired.push({ url, token, text });
    return Promise.resolve({ ok: true, ...answer });
  };
  return { fire, fired };
}

/** An account that can be started, whose task runs the current prompt (or an older one with `version` null). */
async function ready(db: Db, starts: ReturnType<typeof createStarts>, label: string, version: number | null = 1) {
  await starts.setAddress({ githubId: OWNER.id, login: OWNER.login }, label, URL_A, TOKEN_A);
  await db.query("update console.agent_start_addresses set prompt_seen_at = $1, prompt_version = $2 where label = $3", [NOON, version, label]);
}

const keys = (...numbers: number[]) => numbers.map((number) => ({ number, incident: true, open: true }));

describe("who is on an incident", () => {
  it("reads an investigation on its way, one whose own session is live, a finding under 24 hours, an older one, and another agent", async () => {
    const db = await copied([20, 21, 22, 23, 24, 25].map((number) => incidentItem(number)));
    const a = await connection(db, OWNER, "Account A");
    // #20: nothing. #21: an investigation started two minutes ago, not checked in.
    await investigation(db, 21, minutesAgo(2));
    // #22: started 30 minutes ago, and its own session is still live on it.
    await investigation(db, 22, minutesAgo(30), { bound: SESSION_I });
    await session(db, a, SESSION_I, 22, { at: minutesAgo(29), seen: minutesAgo(1) });
    // #23: its finding posted three hours ago waits for an answer. #24: one posted 25 hours ago no longer holds the button off.
    await investigation(db, 23, hoursAgo(4), { bound: "s".repeat(43) });
    const finding = await plan(db, 23, "s".repeat(43), hoursAgo(3));
    await investigation(db, 24, hoursAgo(26), { bound: "t".repeat(43) });
    await plan(db, 24, "t".repeat(43), hoursAgo(25));
    // #25: another agent is live on it. A plan another session posted is no finding.
    await session(db, a, "o".repeat(43), 25);
    await plan(db, 20, "o".repeat(43), hoursAgo(1));

    const views = await investigateViews(db, keys(20, 21, 22, 23, 24, 25), NOON);
    expect(Object.fromEntries(views)).toEqual({
      20: { kind: "investigate" },
      21: { kind: "investigating", account: "Account A" },
      22: { kind: "investigating", account: "Account A" },
      23: { kind: "finding", plan: finding.plan, card: finding.card },
      24: { kind: "investigate" },
      25: { kind: "on", words: "Account A's agent is on it" },
    });
    // The asking session is not its own conflict.
    expect((await incidentFacts(db, [25], NOON, "o".repeat(43))).has(25)).toBe(false);
  });

  it("stops reading Investigating once its start is past ten minutes with no live session of its own, and counts a build of its finding as on it", async () => {
    const db = await copied([incidentItem(20), incidentItem(21)]);
    const a = await connection(db, OWNER, "Account A");
    // #20: started 30 minutes ago, never bound, nobody live: the button is back.
    await investigation(db, 20, minutesAgo(30));
    // #21: investigated and bound, then a build session (another session) is live on it: that is "on it", not investigating.
    await investigation(db, 21, minutesAgo(40), { bound: SESSION_I });
    await session(db, a, "b".repeat(43), 21, { at: minutesAgo(5), seen: minutesAgo(1) });
    expect(Object.fromEntries(await investigateViews(db, keys(20, 21), NOON))).toEqual({
      20: { kind: "investigate" },
      21: { kind: "on", words: "Account A's agent is on it" },
    });
  });

  it("drops a finding once its card is answered, even with an option that builds nothing, and holds a parked or by-hand incident", async () => {
    const db = await copied([incidentItem(20), incidentItem(21, { labelled: ["incident", "parked"] } as Parameters<typeof issue>[1]), incidentItem(22, { labelled: ["incident", "human"] } as Parameters<typeof issue>[1])]);
    await investigation(db, 20, hoursAgo(2), { bound: SESSION_I });
    const found = await plan(db, 20, SESSION_I, hoursAgo(1));
    expect((await investigateViews(db, keys(20), NOON)).get(20)).toEqual({ kind: "finding", plan: found.plan, card: found.card });
    await db.query("update console.agent_cards set state = 'answered', answer_option = 1 where id = $1", [found.card]);
    expect((await investigateViews(db, keys(20), NOON)).get(20)).toEqual({ kind: "investigate" });
    expect((await investigateViews(db, keys(21, 22), NOON)).size).toBe(0);
  });

  it("counts an investigation Anthropic never answered but not one it refused", async () => {
    const db = await copied([incidentItem(20), incidentItem(21)]);
    await investigation(db, 20, minutesAgo(3), { outcome: "failed", reason: "http_401" });
    await investigation(db, 21, minutesAgo(3), { outcome: "failed", reason: "no_answer" });
    const live = await incidentFacts(db, [20, 21], NOON);
    expect(live.has(20)).toBe(false);
    expect(live.get(21)?.investigating).toMatchObject({ account: "Account A" });
  });
});

describe("a press", () => {
  it("records one investigate start, with no plan and no card, and a second press starts nothing", async () => {
    const db = await copied([incidentItem(20)]);
    const { fire, fired } = fakeFire();
    const starts = createStarts({ db, fire, key: () => KEY, now: () => NOON });
    await connection(db, OWNER, "Account A");
    await ready(db, starts, "Account A");

    const placed = await startInvestigation(db, createQueue({ db, starts, now: () => NOON }), 20, { githubId: OWNER.id, login: OWNER.login }, NOON);
    if (placed.state !== "started") throw new Error("It waited in line.");
    const started = placed.started;
    expect(started).toMatchObject({ kind: "investigate", issue: 20, account: "Account A" });
    expect(JSON.parse(fired[0]?.text ?? "{}")).toMatchObject({ kind: "investigate", issue: 20, plan: null, start: started.id });
    expect((await db.query("select kind, issue from console.agent_starts")).rows).toEqual([{ kind: "investigate", issue: 20 }]);
    expect((await db.query("select 1 from console.agent_plans")).rows).toHaveLength(0);
    expect((await db.query("select 1 from console.agent_cards")).rows).toHaveLength(0);

    // A second press is handed the investigation under way (#7182): no second agent.
    const again = await startInvestigation(db, createQueue({ db, starts, now: () => NOON }), 20, { githubId: OWNER.id, login: OWNER.login }, NOON);
    expect(again).toMatchObject({ state: "started", already: true });
    expect(fired).toHaveLength(1);
  });

  it("is refused for an issue that is not an incident, a closed one, one with a finding waiting, one an agent is live on, and an account on an older prompt", async () => {
    const db = await copied([issue(2), incidentItem(20, { state: "closed" } as Parameters<typeof issue>[1]), incidentItem(21), incidentItem(22), incidentItem(23)]);
    const starts = createStarts({ db, fire: fakeFire().fire, key: () => KEY, now: () => NOON });
    const a = await connection(db, OWNER, "Account A");
    await investigation(db, 21, hoursAgo(2), { bound: SESSION_I });
    await plan(db, 21, SESSION_I, hoursAgo(1));
    await session(db, a, "o".repeat(43), 22);
    await ready(db, starts, "Account A", null);
    const said = (number: number) =>
      startInvestigation(db, createQueue({ db, starts, now: () => NOON }), number, { githubId: OWNER.id, login: OWNER.login }, NOON).then(
        () => "started",
        (error: unknown) => (error instanceof NotStarted ? error.message : String(error)),
      );
    const before = (await db.query("select 1 from console.agent_starts")).rows.length;
    expect(await said(2)).toBe("#2 is not an incident. Investigate is for an open incident; any other issue starts with a plan.");
    expect(await said(20)).toBe("#20 is closed.");
    expect(await said(21)).toMatch(/^An investigation's finding waits for an answer on #21: plan \d+\.$/);
    expect(await said(22)).toBe("Account A's agent is on it: #22 is left to it.");
    // Its steps come only from get_start, so it goes only where the task runs the current prompt.
    expect(await said(23)).toMatch(/^No Claude account whose task runs the current prompt can be started\./);
    expect((await db.query("select 1 from console.agent_starts")).rows).toHaveLength(before);
  });
});

describe("the tools, and the exception for an incident", () => {
  async function desk(items: Stored[] = [incidentItem(20), issue(2)], answer?: Parameters<typeof fakeFire>[0]) {
    const db = await copied(items);
    const { fire, fired } = fakeFire(answer);
    const starts = createStarts({ db, fire, key: () => KEY, now: () => NOON });
    const connectionId = await connection(db, OWNER, "Account A");
    await ready(db, starts, "Account A");
    const acts = createActs({ db, app: fakeGithub(items).app, now: () => NOON });
    const queue = createQueue({ db, starts, now: () => NOON });
    const cards = createCards({ db, queue, now: () => NOON });
    const context = (sessionId: string, workingOn: number | null = null): ToolContext => ({
      db,
      caller: { githubId: OWNER.id, login: OWNER.login, connectionId, label: "Account A" },
      asker: { githubId: OWNER.id, login: OWNER.login, name: "Paul", agent: "Account A" },
      session: { id: sessionId, clientName: "claude", clientVersion: null, protocol: null, workingOn, branch: null, sessionLink: null, state: null },
      people: [],
      now: NOON,
      publicUrl: "https://console.example",
      acts,
      writing: () => Promise.resolve({ can: true, why: "" }),
      comments: () => Promise.resolve(null),
      commented: () => {},
      starts,
      queue,
      cards,
    });
    const run = async (name: string, sessionId: string, args: Record<string, unknown>, workingOn: number | null = null) =>
      (await toolNamed(name)?.run(context(sessionId, workingOn), args))?.result as Record<string, unknown>;
    const refused = (name: string, sessionId: string, args: Record<string, unknown>) =>
      run(name, sessionId, args).then(
        () => "ran",
        (error: unknown) => (error instanceof Error ? error.message : String(error)),
      );
    return { db, fired, run, refused, cards, starts };
  }

  const FINDING = {
    issue: 20,
    plan: "Root cause: the watchdog reads the wrong branch. Evidence: run 123, line 40.",
    question: "Which fix for #20?",
    options: [
      { label: "Fix the watchdog", effect: "Opens a pull request.", recommended: true, builds: true },
      { label: "Nothing: stale", effect: "Starts nothing.", builds: false },
    ],
    recommended_because: "The log shows it.",
  };

  it("investigate makes the same start as a press; get_start binds its session and hands it the steps; only that session posts a plan on the incident", async () => {
    const { db, fired, run, refused } = await desk();
    const answer = await run("investigate", "c".repeat(43), { issue: 20 });
    expect(answer).toMatchObject({ kind: "investigate", issue: 20, account: "Account A" });
    expect(fired).toHaveLength(1);
    expect(await run("investigate", "c".repeat(43), { issue: 20 })).toMatchObject({ already: true, status: "starting" });
    expect(fired).toHaveLength(1);
    expect(await refused("investigate", "c".repeat(43), { issue: 2 })).toMatch(/^#2 is not an incident/);

    // Before its session reads get_start, nobody may post a plan on the incident.
    expect(await refused("post_plan", SESSION_I, FINDING)).toBe("#20 is a live alert, which stays with its owner. Investigate it instead.");
    const steps = await run("get_start", SESSION_I, { start: answer.start, prompt_version: 1 });
    expect(steps).toEqual({ start: answer.start, kind: "investigate", steps: START_STEPS.investigate, issue: 20, channel: null, message: null, model: MODEL_ASK });
    const { rows } = await db.query<{ bound_session: string }>("select bound_session from console.agent_starts where id = $1", [answer.start]);
    expect(rows[0]?.bound_session).toBe(SESSION_I);
    // Another session cannot take the start, or post on the incident.
    expect(await refused("get_start", "z".repeat(43), { start: answer.start, prompt_version: 1 })).toMatch(/already taken by another session/);
    expect(await refused("post_plan", "z".repeat(43), FINDING)).toMatch(/live alert/);

    const posted = await run("post_plan", SESSION_I, FINDING);
    expect(posted).toMatchObject({ issue: 20, state: "waiting" });
    // Its row now reads Finding ready.
    expect(Object.fromEntries(await investigateViews(db, keys(20), NOON))).toEqual({ 20: { kind: "finding", plan: posted.plan, card: expect.any(Number) } });
  });

  it("binds the session Anthropic started when the start's id is cse_… and the agent's link is session_… (#7355)", async () => {
    const { db, run, refused } = await desk(undefined, { sessionId: "cse_7", sessionUrl: "https://claude.ai/code/cse_7" });
    const connectionId = Number((await db.query<{ id: string | number }>("select id from console.agent_connections limit 1")).rows[0]?.id);
    await session(db, connectionId, "c".repeat(43), null);
    await db.query("update console.agent_sessions set session_link = 'https://claude.ai/code/session_ASK' where id = $1", ["c".repeat(43)]);
    const answer = await run("investigate", "c".repeat(43), { issue: 20 });
    // The asking session still may not take it, nor may that Claude session after its MCP connection starts over.
    expect(await refused("get_start", "c".repeat(43), { start: answer.start, prompt_version: 1 })).toMatch(/asked for by this session/);
    await session(db, connectionId, "d".repeat(43), 20);
    await db.query("update console.agent_sessions set session_link = 'https://claude.ai/code/session_ASK' where id = $1", ["d".repeat(43)]);
    expect(await refused("get_start", "d".repeat(43), { start: answer.start, prompt_version: 1 })).toMatch(/asked for by this session/);
    // The agent checks in with its own link, which names no cse_… id, and then takes the start.
    await session(db, connectionId, SESSION_I, 20);
    await db.query("update console.agent_sessions set session_link = 'https://claude.ai/code/session_ABC' where id = $1", [SESSION_I]);
    const steps = await run("get_start", SESSION_I, { start: answer.start, prompt_version: 1 });
    expect(steps).toMatchObject({ start: answer.start, kind: "investigate", steps: START_STEPS.investigate, issue: 20 });
    const { rows } = await db.query<{ bound_session: string }>("select bound_session from console.agent_starts where id = $1", [answer.start]);
    expect(rows[0]?.bound_session).toBe(SESSION_I);
    // A second session after it is refused; the bound one posts its finding.
    expect(await refused("get_start", "z".repeat(43), { start: answer.start, prompt_version: 1 })).toMatch(/already taken by another session/);
    // The same Claude session after a reconnect (a new console session, the same link) takes it back and posts its finding.
    await session(db, connectionId, "e".repeat(43), 20);
    await db.query("update console.agent_sessions set session_link = 'https://claude.ai/code/session_ABC' where id = $1", ["e".repeat(43)]);
    await run("get_start", "e".repeat(43), { start: answer.start, prompt_version: 1 });
    expect(await refused("post_plan", SESSION_I, FINDING)).toMatch(/live alert/);
    expect(await run("post_plan", "e".repeat(43), FINDING)).toMatchObject({ issue: 20, state: "waiting" });
  });

  it("compares the start's page before its id: a cse_… id with a session_… page refuses a session linked to another (#7355)", async () => {
    const { db, run, refused } = await desk(undefined, { sessionId: "cse_7", sessionUrl: "https://claude.ai/code/session_7" });
    const connectionId = Number((await db.query<{ id: string | number }>("select id from console.agent_connections limit 1")).rows[0]?.id);
    const answer = await run("investigate", "c".repeat(43), { issue: 20 });
    await session(db, connectionId, "w".repeat(43), 20);
    await db.query("update console.agent_sessions set session_link = 'https://claude.ai/code/session_99' where id = $1", ["w".repeat(43)]);
    expect(await refused("get_start", "w".repeat(43), { start: answer.start, prompt_version: 1 })).toMatch(/belongs to another Claude session/);
    await session(db, connectionId, SESSION_I, 20);
    await db.query("update console.agent_sessions set session_link = 'https://claude.ai/code/session_7' where id = $1", [SESSION_I]);
    expect(await run("get_start", SESSION_I, { start: answer.start, prompt_version: 1 })).toMatchObject({ kind: "investigate", issue: 20 });
  });

  it("lets an agent live on the incident investigate it, but not take the start itself; and posts a finding that builds nothing", async () => {
    const { db, run, refused } = await desk();
    const connectionId = Number((await db.query<{ id: string | number }>("select id from console.agent_connections limit 1")).rows[0]?.id);
    // The asking session is live on the incident: it is not its own conflict.
    await session(db, connectionId, "c".repeat(43), 20);
    const answer = await run("investigate", "c".repeat(43), { issue: 20 }, 20);
    expect(answer).toMatchObject({ kind: "investigate", issue: 20 });
    // It may not bind the start it asked for, nor may a session whose link names another Claude session.
    expect(await refused("get_start", "c".repeat(43), { start: answer.start, prompt_version: 1 })).toMatch(/asked for by this session/);
    await session(db, connectionId, "w".repeat(43), 20);
    await db.query("update console.agent_sessions set session_link = 'https://claude.ai/code/session_99' where id = $1", ["w".repeat(43)]);
    expect(await refused("get_start", "w".repeat(43), { start: answer.start, prompt_version: 1 })).toMatch(/belongs to another Claude session/);
    expect(await refused("get_start", "", { start: answer.start, prompt_version: 1 })).toMatch(/./);
    // Its own session (the link names session_01, the one Anthropic answered with) takes it.
    await session(db, connectionId, SESSION_I, 20);
    await db.query("update console.agent_sessions set session_link = 'https://claude.ai/code/session_01' where id = $1", [SESSION_I]);
    await run("get_start", SESSION_I, { start: answer.start, prompt_version: 1 });
    // A stale alert: no option builds, and the finding still posts.
    const posted = await run("post_plan", SESSION_I, {
      issue: 20,
      plan: "Root cause: the alert fired on a run that has since passed.",
      options: [
        { label: "Nothing: stale", effect: "Starts nothing.", recommended: true },
        { label: "Re-run the job", effect: "Starts nothing here." },
      ],
      recommended_because: "Run 124 passed.",
    });
    expect(posted).toMatchObject({ issue: 20, state: "waiting" });
  });

  it("builds on an incident only the plan an investigation posted, and tells that build to say Refs, never Fixes", async () => {
    const { db, fired, run, refused, cards } = await desk([incidentItem(20), incidentItem(21)]);
    // #21: a plan from a session no investigation was bound to (written straight into the tables) is never built.
    const stray = await plan(db, 21, "o".repeat(43), minutesAgo(5));
    expect(await refused("start_agent", "p".repeat(43), { issue: 21, kind: "build", plan: stray.plan })).toBe("#21 is a live alert: only a fix an investigation found is built on it.");
    expect(await refused("start_agent", "p".repeat(43), { issue: 21, kind: "plan" })).toMatch(/live alert/);

    // #20: investigated, its finding posted, then the recommended option picked on its card.
    const answer = await run("investigate", "c".repeat(43), { issue: 20 });
    await run("get_start", SESSION_I, { start: answer.start, prompt_version: 1 });
    const posted = await run("post_plan", SESSION_I, FINDING);
    const card = await cards.forPlan(Number(posted.plan));
    const picked = await cards.answer(Number(card?.id), { option: 0 }, { githubId: OWNER.id, login: OWNER.login, owner: true });
    expect(picked.started).toMatchObject({ account: "Account A" });
    expect(fired).toHaveLength(2);
    expect(JSON.parse(fired[1]?.text ?? "{}")).toMatchObject({ kind: "build", issue: 20, plan: posted.plan });
    const build = Number(JSON.parse(fired[1]?.text ?? "{}").start);
    const steps = await run("get_start", "b".repeat(43), { start: build, prompt_version: 1 });
    expect(steps.steps).toBe(INCIDENT_BUILD_STEPS);
    expect(INCIDENT_BUILD_STEPS).toContain('says "Refs #"');
    expect(INCIDENT_BUILD_STEPS).toContain('never "Fixes #"');
    // No line telling it to write "Fixes" or to move the incident, which an agent may not do.
    expect(INCIDENT_BUILD_STEPS).not.toMatch(/says "Fixes #"/);
    expect(INCIDENT_BUILD_STEPS).not.toContain('set_state with');
    // It looks for the owner's hold before it queues; CI cannot see a held incident through "Refs #" (#7035).
    expect(INCIDENT_BUILD_STEPS).toContain("Before queueing, check that neither your pull request nor the incident carries `parked`; if one does, stop and check in as blocked");
  });
});

describe("the steps an investigate agent reads", () => {
  it("say root cause with evidence, the kind of fix, a card of options recommended first, and never act, close or touch production", () => {
    const steps = START_STEPS.investigate;
    expect(steps).toContain("that press is the yes to look, not to fix. There is no plan");
    expect(steps).toContain("list_errors");
    expect(steps).toContain("list_calls");
    expect(steps).toContain("actions/runs");
    expect(steps).toContain("root cause, with evidence");
    for (const kind of ["a code fix", "a config or secret at the provider", "a re-run", "a watchdog that is wrong", "or nothing"]) expect(steps).toContain(kind);
    expect(steps).toContain("never its value");
    expect(steps).toContain("post_plan on the incident");
    expect(steps).toContain("the recommended one first");
    expect(steps).toContain("Only an option that changes code");
    expect(steps).toContain("Never act on the incident's suggested fix");
    expect(steps).toContain("never close the incident");
    expect(steps).toContain("never touch production");
    expect(steps).toContain("push nothing");
    expect(steps.indexOf("root cause")).toBeLessThan(steps.indexOf("post_plan"));
  });
});

describe("the Now line on an incident's page", () => {
  const base = { number: 20, state: "triage" as const, pulls: [], live: [], plan: null, stall: null, claimedBy: null, canStart: false };
  it("offers Investigate, then reads Investigating, then Finding ready with the card", () => {
    expect(nowLine({ ...base, investigate: { kind: "investigate" } }, NOON)).toEqual({ symbol: "bad", words: "Open incident. Nobody is on it", who: "owner", action: { kind: "investigate" } });
    expect(nowLine({ ...base, investigate: { kind: "investigating", account: "Account A" } }, NOON)).toMatchObject({ symbol: "run", words: "Account A's agent is investigating it", action: null });
    expect(nowLine({ ...base, investigate: { kind: "finding", plan: 9, card: 4 } }, NOON)).toMatchObject({ symbol: "wt", words: "Finding ready: plan 9 waits for an answer", action: { kind: "card", plan: 9, card: 4 } });
  });
});

describe("the button on the pages", () => {
  it("shows on the incident's page, not on Work, starts one investigation per press, and then reads Investigating, then Finding ready", async () => {
    const db = await copied([incidentItem(20), incidentItem(21)]);
    const fake = fakeFire();
    running = await start({ db, now: () => NOON, allowlist: [OWNER, STRANGER], fire: fake.fire, startKey: () => KEY });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const csrf = await browser.csrf();
    const read = async (path: string) => {
      const response = await browser.get(path);
      const html = await response.text();
      return { status: response.status, html, text: textOf(html) };
    };
    const starts = createStarts({ db, fire: fakeFire().fire, key: () => KEY, now: () => NOON });
    await connection(db, OWNER, "Account A");
    await ready(db, starts, "Account A");

    // Incidents are Health's since #7076, with a red dot in the sidebar; Work lists none.
    // Not on Work (#7600: its rows are pieces of work, questions, agents, gaps and by-hand issues), and Health's dot says it is open.
    const work = await read("/work.json");
    expect(work.html).not.toContain("/investigate");
    expect(JSON.parse((await read("/shell.json")).html)).toMatchObject({ incident: true });
    // The incident's page is React's (#7400): its read puts Investigate on the Now line.
    const item = async (number: number) => JSON.parse((await read(`/issues/${number}.json`)).html) as ItemData;
    expect((await item(20)).now?.presses).toContainEqual({ kind: "investigate", issue: 20 });

    const answer = await browser.post("/issues/20/investigate", { csrf, back: "/issues/20" });
    expect(answer.status).toBe(303);
    const location = answer.headers.get("location") ?? "/";
    expect(location).toMatch(/^\/issues\/20\?done=investigate_started&start=\d+$/);
    expect(fake.fired).toHaveLength(1);
    // The page it lands on draws its notice from the redirect's codes (notice.json), and its Now line from its read.
    const notice = JSON.parse((await read(`/notice.json${new URL(location, "http://console").search}`)).html) as { notice: { words: string } | null };
    expect(notice.notice?.words).toContain("Investigating #20 in Account A");
    const landed = await item(20);
    expect(landed.now?.presses).not.toContainEqual({ kind: "investigate", issue: 20 });
    expect(landed.now?.words).toContain("Account A's agent is investigating it");
    expect((await item(21)).now?.presses).toContainEqual({ kind: "investigate", issue: 21 });

    // A second press starts nothing: it lands back on the incident, which says it was already started (#7182).
    const second = await browser.post("/issues/20/investigate", { csrf, back: "/issues/20" });
    expect(second.status).toBe(303);
    expect(second.headers.get("location")).toMatch(/again=1/);
    expect(fake.fired).toHaveLength(1);
    // Pressed from the React page, it asks for JSON: 201 with the words to say and where it went, and still nothing new started.
    const asJson = await browser.post("/issues/20/investigate", { csrf, back: "/issues/20" }, { Origin: running.origin, Accept: "application/json" });
    expect([asJson.status, asJson.headers.get("location"), await asJson.json()]).toEqual([201, "/issues/20", { notice: "An investigation of #20 is already under way." }]);
    expect(fake.fired).toHaveLength(1);

    // Its session takes the start and posts its finding: the finding is a card on a row of Work's Needs you (#7600), which counts it.
    const id = Number(new URL(location, "http://console").searchParams.get("start"));
    await db.query("update console.agent_starts set bound_session = $2 where id = $1", [id, SESSION_I]);
    const found = await plan(db, 20, SESSION_I, NOON);
    const after = JSON.parse((await read("/work.json")).html) as WorkData;
    const row = after.sections.flatMap((section) => section.rows).find((one) => one.key === `card-${found.card}`);
    expect(row).toMatchObject({ mark: { word: "Finding waits for an answer" }, button: { kind: "answer", card: { id: found.card } } });
    // Health's "Finding ready" leads the owner, who answers every finding, to that row, and anyone else to the incident (#7385).
    expect(findingHref({ card: found.card }, 20, true)).toBe(`/work#card-${found.card}`);
    expect(findingHref({ card: found.card }, 20, false)).toBe("/issues/20");
  });
});
