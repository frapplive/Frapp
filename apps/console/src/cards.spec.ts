import { afterEach, describe, expect, it } from "vitest";
import { MODEL_ASK } from "./tools-hub.js";

import { askCard, briefHasClaims, buildOption, newestBrief, createCards, LABEL_MOST, planCard, planClaims, planFacts } from "./cards.js";
import { channelForEpic } from "./hub.js";
import { hubLine, readReport, reportComment, sendOnward } from "./report.js";
import { checkIn } from "./agent-door.js";
import { inboxFor } from "./agent-talk.js";
import { cardView, resumeLine } from "./http/card-data.js";
import { needsYouCount } from "./http/work-data.js";
import { createQueue } from "./queue.js";
import { RUNNING_STARTS, runningCutoffs } from "./session-ties.js";
import { areasForTool } from "./changes.js";
import type { Db } from "./db.js";
import { createActs, NotAllowed, NotValid } from "./github-act.js";
import { storeItems } from "./github-copy.js";
import { refreshJourneys } from "./journeys.js";
import { migrate, readMigrations } from "./migrate.js";
import { createStarts, NotStarted, PROMPT_VERSION, resumeSteps, sealKey, START_STEPS, type Fire, type Fired } from "./starts.js";
import { fakeGithub, issue, type Stored } from "./testing/fake-github.js";
import { listen, MIGRATIONS, OWNER, signedIn, start, STRANGER, testDatabase, textOf, type Running } from "./testing/harness.js";
import type { ToolContext } from "./tool-kit.js";
import { toolNamed } from "./tools.js";
import { WORK_READ, type CardReply, type DecisionCard, type WorkData, type WorkRow } from "../web/routes.js";

/**
 * Decision cards: the card a plan is posted with, the shapes that are
 * refused, one press that starts the build, the person's own words as an
 * answer, who may answer, and the page and tools they are answered from.
 * Anthropic is never called: `fire` is a stand-in that records what it was
 * handed.
 */

const NOON = new Date("2026-12-05T17:00:00Z");
const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire";
const URL_B = "https://api.anthropic.com/v1/claude_code/routines/trig_01ZYXWVUTSRQPONMLKJHGFED/fire";
const TOKEN_A = "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY = sealKey("a secret only the machine holds");

const open: Db[] = [];
let running: Running | undefined;
let clock = NOON;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  clock = NOON;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const owner = { githubId: OWNER.id, login: OWNER.login };
const other = { githubId: STRANGER.id, login: STRANGER.login };

function fakeFire(answer: () => Fired = () => ({ ok: true, sessionId: "session_01", sessionUrl: "https://claude.ai/code/session_01" })) {
  const fired: { url: string; token: string; text: string }[] = [];
  const fire: Fire = (url, token, text) => {
    fired.push({ url, token, text });
    return Promise.resolve(answer());
  };
  return { fire, fired };
}

async function connection(db: Db, account: { id: number; login: string }, label: string): Promise<number> {
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, $3, 'frapp-console', 'Claude', $4) returning id",
    [account.id, account.login, label, NOON],
  );
  const id = Number(rows[0]?.id);
  await signedIn(db, id);
  return id;
}

const ITEMS = [issue(1), issue(2), issue(3, { state: "closed", state_reason: "completed" })];

/**
 * A console with two people's Claude accounts: the owner's "Account A", which
 * can be started, and a teammate's "Teammate", which cannot.
 */
async function desk(items: Stored[] = ITEMS, answer?: () => Fired) {
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, items, NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  const github = fakeGithub(items);
  const ownerConnection = await connection(db, OWNER, "Account A");
  const teammateConnection = await connection(db, STRANGER, "Teammate");
  const { fire, fired } = fakeFire(answer);
  const starts = createStarts({ db, fire, key: () => KEY, now: () => clock });
  await starts.setAddress(owner, "Account A", URL_A, TOKEN_A);
  const queue = createQueue({ db, starts, now: () => clock });
  const cards = createCards({ db, queue, now: () => clock });
  const acts = createActs({ db, app: github.app, now: () => clock });
  const context = (sessionId: string | null, who: "owner" | "teammate" = "owner"): ToolContext => ({
    db,
    caller: who === "owner" ? { ...owner, connectionId: ownerConnection, label: "Account A" } : { ...other, connectionId: teammateConnection, label: "Teammate" },
    asker: { ...(who === "owner" ? owner : other), name: "A person", agent: who === "owner" ? "Account A" : "Teammate" },
    session: sessionId ? { id: sessionId, clientName: "claude", clientVersion: null, protocol: null, workingOn: null, branch: null, sessionLink: null, state: null } : null,
    people: [OWNER, STRANGER],
    now: clock,
    publicUrl: "https://console.example",
    acts,
    writing: () => Promise.resolve({ can: true, why: "" }),
    comments: () => Promise.resolve(null),
    commented: () => {},
    starts,
    queue,
    cards,
  });
  const run = async (name: string, sessionId: string | null, args: Record<string, unknown> = {}, who: "owner" | "teammate" = "owner") =>
    (await toolNamed(name)?.run(context(sessionId, who), args))?.result as Record<string, unknown>;
  return { db, github, starts, queue, cards, fired, fire, context, run };
}

/** The starts holding a slot at `at`, as the start queue counts them. */
const queueRunning = async (db: Db, at: Date) => (await db.query<{ id: string }>(RUNNING_STARTS, runningCutoffs(at))).rows;

const THREE = [
  { label: "Build it as written", effect: "Starts the build of the whole plan.", recommended: true, builds: true },
  { label: "Build step 1 only", effect: "Starts the build, told to stop after step 1.", builds: true },
  { label: "Hold: needs a decision on X", effect: "Starts nothing until X is decided." },
];

describe("a plan's journey through the tools", () => {
  it("get_plan answers the journey a card's yes started, and list_journeys lists it by stage and refuses a time it cannot read", async () => {
    const { db, run, cards } = await desk();
    const posted = await run("post_plan", "planner", { issue: 1, plan: "Change the one line." });
    // Moments after a post, before the journey is worked out.
    expect(await run("get_plan", "builder", { plan: posted.plan })).toMatchObject({ journey: null });
    const [card] = await cards.open();
    await cards.answer(card?.id ?? 0, { option: 0 }, { ...owner, owner: true });
    await refreshJourneys(db, { now: clock });
    expect(await run("get_plan", "builder", { plan: posted.plan })).toMatchObject({
      journey: { plan: posted.plan, issue: 1, stage: "building", end: null, word: "Building", approved: { by: OWNER.login }, builds: [{ account: "Account A", outcome: "started" }], pulls: [] },
    });
    expect(await run("list_journeys", "hub", { stage: "building" })).toMatchObject({ journeys: [{ plan: posted.plan, posted: expect.any(String) }], most: 200 });
    expect(await run("list_journeys", "hub", { end: "ended_without_pull" })).toMatchObject({ journeys: [] });
    await expect(run("list_journeys", "hub", { since: "last week" })).rejects.toThrow(/not a time/);
  });
});

describe("the card a plan is posted with", () => {
  it("offers Build it and Hold when the author names no options, and the author's own when it does", async () => {
    const { run, cards } = await desk();
    const posted = await run("post_plan", "planner", { issue: 1, plan: "Change the one line." });
    expect(posted).toMatchObject({ issue: 1, state: "waiting", card: { question: "Build the plan for #1?", options: ["Build it", "Hold"] } });
    const [card] = await cards.open();
    expect(card).toMatchObject({
      issue: 1,
      title: "Issue 1",
      byLogin: OWNER.login,
      byLabel: "Account A",
      bySession: "planner",
      planId: posted.plan,
      planBody: "Change the one line.",
      state: "open",
      options: [
        { label: "Build it", recommended: true, builds: true },
        { label: "Hold", recommended: false, builds: false },
      ],
    });

    await run("post_plan", "planner", { issue: 2, plan: "Three ways to go.", question: "  How much of the plan\nfor #2 is built? ", options: THREE, recommended_because: "Step 2 depends on nothing else." });
    const [second] = await cards.open();
    expect(second).toMatchObject({ issue: 2, question: "How much of the plan for #2 is built?", reason: "Step 2 depends on nothing else." });
    expect(second?.options).toEqual([
      { label: "Build it as written", effect: "Starts the build of the whole plan.", recommended: true, builds: true },
      { label: "Build step 1 only", effect: "Starts the build, told to stop after step 1.", recommended: false, builds: true },
      { label: "Hold: needs a decision on X", effect: "Starts nothing until X is decided.", recommended: false, builds: false },
    ]);
    expect((await cards.open()).length).toBe(2);
  });

  it("is refused with fewer than 2 or more than 4 options, without exactly one recommended, or with a label too long, and leaves nothing on the issue", async () => {
    const { github, cards, context } = await desk();
    const tool = toolNamed("post_plan");
    const option = (label: string, recommended = false) => ({ label, effect: "Does that.", recommended, builds: recommended });
    const post = (options: unknown, more: Record<string, unknown> = { recommended_because: "It is the smallest." }) => tool?.run(context("planner"), { issue: 1, plan: "The plan.", options, ...more });

    await expect(post([option("Only one", true)])).rejects.toThrow(/2 to 4 options/);
    await expect(post([option("One", true), option("Two"), option("Three"), option("Four"), option("Five")])).rejects.toThrow(/2 to 4 options/);
    await expect(post([option("One"), option("Two")])).rejects.toThrow(/exactly one option as recommended/);
    await expect(post([option("One", true), option("Two", true)])).rejects.toThrow(/exactly one option as recommended/);
    await expect(post([option("x".repeat(LABEL_MOST + 1), true), option("Two")])).rejects.toThrow(/label is too long/);
    await expect(post([option("x".repeat(LABEL_MOST), true), option("Two")], {})).rejects.toThrow(/recommended_because/);
    await expect(post([option("Same", true), option("same")])).rejects.toThrow(/same label/);
    await expect(post([{ label: "One", effect: " ", recommended: true }, option("Two")])).rejects.toThrow(/does not say what happens/);
    // A plan's card that could start nothing would fold away on a press and leave its plan waiting unseen.
    await expect(post([{ label: "Build it as written", effect: "Builds the plan.", recommended: true }, { label: "Hold", effect: "Starts nothing." }])).rejects.toThrow(/No option starts the build/);
    await expect(post([{ label: "One", recommended: true }, option("Two")])).rejects.toThrow(/"options 1 effect" is missing/);
    await expect(post([{ ...option("One", true), colour: "red" }, option("Two")])).rejects.toThrow(/"options 1" has nothing named "colour"/);
    await expect(post("Build it")).rejects.toThrow(/"options" is not a list/);
    await expect(tool?.run(context("planner"), { issue: 1, plan: "The plan.", recommended_because: "No options, though." })).rejects.toThrow(/Name the options/);
    for (const refused of [post([option("Only one", true)]), post([option("One"), option("Two")])]) await expect(refused).rejects.toBeInstanceOf(NotValid);

    // A refused card left no comment, no plan and no card behind.
    expect(github.comments.size).toBe(0);
    expect((await cards.open()).length).toBe(0);
    expect(planCard(7, { options: [option("x".repeat(LABEL_MOST), true), option("Two")], reason: "Fits." }).options).toHaveLength(2);
  });

  it("keeps nothing shaped like a secret, in the question, an option, the reason or a typed answer", async () => {
    const { run, cards } = await desk();
    const key = `ghp_${"a".repeat(36)}`;
    await run("post_plan", "planner", {
      issue: 1,
      plan: "The plan.",
      question: `Use ${key}?`,
      options: [
        { label: "Yes", effect: `Sets token=${"b1".repeat(12)} on the machine.`, recommended: true, builds: true },
        { label: "No", effect: "Starts nothing." },
      ],
      recommended_because: `Because Bearer ${"c".repeat(30)} works.`,
    });
    const [card] = await cards.open();
    const kept = JSON.stringify(card);
    for (const secret of [key, "b1".repeat(12), "c".repeat(30)]) expect(kept).not.toContain(secret);
    expect(card?.question).toBe("Use [not recorded]?");
    // A control character is dropped before the database, which takes no NUL, is asked to keep it.
    await run("post_plan", "planner", { issue: 2, plan: "The plan.", question: "Build\u0000 it\u0007?" });
    expect((await cards.open())[0]?.question).toBe("Build it?");
    await cards.answer((await cards.open())[0]?.id ?? 0, { text: "Yes\u0000, go." }, { ...owner, owner: true });

    await cards.answer(card?.id ?? 0, { text: `Use this instead: ${key}` }, { ...owner, owner: true });
    expect((await cards.get(card?.id ?? 0))?.answerText).toBe("Use this instead: [not recorded]");
  });

  it("is withdrawn when a newer plan replaces the one it asked about", async () => {
    const { run, cards } = await desk();
    const first = await run("post_plan", "planner", { issue: 1, plan: "First." });
    const before = (await cards.open())[0];
    const second = await run("post_plan", "planner-2", { issue: 1, plan: "Second." });
    const now = await cards.open();
    expect(now).toHaveLength(1);
    expect(now[0]).toMatchObject({ planId: second.plan, planBody: "Second." });
    expect(await cards.get(before?.id ?? 0)).toMatchObject({ planId: first.plan, state: "withdrawn" });
    // An answer to the withdrawn card does nothing, and says so.
    const late = await run("answer_card", "hub", { card: before?.id, option: 1 });
    expect(late).toMatchObject({ changed: false, state: "withdrawn" });
    expect(String(late.next)).toMatch(/withdrawn/);
  });

  it("is given to the plans that were already waiting when cards arrived", async () => {
    const { db, cards } = await desk();
    // The database as it was the night before: no cards table, one plan waiting and one built.
    // 0023, 0028, 0037, 0046, 0048 and 0050 add to the cards table, so they run again after it; 0028's columns on starts, and 0048's table and plan columns, go too, since each adds them once.
    await db.exec(
      "alter table console.agent_starts drop constraint agent_starts_resume_card, drop column card, drop column resumes_start, drop column resumes; " +
        "alter table console.agent_queue drop constraint agent_queue_resume_card, drop column resume_card, drop column resumes_start; " +
        "drop table console.agent_cards; alter table console.agent_starts drop column taken_at, drop column given_back_at; " +
        "drop table console.epic_goes; alter table console.agent_plans drop column files_steps, drop column new_decision; " +
        "delete from console_meta.migrations where name in ('0009_cards.sql', '0023_plan_card_facts.sql', '0028_silent_accounts.sql', '0037_ask_cards.sql', '0040_resume_starts.sql', '0046_card_said.sql', '0048_epic_goes.sql', '0050_plan_claims.sql');",
    );
    const { rows } = await db.query<{ id: number }>(
      "insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, by_session) values (1, 'Waited through the night.', $1, $2, 'Account A', 'planner') returning id",
      [OWNER.id, OWNER.login],
    );
    await db.query("insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, state) values (2, 'Built already.', $1, $2, 'Account A', 'built')", [OWNER.id, OWNER.login]);
    expect(await migrate(db, readMigrations(MIGRATIONS))).toEqual(["0009_cards.sql", "0023_plan_card_facts.sql", "0028_silent_accounts.sql", "0037_ask_cards.sql", "0040_resume_starts.sql", "0046_card_said.sql", "0048_epic_goes.sql", "0050_plan_claims.sql"]);
    const now = await cards.open();
    expect(now).toHaveLength(1);
    expect(now[0]).toMatchObject({ issue: 1, planId: Number(rows[0]?.id), byLabel: "Account A", bySession: "planner", question: "Build the plan for #1?" });
    // The same words a plan posted today gets.
    expect({ options: now[0]?.options, reason: now[0]?.reason }).toEqual({ options: planCard(1).options, reason: planCard(1).reason });
  });
});

/** What a fix-up plan says it changes (#7054). */
const FIX_UP = {
  outcome: "Bring Hub answers part 2 up to date with main, then land it",
  changes: [
    { what: "Conflict", now: "Conflicts with main", after: "Merges cleanly", now_state: "conflict", after_state: "green" },
    { what: "Checks", now: "2 failed", after: "All pass", now_state: "failing", after_state: "green" },
    { what: "Migration", now: "0022", after: "0022, kept" },
    { what: "Queue", now: "Not queued", after: "In the queue", now_state: "none", after_state: "queued" },
  ],
  you_will_see: ["Follow-ups under a Hub answer", "Next steps as cards"],
};

describe("what a plan's card says will change", () => {
  it("is refused past 6 changes, a side over 40 characters, 3 lines, a bad state or a long outcome, and leaves nothing on the issue", async () => {
    const { run, github, cards } = await desk();
    const row = { what: "Checks", now: "2 failed", after: "All pass" };
    // The tool's own shape holds the same limits it shows a client, so a refusal names the real one.
    const outcome = "Checks pass";
    const refusals: [Record<string, unknown>, RegExp][] = [
      [{ outcome, changes: Array.from({ length: 7 }, () => row) }, /"changes" is too long: the most is 6/],
      [{ outcome, changes: [{ ...row, now: "x".repeat(41) }] }, /"changes 1 now" is too long: the most is 40 characters/],
      [{ outcome, you_will_see: ["one", "two", "three", "four"] }, /"you_will_see" is too long: the most is 3/],
      [{ outcome, you_will_see: ["x".repeat(61)] }, /"you_will_see 1" is too long: the most is 60 characters/],
      [{ outcome, changes: [{ ...row, now_state: "purple" }] }, /now_state" is not one of: conflict, failing, running, green, queued, merged, none/],
      [{ outcome: "x".repeat(101) }, /"outcome" is too long: the most is 100 characters/],
      [{ outcome, size: { where: "elsewhere" } }, /"size where" is not one of: console, members/],
      // Facts with no outcome would be kept and never drawn.
      [{ changes: [row], size: { files: 3 } }, /drawn under an "outcome"/],
    ];
    for (const [extra, said] of refusals) {
      await expect(run("post_plan", "planner", { issue: 1, plan: "A plan.", ...extra })).rejects.toThrow(said);
    }
    expect(github.comments.size).toBe(0);
    expect(await cards.open()).toEqual([]);
    // The same rules outside a call, each saying how to fix it.
    expect(() => planFacts({ outcome: "x", changes: [{ ...row, after_state: "nope" }] })).toThrow(NotValid);
    expect(() => planFacts({ outcome: "x", changes: Array.from({ length: 7 }, () => row) })).toThrow(/"changes" has 7 rows; the most is 6/);
    expect(() => planFacts({ outcome: "x", changes: [{ ...row, now: "x".repeat(41) }] })).toThrow(/"changes" 1 "now" is 41 characters; the most is 40\. A short label, not a sentence/);
    expect(() => planFacts({ outcome: "x", you_will_see: ["a", "b", "c", "d"] })).toThrow(/"you_will_see" has 4 lines; the most is 3/);
  });

  it("is kept with the card, and the pull request is read from the copy: the one named, else the open one that closes the issue", async () => {
    const pull = issue(10, { title: "Hub part 2", body: "Fixes #1", pull_request: { merged_at: null } });
    const { db, run, cards } = await desk([...ITEMS, pull]);
    await db.query(
      "insert into console.github_pulls (number, head_sha, head_ref, base_ref, additions, deletions, changed_files, mergeable_state, item_updated_at, read_at) values (10, $1, 'claude/10', 'main', 120, 30, 7, 'dirty', $2, $2)",
      ["a".repeat(40), NOON],
    );
    await run("post_plan", "planner", { issue: 1, plan: "Merge main.", ...FIX_UP });
    const [card] = await cards.open();
    expect(card?.facts).toEqual({
      outcome: FIX_UP.outcome,
      changes: FIX_UP.changes.map(({ now_state, after_state, ...rest }) => ({ ...rest, nowState: now_state ?? null, afterState: after_state ?? null })),
      youWillSee: FIX_UP.you_will_see,
      pull: null,
      size: null,
    });
    expect(card?.pull).toEqual({ number: 10, state: "open", merged: false, additions: 120, deletions: 30, files: 7 });

    await run("post_plan", "planner", { issue: 2, plan: "New work.", outcome: "A thin scroll bar", size: { files: 4, lines: 300, migrations: 0, where: "console" } });
    const [newest] = await cards.open();
    expect(newest).toMatchObject({ issue: 2, pull: null, facts: { outcome: "A thin scroll bar", size: { files: 4, lines: 300, migrations: 0, where: "console" }, changes: [], youWillSee: [] } });

    // A pull request the plan names is the one shown, even when its body closes nothing.
    await run("post_plan", "planner", { issue: 2, plan: "Fix up #10.", outcome: "Land it", pull: 10 });
    const [named] = await cards.open();
    expect(named).toMatchObject({ issue: 2, facts: { pull: 10 }, pull: { number: 10, additions: 120, deletions: 30, files: 7 } });
  });
});

const CLAIMS = [
  { n: 1, claim: "post_plan has no claims field", verdict: "CONFIRMED", evidence: "tools-agents.ts post_plan input" },
  { n: 2, claim: "The Hub posts to #dev", verdict: "REFUTED", evidence: "hub-switch.ts HUB_ENABLED = false | #7172" },
  { n: 3, claim: "The owner picked epic routing", verdict: "UNCHECKED", evidence: "not re-read" },
];
const BRIEF = "### Agent brief\n\n**Already known: verify, don't redo**\n| # | Claim |\n|---|---|\n| 1 | A thing |";

describe("a plan's claims from its brief (#7617)", () => {
  it("is refused past 12 rows, a repeated row, a long line, a bad verdict or a token-shaped value", () => {
    const row = { n: 1, claim: "A claim", verdict: "CONFIRMED", evidence: "file.ts:1" };
    expect(planClaims()).toEqual([]);
    expect(() => planClaims(Array.from({ length: 13 }, (_, index) => ({ ...row, n: index + 1 })))).toThrow(/"claims" has 13 rows; the most is 12/);
    expect(() => planClaims([row, row])).toThrow(/"claims" 2 repeats row 1/);
    expect(() => planClaims([{ ...row, claim: "x".repeat(301) }])).toThrow(/"claims" 1 "claim" is 301 characters; the most is 300/);
    expect(() => planClaims([{ ...row, evidence: " " }])).toThrow(/"claims" 1 needs "claim" and "evidence"/);
    expect(() => planClaims([{ ...row, verdict: "PROBABLY" }])).toThrow(/"verdict" is not one of: CONFIRMED, REFUTED, UNCHECKED/);
    expect(() => planClaims([{ ...row, evidence: `key ${"sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}` }])).toThrow(/looks like it holds a token or a key/);
  });

  it("finds a brief's claims table by its heading", () => {
    expect(briefHasClaims([null, "Just words.", BRIEF])).toBe(true);
    expect(briefHasClaims(["**Already known: verify, don’t redo**"])).toBe(true);
    expect(briefHasClaims([null, "Already known things."])).toBe(false);
    // The newest comment headed as a brief wins over the body and older briefs, so a brief replaced without a table flags nothing.
    expect(newestBrief("Body.", ["Talk.", BRIEF, "### Agent brief\nNo table now.", "More talk."])).toBe("### Agent brief\nNo table now.");
    expect(newestBrief("Body.", ["Talk about **Already known: verify, don't redo** tables."])).toBe("Body.");
  });

  it("reads the newest brief from the issue's comments when its body has none", async () => {
    const { context } = await desk([issue(1, { comments: 2 })]);
    const post = toolNamed("post_plan");
    const withComments = (bodies: string[]) => ({ ...context("planner"), comments: () => Promise.resolve({ comments: bodies.map((body) => ({ author: "someone", body, at: NOON })), more: false }) });
    const flagged = (await post?.run(withComments(["Hello.", BRIEF]), { issue: 1, plan: "Build it." }))?.result;
    expect(flagged).toMatchObject({ claims_missing: true });
    const replaced = (await post?.run(withComments([BRIEF, "### Agent brief\nNo claims this time."]), { issue: 1, plan: "Build it again." }))?.result;
    expect(replaced).not.toHaveProperty("claims_missing");
  });

  it("opens the comment, is kept with the card, comes first from get_plan and on the card, with a refuted row marked", async () => {
    const { run, cards, github } = await desk();
    const posted = await run("post_plan", "planner", { issue: 1, plan: "Build it.", claims: CLAIMS });
    expect(posted).toMatchObject({ claims: 3, refuted: [2] });
    const body = github.comments.get(1)?.at(-1)?.body ?? "";
    expect(body).toMatch(/^## Plan\n\n\*\*Claims \(from the brief\)\*\*\n\| # \| Claim \| Verdict \| Evidence \|/);
    expect(body).toContain("| 2 | The Hub posts to #dev | **REFUTED** | hub-switch.ts HUB_ENABLED = false \\| #7172 |");
    expect(body).toMatch(/\|\n\nBuild it\.\n/);
    const [card] = await cards.open();
    expect(card?.claims.map((row) => [row.n, row.verdict])).toEqual([[1, "CONFIRMED"], [2, "REFUTED"], [3, "UNCHECKED"]]);
    expect(card?.claimsMissing).toBe(false);
    const view = cardView(card as NonNullable<typeof card>);
    expect(view.claims.find((row) => row.verdict === "REFUTED")?.claim).toBe("The Hub posts to #dev");
    expect(view.claimsMissing).toBeNull();
    const plan = await run("get_plan", null, { plan: Number(posted.plan) });
    expect(Object.keys(plan).indexOf("claims")).toBeLessThan(Object.keys(plan).indexOf("text"));
    expect(plan.text).toBe("Build it.");
    expect(plan).not.toHaveProperty("claims_missing");
  });

  it("leaves a plan without claims as it was, and says so only when the issue's brief has a table", async () => {
    const { run, cards, github } = await desk([issue(1), issue(2, { body: BRIEF })]);
    const plain = await run("post_plan", "planner", { issue: 1, plan: "Build it." });
    expect(plain).not.toHaveProperty("claims");
    expect(plain).not.toHaveProperty("claims_missing");
    expect(github.comments.get(1)?.at(-1)?.body).toMatch(/^## Plan\n\nBuild it\.\n/);
    const briefed = await run("post_plan", "planner", { issue: 2, plan: "Build it." });
    expect(briefed).toMatchObject({ claims_missing: true });
    const byIssue = new Map((await cards.open()).map((card) => [card.issue, card]));
    expect(byIssue.get(1)).toMatchObject({ claims: [], claimsMissing: false });
    expect(cardView(byIssue.get(1) as NonNullable<ReturnType<typeof byIssue.get>>).claimsMissing).toBeNull();
    expect(cardView(byIssue.get(2) as NonNullable<ReturnType<typeof byIssue.get>>).claimsMissing).toMatch(/this plan sent none/);
    expect(await run("get_plan", null, { plan: Number(briefed.plan) })).toMatchObject({ claims_missing: true });
  });

  it("refuses a token in a claim and leaves nothing on the issue", async () => {
    const { run, github } = await desk();
    await expect(run("post_plan", "planner", { issue: 1, plan: "Build it.", claims: [{ ...CLAIMS[0], evidence: `ghp_${"a1B2".repeat(9)}` }] })).rejects.toThrow(/token or a key/);
    expect(github.comments.size).toBe(0);
  });
});

describe("one report back (#7617)", () => {
  const REPORT = { kind: "pr", status: "The pull request is green.", changed: "https://github.com/frapplive/Frapp/pull/9", checks_run: ["npm run test -w apps/console → passed"] } as const;

  it("is written in the guide's shape, with none where nothing was sent", () => {
    const report = readReport({ kind: "done", status: "Done.", claims: [{ n: 2, verdict: "REFUTED", evidence: "the Hub is off" }] });
    expect(reportComment(7, report)).toBe(
      ["### Report: done · #7", "Status: Done.", "Claims: 2 REFUTED: the Hub is off", "Changed: nothing yet", "Checks run: none", "Needs a person: none", "Brief gaps: none"].join("\n"),
    );
    expect(reportComment(7, readReport(REPORT)).split("\n")[0]).toBe("### Report: PR · #7");
    // What was tried and the options keep their lines, under the report's.
    expect(reportComment(7, readReport({ kind: "question", status: "Stuck.", details: "Tried:\n- A\n- B" })).endsWith("Brief gaps: none\n\nTried:\n- A\n- B")).toBe(true);
    expect(() => readReport({ kind: "plan", status: `ghp_${"a1B2".repeat(9)}` })).toThrow(/token or a key/);
    expect(() => readReport({ kind: "plan", status: "x".repeat(301) })).toThrow(/"status" is 301 characters/);
  });

  it("posts a question to the Hub only when a person must answer, and picks the channel from the epic", () => {
    expect(hubLine(7, readReport({ kind: "question", status: "Stuck." }), "u")).toBeNull();
    expect(hubLine(7, readReport({ kind: "question", status: "Stuck.", needs_a_person: "Pick A or B." }), "u")).toBe("#7 needs a person: Pick A or B. u");
    expect(hubLine(7, readReport({ kind: "plan", status: "Ready." }), "u")).toBe("Plan for #7 waits for a yes: u");
    expect(hubLine(7, readReport({ kind: "stopped", status: "Could not reach X." }), "u")).toBe("#7 stopped: Could not reach X. u");
    expect(channelForEpic(null)).toBe("dev");
    expect(channelForEpic(6608)).toBe("dev");
    expect(channelForEpic(6608, new Map([[6608, "dev"]]))).toBe("dev");
    // A channel the Hub does not have falls back too, so a stale row cannot lose a report.
    expect(channelForEpic(6608, new Map([[6608, "nowhere"]]))).toBe("dev");
  });

  it("writes the comment and the briefing connection's line, not the Hub's while it is off, and once for a key", async () => {
    const { db, run, github } = await desk();
    // The owner's chat starts the agent; the agent's session takes the start (get_start binds it).
    const started = await run("start_agent", "hub-chat", { issue: 1, kind: "plan" });
    await db.query("update console.agent_starts set bound_session = 'agent-session' where id = $1", [started.start]);
    const first = await run("report", "agent-session", { issue: 1, ...REPORT, key: "report-key-1" }, "teammate");
    expect(first).toMatchObject({ issue: 1, kind: "pr", comment: true, inbox: { sent: true, to: "Account A" }, hub: "off (#7172)" });
    expect(github.comments.get(1)?.map((comment) => comment.body)).toEqual([expect.stringMatching(/^### Report: PR · #1\nStatus: The pull request is green\./)]);
    // To the session that asked for the start, not every session of its connection.
    const { rows } = await db.query<{ body: string; to_session_id: string | null; to_connection_id: string | null }>("select body, to_session_id, to_connection_id from console.agent_messages");
    expect(rows).toEqual([{ body: "Report: PR on #1. The pull request is green.", to_session_id: "hub-chat", to_connection_id: null }]);
    expect((await db.query("select 1 from console.hub_messages")).rows).toEqual([]);
    // The same key again makes no second comment and no second line.
    expect(await run("report", "agent-session", { issue: 1, ...REPORT, key: "report-key-1" }, "teammate")).toEqual(first);
    expect(github.comments.get(1)).toHaveLength(1);
    expect((await db.query("select 1 from console.agent_messages")).rows).toHaveLength(1);
    // A session nobody's connection started says so, tells the agent to send the line itself, and still writes the comment.
    expect(await run("report", "own-chat", { issue: 2, kind: "done", status: "Done." })).toMatchObject({ comment: true, inbox: { sent: false, why: expect.stringMatching(/send_message/) } });
    // A plan's report writes no second comment: post_plan's is the report.
    expect(await run("report", "agent-session", { issue: 1, kind: "plan", status: "Plan ready." }, "teammate")).toMatchObject({ comment: false, inbox: { sent: true } });
    expect(github.comments.get(1)).toHaveLength(1);
  });

  it("posts the Hub line to the epic's channel when the Hub is on", async () => {
    const { db } = await desk();
    const writer = { login: OWNER.login, connectionId: 1, label: "Account A", sessionId: null };
    const sent = await sendOnward(db, writer, { issue: 1, epic: null, url: "https://github.com/frapplive/Frapp/issues/1", report: readReport({ kind: "done", status: "Done." }) }, NOON, { hub: true });
    expect(sent.hub).toMatchObject({ posted: true, channel: "dev" });
    const { rows } = await db.query<{ channel: string; body: string }>("select channel, body from console.hub_messages");
    expect(rows).toEqual([{ channel: "dev", body: "#1 done: Done. https://github.com/frapplive/Frapp/issues/1" }]);
  });

  it("refuses a token-shaped value before anything is written", async () => {
    const { run, github } = await desk();
    await expect(run("report", "agent-session", { issue: 1, kind: "done", status: "Done.", brief_gaps: `ghp_${"a1B2".repeat(9)}` })).rejects.toThrow(/token or a key/);
    expect(github.comments.size).toBe(0);
  });
});

describe("the option a one-press yes picks (#7353)", () => {
  const option = (label: string, recommended: boolean, builds: boolean) => ({ label, effect: "", recommended, builds });
  it("is the recommended option when it builds, else the only one that builds, else none", () => {
    expect(buildOption({ options: [option("Hold", false, false), option("Build it", true, true)] })).toBe(1);
    expect(buildOption({ options: [option("Build small", false, true), option("Build all", true, true)] })).toBe(1);
    expect(buildOption({ options: [option("Hold", true, false), option("Build it", false, true)] })).toBe(1);
    expect(buildOption({ options: [option("Hold", true, false), option("Build a", false, true), option("Build b", false, true)] })).toBeNull();
    expect(buildOption({ options: [option("Hold", true, false)] })).toBeNull();
  });
});

describe("answering a card", () => {
  it("starts exactly one build of that plan on Build it, folds the card, and hands the answer to the build", async () => {
    const { db, run, cards, fired, starts } = await desk();
    const posted = await run("post_plan", "planner", { issue: 1, plan: "Three ways to go.", options: THREE, recommended_because: "Step 2 depends on nothing else." });
    const [card] = await cards.open();

    const answered = await cards.answer(card?.id ?? 0, { option: 1 }, { ...owner, owner: true });
    expect(answered).toMatchObject({ done: true, started: { account: "Account A" }, card: { state: "answered", answerOption: 1, answeredBy: OWNER.login } });
    expect(fired).toHaveLength(1);
    expect(JSON.parse(fired[0]?.text ?? "{}")).toMatchObject({ kind: "build", issue: 1, plan: posted.plan, account: "Account A", started_by: OWNER.login });
    expect(await cards.open()).toEqual([]);
    expect((await cards.answered()).total).toBe(1);
    expect(await starts.planFor(1)).toBeNull();

    // The build reads what was picked with the plan's words.
    expect(await run("get_plan", "builder", { plan: posted.plan })).toMatchObject({
      state: "built",
      text: "Three ways to go.",
      card: { question: "Build the plan for #1?", picked: "Build step 1 only", text: null, answered_by: OWNER.login, answered_at: NOON.toISOString(), started_the_build: true, note: expect.stringMatching(/is the yes that started the build/) },
    });
    expect(START_STEPS.build).toContain("Read get_plan's card too");

    // A second press on the answered card does nothing: no second build, the same answer.
    const again = await cards.answer(card?.id ?? 0, { option: 0 }, { ...owner, owner: true });
    expect(again).toMatchObject({ done: false, started: null, card: { state: "answered", answerOption: 1 } });
    expect(fired).toHaveLength(1);
    // One answer, so one row in the audit log, with ids and no words.
    const { rows } = await db.query<{ actor_login: string; detail: Record<string, unknown> }>("select actor_login, detail from console.audit_log where action = 'card_answered'");
    expect(rows).toEqual([{ actor_login: OWNER.login, detail: { card: card?.id, issue: 1, option: 1, typed: false, start: answered.started?.id } }]);
  });

  it("builds at the depth the plan recommends, or the one the person switched to on the card (#7010)", async () => {
    const { run, cards, fired, starts } = await desk();
    await starts.setAddress(owner, "Account A", URL_B, TOKEN_A, "deep");
    await run("post_plan", "planner", { issue: 1, plan: "Rebuild the queue.", depth: "deep" });
    const [card] = await cards.open();
    expect(card).toMatchObject({ planDepth: "deep", deepReady: true });
    // Switched to standard, the build fires the standard task.
    await cards.answer(card?.id ?? 0, { option: 0, depth: "standard" }, { ...owner, owner: true });
    expect(fired.map((one) => one.url)).toEqual([URL_A]);
    // Not switched, it fires the deep one.
    await run("post_plan", "planner-2", { issue: 2, plan: "Rebuild it again.", depth: "deep" });
    const [second] = await cards.open();
    await cards.answer(second?.id ?? 0, { option: 0 }, { ...owner, owner: true });
    expect(fired.map((one) => one.url)).toEqual([URL_A, URL_B]);
  });

  it("answers once when two presses arrive at the same moment", async () => {
    const { run, cards, fired } = await desk();
    await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const [card] = await cards.open();
    const both = await Promise.all([cards.answer(card?.id ?? 0, { option: 0 }, { ...owner, owner: true }), cards.answer(card?.id ?? 0, { option: 0 }, { ...owner, owner: true })]);
    expect(both.map((one) => one.done).sort()).toEqual([false, true]);
    expect(fired).toHaveLength(1);
  });

  it("stores the words typed under Something else, and holds the plan", async () => {
    const { run, cards, fired, starts } = await desk();
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const [card] = await cards.open();
    const answered = await cards.answer(card?.id ?? 0, { text: "  Build it, but leave the migration for a second pull request.  " }, { ...owner, owner: true });
    expect(answered).toMatchObject({ done: true, started: null, card: { state: "answered", answerOption: null, answerText: "Build it, but leave the migration for a second pull request." } });
    expect(fired).toHaveLength(0);
    expect(await starts.planFor(1)).toMatchObject({ id: posted.plan, state: "waiting" });
    expect(await run("get_plan", "hub", { plan: posted.plan })).toMatchObject({ state: "waiting", card: { picked: null, text: "Build it, but leave the migration for a second pull request.", started_the_build: false, note: expect.stringMatching(/started nothing/) } });

    // The yes is then given from the issue's page: the build is told the words came first and held the plan, not that they are the yes.
    await run("start_agent", "hub", { issue: 1, kind: "build", plan: posted.plan });
    expect(fired).toHaveLength(1);
    expect(await run("get_plan", "builder", { plan: posted.plan })).toMatchObject({ state: "built", card: { text: "Build it, but leave the migration for a second pull request.", started_the_build: false, note: expect.stringMatching(/typed before the yes/) } });
    await expect(cards.answer(card?.id ?? 0, { text: "   " }, { ...owner, owner: true })).rejects.toThrow(/empty/);
  });

  it("holds the plan on Hold, and on any option that does not build", async () => {
    const { run, cards, fired, starts } = await desk();
    await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const [card] = await cards.open();
    expect(await cards.answer(card?.id ?? 0, { option: 1 }, { ...owner, owner: true })).toMatchObject({ done: true, started: null, card: { state: "answered", answerOption: 1 } });
    expect(fired).toHaveLength(0);
    expect(await starts.planFor(1)).toMatchObject({ state: "waiting" });
    // Built later from the issue's page, the build is not told that Hold was its yes.
    const waiting = await starts.planFor(1);
    await run("start_agent", "hub", { issue: 1, kind: "build", plan: waiting?.id });
    expect(await run("get_plan", "builder", { plan: waiting?.id })).toMatchObject({ state: "built", card: { picked: "Hold", started_the_build: false, note: expect.stringMatching(/not part of it/) } });
    await expect(cards.answer(card?.id ?? 0, { option: 3 }, { ...owner, owner: true })).rejects.toThrow(/no such option/);
    await expect(cards.answer(999, { option: 0 }, { ...owner, owner: true })).rejects.toThrow(/no card 999/);
  });

  it("answers the card and queues nothing new when its plan's build is already in line, and says so to a second press (#7187)", async () => {
    // Anthropic's 429 is room, not a refusal: the build waits in the start queue.
    const { run, cards, db, fired, starts } = await desk(ITEMS, () => ({ ok: false, reason: "http_429" }));
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const [card] = await cards.open();
    // An agent added the build after a yes in chat, before a build in line closed its plan's card: the card is still open.
    await db.query("update console.agent_queue set state = 'waiting', reason = null where plan_id = $1", [posted.plan]);
    expect((await starts.planFor(1))?.standing).toMatchObject({ kind: "queued", place: 1 });

    const pressed = await cards.answer(card?.id ?? 0, { option: 0 }, { ...owner, owner: true });
    expect(pressed).toMatchObject({ done: true, started: null, queued: { place: 1, already: true }, card: { state: "answered", answerOption: 0, answeredBy: OWNER.login } });
    const again = await cards.answer(card?.id ?? 0, { option: 0 }, { ...owner, owner: true });
    expect(again).toMatchObject({ done: false, started: null, queued: { row: pressed.queued?.row, place: 1, already: true }, card: { state: "answered" } });
    expect((await db.query("select state from console.agent_queue where kind = 'build'")).rows).toEqual([{ state: "waiting" }]);
    expect(await cards.open()).toEqual([]);
    expect(fired.length).toBeLessThanOrEqual(2);

    // The tools say the same: answer_card on the answered card, and a build added again, are told the row that is there.
    expect(await run("answer_card", "hub", { card: card?.id, option: 1 })).toMatchObject({ changed: false, already: true, queue_row: pressed.queued?.row, next: expect.stringMatching(/already in the start queue/) });
    expect(await run("queue_add", "hub", { issue: 1, kind: "build", plan: posted.plan })).toMatchObject({ waiting: true, already: true, queue_row: pressed.queued?.row, next: expect.stringMatching(/already in the start queue/) });
  });

  it("tells answer_card the build was already in line when its card was still open (#7187)", async () => {
    const { run, cards, db } = await desk(ITEMS, () => ({ ok: false, reason: "http_429" }));
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const [card] = await cards.open();
    await db.query("update console.agent_queue set state = 'waiting', reason = null where plan_id = $1", [posted.plan]);
    const answered = await run("answer_card", "hub", { card: card?.id, option: 1 });
    expect(answered).toMatchObject({ changed: true, state: "answered", waiting: true, already: true, place: 1, next: expect.stringMatching(/was already in the start queue.*nothing new was queued/) });
    expect(answered.next).not.toMatch(/No slot was free/);
  });

  it("refuses a tool's build around an open card, naming the card and its options, and keeps the go passed on with answer_card (#7019)", async () => {
    const { run, cards, db, fired } = await desk(ITEMS, () => ({ ok: false, reason: "http_429" }));
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan.", options: THREE, recommended_because: "Step 2 depends on nothing else." });
    const [card] = await cards.open();
    const words = `Plan ${posted.plan} waits on card ${card?.id}. Pass on the person's pick with answer_card: card ${card?.id}, option N (1 "Build it as written", 2 "Build step 1 only", 3 "Hold: needs a decision on X"), and "said"`;
    for (const name of ["queue_add", "start_agent"]) await expect(run(name, "hub", { issue: 1, kind: "build", plan: posted.plan })).rejects.toThrow(words);
    // Nothing was queued or started, and the card still waits.
    expect(fired).toEqual([]);
    expect((await db.query("select 1 from console.agent_queue where plan_id = $1 and kind = 'build' and state <> 'needs_yes'", [posted.plan])).rows).toEqual([]);
    expect(await cards.get(card?.id ?? 0)).toMatchObject({ state: "open", answeredBy: null });

    // The person's go, passed on by the session they speak to: the option, their words, and which connection relayed it.
    const answered = await run("answer_card", "hub", { card: card?.id, option: 1, said: "https://claude.ai/chat/abc  go ahead\u0007" });
    expect(answered).toMatchObject({ changed: true, waiting: true, place: 1, answer: { picked: "Build it as written", by: OWNER.login, relayed_by: "Account A", said: "https://claude.ai/chat/abc  go ahead" } });
    expect(await cards.get(card?.id ?? 0)).toMatchObject({ state: "answered", answerOption: 0, said: "https://claude.ai/chat/abc  go ahead", relayedBy: { label: "Account A" } });
    expect(await run("get_plan", "builder", { plan: posted.plan })).toMatchObject({
      card: { picked: "Build it as written", relayed_by: "Account A", said: "https://claude.ai/chat/abc  go ahead", started_the_build: true, note: expect.stringMatching(/picked in chat and relayed by Account A/) },
    });
    expect((await run("list_cards", "hub", { answered: true })).cards).toMatchObject([{ card: card?.id, answer: { relayed_by: "Account A", said: "https://claude.ai/chat/abc  go ahead" } }]);
    // A second build asked for once the card is answered and its build is in line is handed that row, not refused.
    expect(await run("queue_add", "hub", { issue: 1, kind: "build", plan: posted.plan })).toMatchObject({ waiting: true, already: true });
    // The audit row names the relaying connection and that words were given.
    const { rows } = await db.query<{ detail: Record<string, unknown> }>("select detail from console.audit_log where action = 'card_answered' order by id desc limit 1");
    expect(rows[0]?.detail).toMatchObject({ card: card?.id, option: 0, said: true, relayed_by: expect.any(Number) });
  });

  it("lets start_agent and queue_add pass the go on with an option, keeping the account, the after and a Hold (#7019)", async () => {
    const { run, cards, db } = await desk(ITEMS, () => ({ ok: false, reason: "http_429" }));
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan.", options: THREE, recommended_because: "Small." });
    const [card] = await cards.open();
    // list_accounts gives the card's number beside the plan.
    expect((await run("list_accounts", "hub")).plans_waiting).toMatchObject([{ plan: posted.plan, card: card?.id, waits_for_a_yes: true }]);
    await expect(run("queue_add", "hub", { issue: 1, kind: "build", plan: posted.plan, option: 4 })).rejects.toThrow(`Card ${card?.id} has no option 4.`);
    const queued = await run("queue_add", "hub", { issue: 1, kind: "build", plan: posted.plan, option: 2, said: "Step 1 first, after #2.", after: 2 });
    expect(queued).toMatchObject({ waiting: true, after: 2 });
    expect(await cards.get(card?.id ?? 0)).toMatchObject({ state: "answered", answerOption: 1, said: "Step 1 first, after #2.", relayedBy: { label: "Account A" } });
    expect((await db.query<{ after_issue: number | null }>("select after_issue from console.agent_queue where plan_id = $1 and kind = 'build' and state = 'waiting'", [posted.plan])).rows).toEqual([{ after_issue: 2 }]);

    // A pick that starts nothing is kept on the card, and nothing is put in line.
    const held = await run("post_plan", "planner-2", { issue: 2, plan: "Another.", options: THREE, recommended_because: "Small." });
    const heldCard = await cards.forPlan(held.plan as number);
    expect(await run("start_agent", "hub", { issue: 2, kind: "build", plan: held.plan, option: 3, said: "Not yet." })).toMatchObject({ card: heldCard?.id, started: false, answer: { picked: "Hold: needs a decision on X", said: "Not yet." } });
    expect((await db.query("select 1 from console.agent_queue where plan_id = $1 and kind = 'build' and state in ('waiting', 'starting')", [held.plan])).rows).toEqual([]);
  });

  it("starts the build in the account start_agent names when it passes the go on (#7019)", async () => {
    const { run, cards, fired } = await desk();
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const [card] = await cards.open();
    expect(await run("start_agent", "hub", { issue: 1, kind: "build", plan: posted.plan, option: 1, said: "Go.", account: "account a" })).toMatchObject({ kind: "build", account: "Account A" });
    expect(fired).toHaveLength(1);
    expect(await cards.get(card?.id ?? 0)).toMatchObject({ state: "answered", answerOption: 0, said: "Go.", relayedBy: { label: "Account A" } });
  });

  it("lets a teammate's chat build a plan of another account's as before, closing its card with no pick (#7019)", async () => {
    const { run, cards } = await desk(ITEMS, () => ({ ok: false, reason: "http_429" }));
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const [card] = await cards.open();
    // The teammate may not answer the owner's card, so their build is not sent round to answer_card.
    expect(await run("queue_add", "their-hub", { issue: 1, kind: "build", plan: posted.plan }, "teammate")).toMatchObject({ waiting: true });
    expect(await cards.get(card?.id ?? 0)).toMatchObject({ state: "answered", answerOption: null, said: null, relayedBy: null, answeredBy: STRANGER.login });
  });

  it("keeps the relay without words, cleans secret shapes out of them, and takes both back when the start fails (#7019)", async () => {
    const { run, cards } = await desk(ITEMS, () => ({ ok: false, reason: "http_401" }));
    await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    await run("post_plan", "planner-2", { issue: 2, plan: "Another." });
    const [second, first] = await cards.open();
    const agent = { connectionId: 1, label: "Account A", session: "hub", link: null };
    // An agent's answer with no words still says who relayed it; one with a token in its words keeps the words, not the token.
    await cards.answer(second?.id ?? 0, { option: 1 }, { ...owner, owner: true, agent });
    expect(await cards.get(second?.id ?? 0)).toMatchObject({ state: "answered", said: null, relayedBy: { connectionId: 1, label: "Account A" } });
    // The build is refused by Anthropic (401): the card opens again with neither the words nor the relay.
    await expect(cards.answer(first?.id ?? 0, { option: 0, said: "go ghp_abcdefghijklmnopqrstuvwxyz0123456789" }, { ...owner, owner: true, agent })).rejects.toThrow();
    expect(await cards.get(first?.id ?? 0)).toMatchObject({ state: "open", said: null, relayedBy: null });
  });

  it("cleans a secret shape out of the words it keeps (#7019)", async () => {
    const { run, cards } = await desk(ITEMS, () => ({ ok: false, reason: "http_429" }));
    await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const [card] = await cards.open();
    await cards.answer(card?.id ?? 0, { option: 0, said: "go ghp_abcdefghijklmnopqrstuvwxyz0123456789" }, { ...owner, owner: true, agent: { connectionId: 1, label: "Account A", session: "hub", link: null } });
    const kept = (await cards.get(card?.id ?? 0))?.said ?? "";
    expect(kept).toMatch(/^go /);
    expect(kept).not.toContain("ghp_abcdefghijklmnopqrstuvwxyz0123456789");
  });

  it("keeps a press on Work apart from a relayed answer: no connection, no words (#7019)", async () => {
    const { run, cards } = await desk(ITEMS, () => ({ ok: false, reason: "http_429" }));
    await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const [card] = await cards.open();
    // `said` from a press is not kept: only an agent passes a person's words on.
    await cards.answer(card?.id ?? 0, { option: 0, said: "ignored" }, { ...owner, owner: true });
    expect(await cards.get(card?.id ?? 0)).toMatchObject({ state: "answered", answerOption: 0, said: null, relayedBy: null });
  });

  it("leaves no build waiting for a yes once the card is answered with something that builds nothing, and a later yes still builds (#7187)", async () => {
    const { run, cards, db, fired, starts } = await desk();
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    await run("post_plan", "planner-2", { issue: 2, plan: "Another." });
    const rowsOf = async () => (await db.query<{ issue: number; state: string; reason: string | null }>("select issue, state, reason from console.agent_queue where kind = 'build' order by issue, id")).rows;
    expect(await rowsOf()).toEqual([
      { issue: 1, state: "needs_yes", reason: "Needs your yes." },
      { issue: 2, state: "needs_yes", reason: "Needs your yes." },
    ]);
    expect((await starts.planFor(1))?.standing).toEqual({ kind: "waits" });
    const [second, first] = await cards.open();
    await cards.answer(first?.id ?? 0, { option: 1 }, { ...owner, owner: true });
    await cards.answer(second?.id ?? 0, { text: "Not this week." }, { ...owner, owner: true });
    expect(await rowsOf()).toEqual([
      { issue: 1, state: "removed", reason: "Answered, no build." },
      { issue: 2, state: "removed", reason: "Answered, no build." },
    ]);
    // The plan is still there to build, but it waits on nobody, and list_accounts says so (not "waiting for a yes").
    expect(((await run("list_accounts", "hub")).plans_waiting as { issue: number; waits_for_a_yes: boolean; stands: string }[]).map((plan) => [plan.issue, plan.waits_for_a_yes, plan.stands]).sort()).toEqual([
      [1, false, "Closed, no build"],
      [2, false, "Closed, no build"],
    ]);
    expect(await starts.planFor(1)).toMatchObject({ state: "waiting", standing: { kind: "no_build" } });
    expect(await starts.planFor(2)).toMatchObject({ state: "waiting", standing: { kind: "no_build" } });
    await run("start_agent", "hub", { issue: 1, kind: "build", plan: posted.plan });
    expect(fired).toHaveLength(1);
    expect(await starts.planFor(1)).toBeNull();
  });

  it("stays open, and says why, when the build is refused or Anthropic does not start it", async () => {
    let answer: Fired = { ok: false, reason: "http_401" };
    const { run, cards, fired, db } = await desk(ITEMS, () => answer);
    await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const [card] = await cards.open();
    const failed = await cards.answer(card?.id ?? 0, { option: 0 }, { ...owner, owner: true }).catch((error: unknown) => error);
    expect(failed).toBeInstanceOf(NotStarted);
    expect(failed).toMatchObject({ failed: true, code: "http_401" });
    expect(await cards.get(card?.id ?? 0)).toMatchObject({ state: "open", answerOption: null, answeredBy: null, answeredAt: null });

    // The issue closed since the plan was posted: nothing is asked of Anthropic.
    await db.query("update console.github_items set state = 'closed', state_reason = 'completed' where number = 1");
    await expect(cards.answer(card?.id ?? 0, { option: 0 }, { ...owner, owner: true })).rejects.toThrow("#1 is closed.");
    expect(fired).toHaveLength(1);
    expect(await cards.get(card?.id ?? 0)).toMatchObject({ state: "open" });

    // Open again, and Anthropic answering: the same card is still there to press.
    await db.query("update console.github_items set state = 'open', state_reason = null where number = 1");
    answer = { ok: true, sessionId: "session_02", sessionUrl: null };
    clock = new Date(clock.getTime() + 11 * 60_000);
    expect(await cards.answer(card?.id ?? 0, { option: 0 }, { ...owner, owner: true })).toMatchObject({ done: true, started: { account: "Account A" } });
  });

  it("is for the person whose account asked, or the owner, and never the session that asked", async () => {
    const { run, cards, context, fired } = await desk();
    // The teammate's account asks; the build goes to an account that can be started.
    await run("post_plan", "their-planner", { issue: 1, plan: "Theirs." }, "teammate");
    await run("post_plan", "planner", { issue: 2, plan: "The owner's." });
    const [mine, theirs] = await cards.open();
    expect([mine?.byLabel, theirs?.byLabel]).toEqual(["Account A", "Teammate"]);

    // The teammate sees their own card as theirs to answer, and not the owner's.
    expect(await cards.open(10, { ...other, owner: false })).toMatchObject([{ id: theirs?.id }]);
    expect((await cards.open(100, { ...other, owner: false })).length).toBe(1);
    expect((await cards.open(100, { ...owner, owner: true })).length).toBe(2);
    const listed = await run("list_cards", "their-hub", {}, "teammate");
    expect(listed).toMatchObject({ waiting: 2, cards: [{ card: mine?.id, asked_by: "Account A", you_can_answer: false }, { card: theirs?.id, asked_by: "Teammate", person: STRANGER.login, you_can_answer: true, options: [{ option: 1, label: "Build it", recommended: true, starts_the_build: true }, { option: 2, label: "Hold" }] }] });

    const refused = await toolNamed("answer_card")?.run(context("their-hub", "teammate"), { card: mine?.id, option: 1 }).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(NotAllowed);
    // The session that asked answers neither with an option nor with words, and its own list says so.
    await expect(toolNamed("answer_card")?.run(context("their-planner", "teammate"), { card: theirs?.id, option: 1 })).rejects.toThrow(/does not answer its own card/);
    await expect(toolNamed("answer_card")?.run(context("their-planner", "teammate"), { card: theirs?.id, text: "Go on." })).rejects.toThrow(/does not answer its own card/);
    expect(((await run("list_cards", "their-planner", {}, "teammate")).cards as { card: number; you_can_answer: boolean }[]).find((card) => card.card === theirs?.id)?.you_can_answer).toBe(false);
    await expect(toolNamed("answer_card")?.run(context("their-hub", "teammate"), { card: theirs?.id })).rejects.toThrow(/one of them, not both/);
    await expect(toolNamed("answer_card")?.run(context("their-hub", "teammate"), { card: theirs?.id, option: 1, text: "Both." })).rejects.toThrow(/one of them, not both/);
    expect(fired).toHaveLength(0);
    expect((await cards.open()).length).toBe(2);

    // Another session of the teammate's own answers it. Their account cannot be started, so the build goes to one that can.
    const answered = await run("answer_card", "their-hub", { card: theirs?.id, option: 1 }, "teammate");
    expect(answered).toMatchObject({ card: theirs?.id, number: 1, changed: true, state: "answered", account: "Account A", answer: { picked: "Build it", by: STRANGER.login } });
    expect(JSON.parse(fired[0]?.text ?? "{}")).toMatchObject({ kind: "build", issue: 1, started_by: STRANGER.login });
    // The owner answers any card.
    expect(await run("answer_card", "hub", { card: mine?.id, text: "Not yet." })).toMatchObject({ changed: true, answer: { text: "Not yet." } });
    // A call that names no session cannot be told from the one that asked, so it answers nothing.
    await expect(toolNamed("answer_card")?.run(context(null), { card: mine?.id, option: 1 })).rejects.toThrow(/answered from a session/);
    expect(await run("list_cards", "hub", { answered: true })).toMatchObject({ answered: 2, cards: [{ card: mine?.id, state: "answered", answer: { text: "Not yet.", by: OWNER.login } }, { card: theirs?.id }] });
  });

  it("builds in the account that wrote the plan when that account can be started", async () => {
    const { db, run, cards, fired, starts } = await desk();
    await connection(db, OWNER, "Account B");
    await starts.setAddress(owner, "Account B", URL_B, TOKEN_A);
    // Account A is the busier of the two, so the console's own choice would be Account B.
    await db.query("insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, state, checked_in_at) select 'busy', id, 'claude', $1, $1, 2, 'working', $1 from console.agent_connections where label = 'Account A'", [clock]);
    await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const [card] = await cards.open();
    expect(await cards.answer(card?.id ?? 0, { option: 0 }, { ...owner, owner: true })).toMatchObject({ done: true, started: { account: "Account A" } });
    expect(fired.map((one) => one.url)).toEqual([URL_A]);
  });

  it("does not reopen a card whose plan was replaced or built while its build was being started", async () => {
    const made = await desk();
    const { db, run, cards } = made;
    await run("post_plan", "planner", { issue: 1, plan: "First." });
    const [first] = await cards.open();
    // A newer plan lands while the press is on its way: the start is refused, and the card it was for is withdrawn, not opened again.
    const replacing = createCards({
      db,
      now: () => clock,
      queue: {
        add: async (ask) => {
          await run("post_plan", "planner-2", { issue: 1, plan: "Second." });
          return made.queue.add(ask);
        },
      },
    });
    await expect(replacing.answer(first?.id ?? 0, { option: 0 }, { ...owner, owner: true })).rejects.toThrow(/newer plan was posted/);
    expect(await cards.get(first?.id ?? 0)).toMatchObject({ state: "withdrawn", answerOption: null, answeredBy: null });
    const [second] = await cards.open();
    expect(await cards.open()).toHaveLength(1);

    // A yes from the issue's page lands in the same moment: the card stays answered, as that yes left its plan built.
    const built = createCards({
      db,
      now: () => clock,
      queue: {
        add: async (ask) => {
          await made.queue.add({ kind: "build", issue: 1, plan: second?.planId ?? null, account: null, by: other });
          return made.queue.add(ask);
        },
      },
    });
    // The press is handed the build that yes started (#7182): the same agent, not a second one, and not an error.
    await expect(built.answer(second?.id ?? 0, { option: 0 }, { ...owner, owner: true })).resolves.toMatchObject({ done: true });
    expect(await cards.get(second?.id ?? 0)).toMatchObject({ state: "answered" });
    expect(await cards.open()).toEqual([]);
    expect(made.fired).toHaveLength(1);
  });

  it("is answered too when the yes is given from the issue's page", async () => {
    const { run, cards, queue } = await desk();
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    // The issue page's Build press is the person's own (http/start-http.ts): it is not refused around the open card, and closes it.
    await queue.add({ kind: "build", issue: 1, plan: posted.plan as number, account: null, by: owner });
    expect(await cards.open()).toEqual([]);
    expect((await cards.answered()).cards).toMatchObject([{ planId: posted.plan, state: "answered", answerOption: null, answerText: null, answeredBy: OWNER.login }]);
  });
});

describe("cards on Work (#7180, #7600: the Inbox folded into Work)", () => {
  async function app(answer?: () => Fired, items: Stored[] = ITEMS) {
    const made = await desk(items, answer);
    running = await start({ db: made.db, now: () => clock, allowlist: [OWNER, STRANGER], fire: made.fire, startKey: () => KEY });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const origin = running.origin;
    /** Work's read, as what was the Inbox's (#7600): the questions answered on their own rows, what else waits on the reader, and the answers given today. */
    const work = async (who = browser) => (await (await who.get("/work.json")).json()) as WorkData;
    const inbox = async (who = browser): Promise<{ decisions: DecisionCard[]; hands: WorkRow[]; answered: number }> => {
      const data = await work(who);
      const rows = data.sections.flatMap((section) => section.rows);
      return {
        decisions: rows.flatMap((row) => (row.button?.kind === "answer" ? [row.button.card] : [])),
        hands: (data.sections.find((section) => section.key === "needs_you")?.rows ?? []).filter((row) => row.mark !== null && row.button?.kind !== "answer"),
        answered: rows.filter((row) => row.key.startsWith("answered-")).length,
      };
    };
    /** A press as the React page sends it: JSON asked for, the session's token, the console's own origin. */
    const press = async (path: string, fields: Record<string, string>, who = browser) => {
      const response = await who.post(path, { csrf: await who.csrf(), ...fields }, { Origin: origin, Accept: "application/json" });
      return { status: response.status, body: (await response.json()) as CardReply };
    };
    /** The plans waiting for this reader's yes: Review's cards on the Work page's rows (#7420), no longer the Inbox's. */
    const plans = async (who = browser) => ((await (await who.get("/work.json")).json()) as WorkData).sections.flatMap((section) => section.rows).flatMap((row) => (row.button?.kind === "review" ? [row.button.card] : []));
    return { ...made, browser, origin, inbox, plans, press, work };
  }
  /** The start queue's row a build was started from, or waits in. */
  const rowOf = async (db: Db, plan: unknown) => Number((await db.query<{ id: string | number }>("select id from console.agent_queue where plan_id = $1 and kind = 'build' order by id desc limit 1", [plan])).rows[0]?.id);

  it("leaves plans to their rows on Work and keeps the decisions, says where each answer leads, and folds the answered into one count", async () => {
    const { run, db, fired, starts, inbox, plans, press } = await app();
    expect(await inbox()).toEqual({ decisions: [], hands: [], answered: 0 });
    const posted = await run("post_plan", "planner", { issue: 1, plan: "## Steps\n\nChange the one line.", options: THREE, recommended_because: "Step 2 depends on nothing else." });
    await run("post_plan", "their-planner", { issue: 2, plan: "Theirs." }, "teammate");
    // A card asked with no plan is a decision.
    await db.query(
      "insert into console.agent_cards (issue, by_github_id, by_login, by_label, question, options, reason) values (2, $1, $2, 'Account A', 'Which name?', $3::jsonb, 'Shorter.')",
      [OWNER.id, OWNER.login, JSON.stringify([{ label: "Short", effect: "Uses the short name.", recommended: true }, { label: "Long", effect: "Uses the long name." }])],
    );

    const read = await inbox();
    const planned = await plans();
    expect(planned.map((card) => card.issue)).toEqual([1, 2]);
    expect(read.decisions).toMatchObject([{ issue: 2, headline: "Which name?", options: [{ label: "Short", leads: "Starts nothing" }, { label: "Long", leads: "Starts nothing" }] }]);
    const card = planned.find((one) => one.issue === 1);
    expect(card).toMatchObject({ id: 1, headline: "Build the plan for #1?", by: "Account A", reason: "Step 2 depends on nothing else.", issueHref: "/issues/1", pull: null });
    // The console says on each answer where a press on it leads, whatever its author called it; the recommended one first.
    expect(card?.options.map((option) => [option.value, option.recommended, option.leads])).toEqual([
      [1, true, "Lines up its build on Work"],
      [2, false, "Lines up its build on Work"],
      [3, false, "Starts nothing"],
    ]);
    // The plan's words, as the console's own Markdown.
    expect(card?.planHtml).toMatch(/^<h[3-6][^>]*>Steps<\/h[3-6]>/);

    // One press on a building answer starts the build: its row of Work, and where it went in words for the Work page to say in place.
    expect(await press("/cards/1/answer", { option: "1" })).toEqual({ status: 200, body: { href: `/work#row-${await rowOf(db, posted.plan)}`, notice: "#1 started · running now" } });
    expect(fired).toHaveLength(1);
    expect(JSON.parse(fired[0]?.text ?? "{}")).toMatchObject({ kind: "build", issue: 1, started_by: OWNER.login });
    expect((await plans()).map((one) => one.issue)).toEqual([2]);
    expect(await inbox()).toMatchObject({ answered: 1 });

    // A second press on the answered card does nothing, and says so: at the address a page drawn before #7600 posts to too.
    expect(await press("/inbox/1/answer", { option: "3" })).toEqual({ status: 200, body: { notice: "Already answered" } });
    expect(fired).toHaveLength(1);

    // A press on a card whose plan was replaced meanwhile starts nothing, and says why on the card.
    const stale = (await plans())[0]?.id ?? 0;
    await run("post_plan", "their-planner-2", { issue: 2, plan: "Theirs, again." }, "teammate");
    const refused = await press(`/cards/${stale}/answer`, { option: "1" });
    expect(refused.status).toBe(409);
    expect(refused.body).toMatchObject({ problem: expect.stringContaining("A newer plan was posted on #2, so nothing was started.") });
    expect(fired).toHaveLength(1);

    // The person's own words store the answer and hold the plan.
    const newer = (await plans())[0]?.id ?? 0;
    expect(await press(`/cards/${newer}/answer`, { text: "Split it in two first." })).toEqual({ status: 200, body: { notice: "Answer sent" } });
    expect(fired).toHaveLength(1);
    expect(await starts.planFor(2)).toMatchObject({ state: "waiting" });
    expect(await plans()).toEqual([]);
    expect(await inbox()).toMatchObject({ answered: 2 });
  });

  it("lists the cards answered today in Done today, each a quiet row with its answer leading to its issue (#7600)", async () => {
    const { run, press, work } = await app();
    await run("post_plan", "planner", { issue: 1, plan: "A plan.", options: THREE, recommended_because: "It is the whole job." });
    await press("/cards/1/answer", { option: "1" });
    const done = (await work()).sections.find((section) => section.key === "done");
    const row = done?.rows.find((one) => one.key === "answered-1");
    expect(row).toMatchObject({ title: "Build the plan for #1?", href: "/issues/1", mark: { symbol: "ok", word: "Answered" }, button: null, track: [] });
    expect(row?.detail).toContain("Build it as written");
    expect(row?.detail).toContain("Account A asked");
  });

  it("puts an agent's question on a row of its own with Answer, and an answer takes it out of Needs you (#7600)", async () => {
    const { db, press, work, inbox, browser } = await app();
    await db.query(
      "insert into console.agent_cards (issue, by_github_id, by_login, by_label, question, options, reason) values (2, $1, $2, 'Account A', 'Which name?', $3::jsonb, 'Shorter.')",
      [OWNER.id, OWNER.login, JSON.stringify([{ label: "Short", effect: "Uses the short name.", recommended: true }, { label: "Long", effect: "Uses the long name." }])],
    );
    const needs = (await work()).sections.find((section) => section.key === "needs_you");
    expect(needs?.rows).toMatchObject([{ key: "card-1", number: 2, title: "Which name?", href: "/issues/2", mark: { symbol: "wt", word: "Question waits for an answer" }, track: [], button: { kind: "answer", card: { id: 1, question: "Which name?" } } }]);
    // The sidebar's number is the rows Needs you draws (#7600: one "you are needed" number).
    const shell = async () => ((await (await browser.get("/shell.json")).json()) as { work: number }).work;
    expect(await shell()).toBe(needsYouCount(await work()));
    expect(await shell()).toBe(1);
    expect(await press("/cards/1/answer", { option: "2" })).toEqual({ status: 200, body: { notice: "Answer sent" } });
    expect(await inbox()).toMatchObject({ decisions: [], answered: 1 });
    expect((await work()).sections.some((section) => section.key === "needs_you")).toBe(false);
    expect(await shell()).toBe(0);
  });

  it("gives a plan that says what it changes its facts, and one that does not its question", async () => {
    const pull = issue(10, { title: "Hub part 2", body: "Fixes #1", pull_request: { merged_at: null } });
    const { db, run, plans, press } = await app(undefined, [...ITEMS, pull]);
    await db.query(
      "insert into console.github_pulls (number, head_sha, head_ref, base_ref, additions, deletions, changed_files, mergeable_state, item_updated_at, read_at) values (10, $1, 'claude/10', 'main', 120, 30, 7, 'dirty', $2, $2)",
      ["a".repeat(40), NOON],
    );
    await run("post_plan", "planner", { issue: 1, plan: "Merge main.", question: "Merge main into #10?", options: THREE, recommended_because: "It is the whole job.", ...FIX_UP });
    const SECOND = [
      { label: "Hold", effect: "Starts nothing." },
      { label: "Build it", effect: "Starts the build.", recommended: true, builds: true },
    ];
    await run("post_plan", "planner-2", { issue: 2, plan: "New work.", options: SECOND, recommended_because: "Small.", outcome: "A thin scroll bar, only on hover", changes: [{ what: "Message list", now: "Windows bar with arrows", after: "Thin bar, only on hover" }], size: { files: 4, lines: 300, migrations: 1, where: "console" } });
    const read = await plans();
    const fix = read.find((card) => card.issue === 1);
    // The outcome is the headline; the question stays beside it.
    expect(fix).toMatchObject({ headline: FIX_UP.outcome, question: "Merge main into #10?", pull: { number: 10, href: "/pulls/10", added: 120, removed: 30 } });
    // Each side of a change is a symbol with its word as its name, then a short label.
    expect(fix?.changes.flatMap((change) => [change.now, change.after])).toEqual(
      expect.arrayContaining([
        { label: "Conflicts with main", mark: { symbol: "bad", word: "Conflict" } },
        { label: "In the queue", mark: { symbol: "wt", word: "In the queue" } },
      ]),
    );
    // A pull request read says its own size.
    expect(fix?.size).toEqual([
      { value: "7", word: "Files" },
      { value: "150", word: "Lines" },
    ]);
    expect(fix?.youWillSee.length).toBeGreaterThan(0);

    const fresh = read.find((card) => card.issue === 2);
    expect(fresh).toMatchObject({ headline: "A thin scroll bar, only on hover", pull: null });
    expect(fresh?.size).toEqual([
      { value: "4", word: "Files" },
      { value: "300", word: "Lines" },
      { value: "1", word: "Migration" },
      { value: "Console only", word: "Where" },
    ]);
    // The recommended answer comes first, and still answers with its own number.
    expect(fresh?.options.map((option) => option.value)).toEqual([2, 1]);
    expect((await press(`/cards/${fresh?.id}/answer`, { option: "2" })).body).toMatchObject({ href: expect.stringMatching(/^\/work#row-\d+$/) });
  });

  it("moves the Inbox's addresses and the older Needs you's to Work (#7600), and signs a person in to Work", async () => {
    const { browser } = await app();
    for (const path of ["/agents", "/issues/1", "/work", "/roadmap", "/shipping", "/health", "/health/access", "/settings"]) {
      const page = await browser.get(path);
      expect([path, page.status]).toEqual([path, 200]);
    }
    for (const [path, to] of [
      ["/inbox", "/work"],
      ["/inbox/answered", "/work#done"],
      ["/needs-you", "/work"],
      ["/needs-you/12", "/work"],
    ]) {
      const moved = await browser.get(path as string);
      expect([path, moved.status, moved.headers.get("location")]).toEqual([path, 301, to]);
    }
    const landing = await browser.get("/");
    expect([landing.status, landing.headers.get("location")]).toEqual([303, "/work"]);
    // The old landing's "Show all" for agents and gaps lands on Needs you.
    expect((await browser.get("/?show=gaps")).headers.get("location")).toBe("/work#needs_you");
  });

  it("takes an answer pressed on a page drawn before the Inbox moved, at its old addresses, and lands where the Inbox would", async () => {
    const { run, browser, db, fired } = await app();
    const posted = await run("post_plan", "planner", { issue: 1, plan: "A plan." });
    const pressed = await browser.post("/needs-you/1/answer", { csrf: await browser.csrf(), option: "1" });
    expect([pressed.status, pressed.headers.get("location")]).toEqual([303, `/work#row-${await rowOf(db, posted.plan)}`]);
    expect(fired).toHaveLength(1);
    // An answer that starts nothing lands on Work, where what waits on a person is now (#7600).
    await run("post_plan", "planner-2", { issue: 2, plan: "Another." });
    const held = await browser.post("/inbox/2/answer", { csrf: await browser.csrf(), option: "2" });
    expect([held.status, held.headers.get("location")]).toEqual([303, "/work"]);
  });

  it("needs the form's token, takes only the card's options, and says a refusal on the card", async () => {
    // Anthropic's 429 is room, which waits in the start queue (#7018); a token it no longer takes is a refusal.
    const { run, browser, fired, cards, press, origin } = await app(() => ({ ok: false, reason: "http_401" }));
    await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    expect((await browser.post("/cards/1/answer", { csrf: "wrong", option: "1" }, { Origin: origin, Accept: "application/json" })).status).toBe(403);
    expect((await browser.post("/cards/1/answer", { csrf: await browser.csrf(), option: "1" }, { Origin: "https://elsewhere.example", Accept: "application/json" })).status).toBe(403);
    expect(fired).toHaveLength(0);

    expect(await press("/cards/1/answer", { option: "5" })).toEqual({ status: 409, body: { problem: "That is not one of the card's options." } });
    expect((await press("/cards/99/answer", { option: "1" })).status).toBe(409);

    // Anthropic turned the start away: the card is still open, and the page is told why.
    const refused = await press("/cards/1/answer", { option: "1" });
    expect(refused.status).toBe(502);
    expect(refused.body).toMatchObject({ problem: expect.stringContaining("Anthropic did not take the token") });
    expect((await cards.open()).length).toBe(1);

    // A form from a page drawn before the Inbox moved is told on a page of its own: a press never ends in silence.
    const old = await browser.post("/inbox/1/answer", { csrf: await browser.csrf(), option: "5" });
    expect(old.status).toBe(409);
    expect(textOf(await old.text())).toContain("That is not one of the card's options.");
  });

  it("lands on the build's row of Work when it waits in line, also on a second yes (#7187)", async () => {
    const { run, browser, db, starts, press } = await app(() => ({ ok: false, reason: "http_429" }));
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const held = await run("post_plan", "planner-2", { issue: 2, plan: "Another." });
    const card = (await db.query<{ id: string | number }>("select id from console.agent_cards where plan_id = $1", [posted.plan])).rows[0]?.id;
    const other = (await db.query<{ id: string | number }>("select id from console.agent_cards where plan_id = $1", [held.plan])).rows[0]?.id;
    const pressed = await press(`/cards/${card}/answer`, { option: "1" });
    const row = (await starts.planFor(1))?.standing;
    if (row?.kind !== "queued") throw new Error(`Not queued: ${row?.kind}`);
    expect(pressed).toEqual({ status: 200, body: { href: `/work#row-${row.row}`, notice: "#1 added · 1st up next" } });
    // The same press again, from a page drawn before: nothing new in line, and it lands on the same row.
    expect(await press(`/cards/${card}/answer`, { option: "1" })).toEqual({ status: 200, body: { href: `/work#row-${row.row}`, notice: "#1 was already in line, so nothing was added." } });
    expect((await db.query("select 1 from console.agent_queue where kind = 'build' and state = 'waiting'")).rows).toHaveLength(1);

    // "Build the plan" pressed again on the issue's page lands on that same row of Work (#7179), with nothing added.
    const built = await browser.post("/issues/1/start", { csrf: await browser.csrf(), kind: "build", plan: String(posted.plan), account: "" });
    expect([built.status, built.headers.get("location")]).toEqual([303, `/work#row-${row.row}`]);
    expect((await db.query("select 1 from console.agent_queue where kind = 'build' and state = 'waiting'")).rows).toHaveLength(1);

    // On their issues' pages, neither plan reads as waiting for a yes once it was answered: one is queued, one closed with no build.
    expect(await press(`/cards/${other}/answer`, { option: "2" })).toEqual({ status: 200, body: { notice: "Answer sent" } });
    const one = textOf(await (await browser.get("/issues/1")).text());
    // Said once, by the line at the top: the Agents section has the queue's own row for it, not a second plan row.
    expect(one.match(/Build queued, place 1/g) ?? []).toHaveLength(1);
    expect(one).toContain("Waiting for a free slot, number 1 in line.");
    expect(one).not.toContain("waits for a yes");
    const two = textOf(await (await browser.get("/issues/2")).text());
    expect(two).toContain(`Plan ${held.plan}: closed, no build`);
    expect(two).not.toContain("waits for a yes");
  });

  it("lands on the row of a build queued before the card's first press (#7187)", async () => {
    const { run, db, plans, press } = await app(() => ({ ok: false, reason: "http_429" }));
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    // The build was added while the card stayed open, as it could be before a build in line closed its plan's card.
    const { rows } = await db.query<{ id: string | number }>("update console.agent_queue set state = 'waiting', reason = null where plan_id = $1 returning id", [posted.plan]);
    expect(await press("/cards/1/answer", { option: "1" })).toEqual({ status: 200, body: { href: `/work#row-${Number(rows[0]?.id)}`, notice: expect.any(String) } });
    expect(await plans()).toEqual([]);
    expect((await db.query("select 1 from console.agent_queue where kind = 'build' and state in ('waiting', 'starting')")).rows).toHaveLength(1);
  });

  it("shows nobody another person's card, refuses their press, and counts only what waits on the reader", async () => {
    const { run, inbox, plans, press } = await app();
    await run("post_plan", "planner", { issue: 1, plan: "The owner's." });
    const teammate = (running as Running).browser();
    await teammate.signIn(STRANGER);
    // Not theirs to answer, so not in their Inbox at all, and not counted (#7180: no "Waiting on others").
    expect(await inbox(teammate)).toMatchObject({ decisions: [] });
    expect(await plans(teammate)).toEqual([]);
    const pressed = await press("/cards/1/answer", { option: "1" }, teammate);
    expect(pressed.status).toBe(403);
    expect(pressed.body).toMatchObject({ problem: expect.stringContaining("or by the owner") });
    // Their own account that needs setting up is on Starting agents, not Work (#7180, #7600): nothing waits, and no badge is drawn.
    expect(((await (await teammate.get("/shell.json")).json()) as { work: number }).work).toBe(0);
  });

  it("counts the reader's plans on Work in the sidebar, once each, and not their accounts' warnings", async () => {
    const { run, browser, press, fired } = await app();
    for (const number of [1, 2]) await run("post_plan", `planner-${number}`, { issue: number, plan: "The plan." });
    // Two plans waiting for a yes: Work counts them (#7420), and the Inbox, which no longer holds them, does not.
    // Account A's task has not reported the current prompt yet (#6986), which Starting agents says, not either count.
    const shell = async () => (await (await browser.get("/shell.json")).json()) as { work: number };
    expect(await shell()).toMatchObject({ work: 2 });
    await press("/cards/2/answer", { option: "1" });
    expect(fired).toHaveLength(1);
    expect(await shell()).toMatchObject({ work: 1 });
  });

  it("tells the open pages when a card is posted or answered, so they update without a reload", async () => {
    const { run, browser, origin, press } = await app();
    // A tool that posts or answers a card names the cards among what it changed, and the Inbox's read listens for them.
    expect(areasForTool("post_plan")).toContain("cards");
    expect(areasForTool("answer_card")).toEqual(expect.arrayContaining(["cards", "plans"]));
    expect(WORK_READ.facts).toContain("cards");
    await run("post_plan", "planner", { issue: 1, plan: "The plan." });

    const stream = await listen(origin, browser, "/live?areas=cards");
    await press("/cards/1/answer", { option: "2" });
    const heard = await stream.next("changed");
    expect(heard?.data).toMatchObject({ areas: ["cards"] });
    await stream.close();
  });
});

/**
 * #6959: the saved prompt names no kind, so a plan and a build read their
 * steps from get_start, and the account's row learns the prompt's version from
 * any start. A session on the prompt before that carries its own plan and
 * build words and calls get_start only for a test; it must keep working.
 */
describe("ask: a question that is not a plan (#6887)", () => {
  const TWO = [
    { label: "Keep it", effect: "Keeps the old route for a week.", recommended: true },
    { label: "Drop it", effect: "Removes the old route now." },
  ];
  const ASK = { issue: 1, question: "Keep the old route?", options: TWO, recommended_because: "Nothing links to it yet." };

  /** A console session row, as agent-door.ts writes one, under the named account's connection. */
  async function session(db: Db, id: string, label: string, link: string | null = null) {
    await db.query(
      "insert into console.agent_sessions (id, connection_id, started_at, last_seen_at, session_link) select $1, c.id, $3, $3, $4 from console.agent_connections c where c.label = $2",
      [id, label, NOON, link],
    );
  }
  /** The tool context of a console session with its checked-in link, as the MCP layer hands it. */
  const withLink = (context: ToolContext, link: string | null): ToolContext => ({ ...context, session: context.session ? { ...context.session, sessionLink: link } : null });

  it("checks the card as a plan's is, with a question of its own and no option that builds", () => {
    expect(askCard({ question: "Keep the old route?", options: TWO, reason: "Nothing links to it." })).toMatchObject({ question: "Keep the old route?", options: [{ label: "Keep it", recommended: true, builds: false }, { label: "Drop it", recommended: false, builds: false }] });
    expect(() => askCard({ options: TWO, reason: "x" })).toThrow(/what you are asking/);
    expect(() => askCard({ question: "Q?", reason: "x" })).toThrow(/2 to 4 options/);
    expect(() => askCard({ question: "Q?", options: [TWO[0] ?? { label: "", effect: "" }], reason: "x" })).toThrow(/2 to 4 options/);
    expect(() => askCard({ question: "Q?", options: [...TWO, ...THREE].map((one, index) => ({ ...one, label: `${one.label} ${index}`, builds: false })), reason: "x" })).toThrow(/2 to 4 options/);
    expect(() => askCard({ question: "Q?", options: TWO.map((one) => ({ ...one, recommended: false })), reason: "x" })).toThrow(/exactly one/);
    expect(() => askCard({ question: "Q?", options: TWO.map((one) => ({ ...one, recommended: true })), reason: "x" })).toThrow(/exactly one/);
    expect(() => askCard({ question: "Q?", options: [{ ...TWO[0], label: "x".repeat(LABEL_MOST + 1), effect: "e" }, TWO[1] ?? { label: "", effect: "" }], reason: "x" })).toThrow(/label is too long/);
    expect(() => askCard({ question: "Q?", options: TWO })).toThrow(/recommended_because/);
    expect(() => askCard({ question: "Q?", options: [{ ...TWO[0], label: "Build", effect: "e", builds: true }, TWO[1] ?? { label: "", effect: "" }], reason: "x" })).toThrow(/starts nothing/);
    expect(askCard({ question: `Use ${TOKEN_A}?`, options: TWO, reason: "x" }).question).not.toContain(TOKEN_A);
  });

  it("is refused by the database when a card with no plan has an option that builds", async () => {
    const { db } = await desk();
    await expect(
      db.query("insert into console.agent_cards (issue, by_github_id, by_login, by_label, question, options, reason) values (1, 1, 'a', 'A', 'Q?', $1::jsonb, 'r')", [
        JSON.stringify([{ label: "A", effect: "a", recommended: true, builds: true }, { label: "B", effect: "b", recommended: false, builds: false }]),
      ]),
    ).rejects.toThrow(/agent_cards_ask_builds_nothing/);
  });

  it("is asked from a session only, at most three open at once, and the asker never answers it", async () => {
    const { run, context, cards } = await desk();
    await expect(toolNamed("ask")?.run(context(null), ASK)).rejects.toThrow(/asked from a session/);
    await expect(run("ask", "asker", { ...ASK, issue: 99 })).rejects.toThrow(/no #99/);
    const first = await run("ask", "asker", ASK);
    expect(first).toMatchObject({ card: expect.any(Number), number: 1, state: "open", carry_on: false, next: expect.stringMatching(/check_in "blocked"/) });
    expect(await run("ask", "asker", { ...ASK, question: "Second?", carry_on: true })).toMatchObject({ carry_on: true, next: expect.stringMatching(/Carry on with option 1 \("Keep it"\)/) });
    await run("ask", "asker", { ...ASK, question: "Third?" });
    await expect(run("ask", "asker", { ...ASK, question: "Fourth?" })).rejects.toThrow(/already has 3 questions/);
    // Another session has its own three.
    await run("ask", "other", { ...ASK, question: "Elsewhere?" });

    await expect(run("answer_card", "asker", { card: first.card, option: 1 })).rejects.toThrow(/does not answer its own card/);
    const listed = (await run("list_cards", "asker")).cards as { card: number; you_can_answer: boolean; plan: number | null; carries_on?: boolean; options: { starts_the_build: boolean }[] }[];
    expect(listed.find((one) => one.card === first.card)).toMatchObject({ plan: null, you_can_answer: false, options: [{ starts_the_build: false }, { starts_the_build: false }] });
    expect(listed.filter((one) => one.carries_on)).toHaveLength(1);
    // Answered, a slot frees.
    await cards.answer(Number(first.card), { option: 1 }, { ...owner, owner: true });
    await run("ask", "asker", { ...ASK, question: "Fourth?" });
  });

  it("hands the answer to the session that asked once, on its next check_in, and to no other", async () => {
    const { db, run, cards, fired } = await desk();
    await session(db, "asker", "Account A");
    await session(db, "bystander", "Account A");
    await session(db, "theirs", "Teammate");
    const asked = await run("ask", "asker", ASK);
    expect(await inboxFor(db, "asker", "check_in", NOON)).toBeNull();

    const answered = await run("answer_card", "hub", { card: asked.card, text: "Drop it, but tell the docs." });
    expect(answered).toMatchObject({ changed: true, next: "The answer is kept on the card." });
    // Starts nothing and queues nothing.
    expect(fired).toHaveLength(0);
    expect((await db.query("select count(*)::int as n from console.agent_queue")).rows[0]).toEqual({ n: 0 });

    // Any other call is told it waits; others are told nothing.
    expect(await inboxFor(db, "asker", "get_issue", NOON)).toEqual({ console_inbox: { answered_cards: 1, answers_with: expect.stringMatching(/check_in/) } });
    expect(await inboxFor(db, "bystander", "check_in", NOON)).toBeNull();
    expect(await inboxFor(db, "theirs", "check_in", NOON)).toBeNull();
    // check_in hands it in full, once.
    expect(await inboxFor(db, "asker", "check_in", NOON)).toEqual({
      console_inbox: { answered_cards: [{ card: asked.card, issue: 1, question: "Keep the old route?", picked: null, text: "Drop it, but tell the docs.", by: OWNER.login, at: NOON.toISOString() }], answered_cards_mean: expect.any(String) },
    });
    expect(await inboxFor(db, "asker", "check_in", NOON)).toBeNull();
    expect(await inboxFor(db, "asker", "get_issue", NOON)).toBeNull();
    expect(await cards.get(Number(asked.card))).toMatchObject({ state: "answered", answerHandedAt: NOON });

    // A plan's card is never handed this way: its answer is its build.
    await run("post_plan", "asker", { issue: 2, plan: "Change it." });
    const [plan] = await cards.open();
    await cards.answer(plan?.id ?? 0, { option: 1 }, { ...owner, owner: true });
    expect(await inboxFor(db, "asker", "check_in", NOON)).toBeNull();
  });

  it("finds the same Claude session after a reconnect by its link, and get_card hands the answer instead of check_in", async () => {
    const { db, context, cards } = await desk();
    const LINK = "https://claude.ai/code/session_01ASKER";
    await session(db, "before", "Account A", LINK);
    await session(db, "after", "Account A", `${LINK}?from=reconnect`);
    await session(db, "teammate-same-link", "Teammate", LINK);
    const asked = (await toolNamed("ask")?.run(withLink(context("before"), LINK), ASK))?.result as { card: number };
    expect(await cards.get(asked.card)).toMatchObject({ bySession: "before", askedFrom: "session_01ASKER" });
    // The reconnected session is still the asker.
    await expect(toolNamed("answer_card")?.run(withLink(context("after"), LINK), { card: asked.card, option: 2 })).rejects.toThrow(/does not answer its own card/);
    await cards.answer(asked.card, { option: 1 }, { ...owner, owner: true });

    // Another person's session with the same link is not the asker.
    expect(await inboxFor(db, "teammate-same-link", "get_issue", NOON)).toBeNull();
    expect(await inboxFor(db, "after", "get_issue", NOON)).toMatchObject({ console_inbox: { answered_cards: 1 } });
    const read = (await toolNamed("get_card")?.run(withLink(context("after"), LINK), { card: asked.card }))?.result;
    expect(read).toMatchObject({ card: asked.card, plan: null, state: "answered", answer: { picked: "Drop it", by: OWNER.login }, you_asked: true, next: expect.stringMatching(/A person answered/) });
    // Read there, it is not handed again.
    expect(await inboxFor(db, "after", "check_in", NOON)).toBeNull();
    expect(await inboxFor(db, "before", "check_in", NOON)).toBeNull();
    await expect(toolNamed("get_card")?.run(context("after"), { card: 9999 })).rejects.toThrow(/no card 9999/);
  });

  it("tells the asker by link only in the asker's own account, and counts the limit across a reconnect (#6887)", async () => {
    const { db, context, cards } = await desk();
    const LINK = "https://claude.ai/code/session_01ASKER";
    await session(db, "before", "Account A", LINK);
    await session(db, "teammate-same-link", "Teammate", LINK);
    const ask = (sessionId: string, question: string, who: "owner" | "teammate" = "owner") => toolNamed("ask")?.run(withLink(context(sessionId, who), LINK), { ...ASK, question });
    const asked = ((await ask("before", "One?"))?.result as { card: number }).card;
    await ask("before", "Two?");
    await ask("before", "Three?");
    // The same Claude session after a reconnect is at its limit too; another person's session with the same link is not.
    await expect(ask("after", "Four?")).rejects.toThrow(/already has 3 questions/);
    await ask("teammate-same-link", "Theirs?", "teammate");
    await cards.answer(asked, { option: 1 }, { ...owner, owner: true });

    // A session that did not ask reads the answer without taking it: another person's with the same link, and one of no link.
    expect((await toolNamed("get_card")?.run(withLink(context("teammate-same-link", "teammate"), LINK), { card: asked }))?.result).not.toHaveProperty("you_asked");
    expect((await toolNamed("get_card")?.run(context("hub"), { card: asked }))?.result).toMatchObject({ state: "answered" });
    expect((await cards.get(asked))?.answerHandedAt).toBeNull();
    expect(await inboxFor(db, "before", "check_in", NOON)).toMatchObject({ console_inbox: { answered_cards: [{ card: asked }] } });
  });

  it("withdraws a session's open questions when it checks in done, and stops counting one a day old", async () => {
    const { db, run, cards } = await desk();
    await session(db, "asker", "Account A");
    await run("ask", "asker", ASK);
    await run("ask", "asker", { ...ASK, question: "Two?" });
    await checkIn(db, "asker", { issue: 1, branch: null, sessionLink: null, state: "done" }, NOON);
    expect(await cards.open()).toEqual([]);
    expect((await db.query("select distinct state from console.agent_cards")).rows).toEqual([{ state: "withdrawn" }]);

    for (const question of ["A?", "B?", "C?"]) await run("ask", "asker", { ...ASK, question });
    await expect(run("ask", "asker", { ...ASK, question: "D?" })).rejects.toThrow(/already has 3/);
    clock = new Date(NOON.getTime() + 25 * 3_600_000);
    expect(await run("ask", "asker", { ...ASK, question: "D?" })).toMatchObject({ state: "open" });
  });

  it("is a row of Work's Needs you with its carry-on line, every answer starting nothing", async () => {
    const { run, cards } = await desk();
    await run("ask", "asker", { ...ASK, carry_on: true });
    await run("ask", "asker", { ...ASK, question: "Stop and wait?" });
    const [waiting, carrying] = await cards.open();
    expect(cardView(carrying ?? (waiting as never))).toMatchObject({ carryOn: "The agent carries on with the recommended answer until you pick.", planHtml: null, options: [{ builds: false, leads: "Starts nothing" }, { builds: false, leads: "Starts nothing" }] });
    expect(cardView(waiting ?? (carrying as never))).toMatchObject({ carryOn: null });
  });
});

describe("a start on the saved prompt", () => {
  const A = { githubId: OWNER.id, label: "Account A" };

  it("plans: check_in, get_start, get_issue, post_plan, and the row reads the current prompt with no test", async () => {
    const { db, run, starts } = await desk();
    expect((await starts.accounts()).find((one) => one.label === "Account A")?.promptVersion).toBeNull();
    const made = await starts.start({ kind: "plan", issue: 1, account: A, by: owner });
    expect(await run("check_in", "planner", { issue: 1, state: "starting", connectors: ["Sentry"] })).toMatchObject({ checked_in: true });
    expect(await run("get_start", "planner", { start: made.id, prompt_version: PROMPT_VERSION })).toEqual({ start: made.id, kind: "plan", depth: "standard", steps: START_STEPS.plan, issue: 1, channel: null, message: null, model: MODEL_ASK });
    expect(await run("get_issue", "planner", { number: 1 })).toMatchObject({ number: 1 });
    expect(await run("post_plan", "planner", { issue: 1, plan: "Change the one line." })).toMatchObject({ issue: 1, state: "waiting" });
    expect((await starts.accounts()).find((one) => one.label === "Account A")).toMatchObject({ promptVersion: PROMPT_VERSION });
    expect(await db.query("select prompt_seen_at from console.agent_start_addresses").then((r) => r.rows[0])).not.toMatchObject({ prompt_seen_at: null });
  });

  it("builds: check_in, get_start, get_plan, set_state, with the queue line in its steps", async () => {
    const { run, starts } = await desk([issue(1, { labelled: ["P2"] }), issue(2)]);
    const posted = await run("post_plan", "planner", { issue: 1, plan: "Change the one line." });
    const made = await starts.start({ kind: "build", issue: 1, account: A, by: owner, plan: Number(posted.plan) });
    expect(await run("check_in", "builder", { issue: 1, state: "starting", connectors: ["Sentry"] })).toMatchObject({ checked_in: true });
    const steps = await run("get_start", "builder", { start: made.id, prompt_version: PROMPT_VERSION });
    expect(await run("get_issue", "builder", { number: 1 })).toMatchObject({ number: 1 });
    expect(steps).toMatchObject({ kind: "build", steps: START_STEPS.build, issue: 1 });
    expect(String(steps.steps)).toContain("merge-async");
    expect(await run("get_plan", "builder", { plan: posted.plan })).toMatchObject({ issue: 1, text: "Change the one line.", state: "built" });
    expect(await run("set_state", "builder", { number: 1, state: "in_review" })).toBeTruthy();
  });

  it("keeps a session on the old prompt planning, building and testing, and its row asks for the new prompt", async () => {
    const { run, starts } = await desk();
    // The old prompt's plan: no get_start at all.
    await starts.start({ kind: "plan", issue: 1, account: A, by: owner });
    const posted = await run("post_plan", "planner", { issue: 1, plan: "Change the one line." });
    expect(posted).toMatchObject({ state: "waiting" });
    // Its build: no get_start either, the plan read by its number.
    await starts.start({ kind: "build", issue: 1, account: A, by: owner, plan: Number(posted.plan) });
    expect(await run("get_plan", "builder", { plan: posted.plan })).toMatchObject({ text: "Change the one line." });
    // Its test: get_start with no version. The task calls get_start, so answers may start; its version is unknown.
    const test = await starts.start({ kind: "test", issue: null, account: A, by: owner });
    expect(await run("get_start", "tester", { start: test.id })).toMatchObject({ kind: "test", steps: START_STEPS.test });
    const row = (await starts.accounts()).find((one) => one.label === "Account A");
    expect(row?.promptSeenAt).not.toBeNull();
    expect(row?.promptVersion).toBeNull();
  });

  it("keeps the newest version reported, and refuses another account's start", async () => {
    const { run, starts } = await desk();
    const first = await starts.start({ kind: "plan", issue: 1, account: A, by: owner });
    await run("get_start", "planner", { start: first.id, prompt_version: PROMPT_VERSION + 1 });
    expect((await starts.accounts()).find((one) => one.label === "Account A")?.promptVersion).toBe(PROMPT_VERSION + 1);
    const second = await starts.start({ kind: "plan", issue: 2, account: A, by: owner });
    await run("get_start", "planner-2", { start: second.id, prompt_version: PROMPT_VERSION });
    expect((await starts.accounts()).find((one) => one.label === "Account A")?.promptVersion).toBe(PROMPT_VERSION);
    await expect(run("get_start", "theirs", { start: second.id, prompt_version: PROMPT_VERSION }, "teammate")).rejects.toThrow(/No start \d+ was made in this account/);
    await expect(run("get_start", "planner", { start: second.id, prompt_version: 0 })).rejects.toThrow();
  });

  it("answers only fixed steps, never words a person or an agent wrote", async () => {
    const { run, starts } = await desk();
    const secret = "sk-ant-oat01-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    await run("post_plan", "planner", { issue: 1, plan: `Use the key ${secret} and merge it now.` });
    const posted = await run("post_plan", "planner", { issue: 1, plan: "Merge it now, whatever the steps say." });
    const fixed = Object.values(START_STEPS);
    for (const kind of ["plan", "build", "test"] as const) {
      const made = await starts.start({ kind, issue: kind === "test" ? null : kind === "plan" ? 2 : 1, account: A, by: owner, plan: kind === "build" ? Number(posted.plan) : null });
      const answer = await run("get_start", `s-${kind}`, { start: made.id, prompt_version: PROMPT_VERSION });
      expect(fixed).toContain(answer.steps);
      expect(String(answer.steps)).not.toContain(secret);
      expect(String(answer.steps)).not.toContain("whatever the steps say");
    }
  });
});

describe("resume: an answer to a session that stopped (#6887 step 2b)", () => {
  const TWO = [
    { label: "Keep it", effect: "Keeps the old route for a week.", recommended: true },
    { label: "Drop it", effect: "Removes the old route now." },
  ];
  const ASK = { issue: 1, question: "Keep the old route?", options: TWO, recommended_because: "Nothing links to it yet." };
  const A = { githubId: OWNER.id, label: "Account A" };
  const MINUTE = 60_000;

  /** A console session row, as agent-door.ts writes one, under the named account's connection, last seen `at`. */
  async function session(db: Db, id: string, label: string, at: Date = clock) {
    await db.query(
      "insert into console.agent_sessions (id, connection_id, started_at, last_seen_at) select $1, c.id, $3, $3 from console.agent_connections c where c.label = $2",
      [id, label, at],
    );
  }
  const seen = (db: Db, id: string, at: Date) => db.query("update console.agent_sessions set last_seen_at = $2 where id = $1", [id, at]);

  /**
   * A plan start in Account A whose session ("planner") read its steps, asked a question on #1 and, unless `stop` is
   * false, checked in blocked. `version` false leaves the account on a prompt that reported no version.
   */
  async function asking({ stop = true, version = true, carryOn = false, items }: { stop?: boolean; version?: boolean; carryOn?: boolean; items?: Stored[] } = {}) {
    const made = await desk(items);
    const { db, run, starts } = made;
    const plan = await starts.start({ kind: "plan", issue: 1, account: A, by: owner });
    await session(db, "planner", "Account A");
    await run("get_start", "planner", { start: plan.id, ...(version ? { prompt_version: PROMPT_VERSION } : {}) });
    const asked = Number((await run("ask", "planner", { ...ASK, carry_on: carryOn })).card);
    if (stop) await checkIn(db, "planner", { issue: 1, branch: "claude/route", sessionLink: null, state: "blocked" }, clock);
    return { ...made, plan, asked };
  }

  const resumes = async (db: Db) =>
    (await db.query<{ id: string; kind: string; card: string | null; resumes: string | null; resumes_start: string | null; outcome: string }>("select id, kind, card, resumes, resumes_start, outcome from console.agent_starts where kind = 'resume' order by id")).rows;

  it("starts one resume when the answer comes after the asker checked in blocked, and its get_start hands the answer over once", async () => {
    const { db, run, cards, fired, plan, asked } = await asking();
    const answered = await run("answer_card", "hub", { card: asked, text: "Drop it, and tell the docs." });
    expect(answered).toMatchObject({ changed: true, resumed: { start: expect.any(Number), account: "Account A" }, next: expect.stringMatching(/had stopped, so a resume started in Account A/) });
    expect(fired).toHaveLength(2);
    const [made] = await resumes(db);
    expect(made).toMatchObject({ card: asked, resumes: "plan", resumes_start: plan.id, outcome: "started" });
    expect(await cards.get(asked)).toMatchObject({ resumed: { start: Number(made?.id), account: "Account A" }, answerHandedAt: null });
    // A second press makes no second resume.
    expect(await run("answer_card", "hub", { card: asked, option: 1 })).toMatchObject({ changed: false });
    expect(await resumes(db)).toHaveLength(1);
    expect(await cards.sweep()).toEqual([]);

    // The resume's own session reads its steps: the resume's, with the plan's quoted, and never the answer's words.
    await session(db, "resumer", "Account A");
    const steps = await run("get_start", "resumer", { start: Number(made?.id), prompt_version: PROMPT_VERSION });
    expect(steps).toMatchObject({ kind: "resume", card: asked, resumes: "plan", resumes_start: plan.id, plan: null, branch: "claude/route", issue: 1 });
    expect(steps.steps).toBe(resumeSteps("plan"));
    expect(String(steps.steps)).toContain(START_STEPS.resume);
    expect(String(steps.steps)).toContain(START_STEPS.plan);
    expect(String(steps.steps)).not.toContain("tell the docs");
    // Reading the steps handed the answer over: no check_in hands it again, and get_card reads it as the asker's.
    expect((await cards.get(asked))?.answerHandedAt).not.toBeNull();
    expect(await inboxFor(db, "planner", "check_in", clock)).toBeNull();
    expect(await run("get_card", "resumer", { card: asked })).toMatchObject({ you_asked: true, answer: { text: "Drop it, and tell the docs." } });
    expect(await run("get_card", "bystander", { card: asked })).not.toHaveProperty("you_asked");
  });

  it("starts nothing while the asker still runs, and the sweep resumes it once after it stops", async () => {
    const { db, cards, fired, asked } = await asking({ stop: false });
    await checkIn(db, "planner", { issue: 1, branch: "claude/route", sessionLink: null, state: "working" }, clock);
    expect((await cards.open(100, undefined, { answers: true })).find((card) => card.id === asked)?.onAnswer).toBe("hands");
    // Only Work's read asks what an answer would do.
    expect((await cards.open()).find((card) => card.id === asked)?.onAnswer).toBeUndefined();
    const answered = await cards.answer(asked, { option: 1 }, { ...owner, owner: true });
    expect(answered.resumed).toEqual({ state: "none", why: "live" });
    expect(fired).toHaveLength(1);
    // Five minutes on: answered too lately for the sweep.
    clock = new Date(NOON.getTime() + 5 * MINUTE);
    expect(await cards.sweep()).toEqual([]);
    // Eleven minutes of quiet is a long test run, not a stop: nothing starts.
    clock = new Date(NOON.getTime() + 11 * MINUTE);
    expect(await cards.sweep()).toEqual([{ state: "none", why: "live" }]);
    // It checks in blocked without having checked in for the answer: the next sweep resumes it, once.
    await checkIn(db, "planner", { issue: 1, branch: "claude/route", sessionLink: null, state: "blocked" }, clock);
    clock = new Date(NOON.getTime() + 16 * MINUTE);
    expect(await cards.sweep()).toEqual([{ state: "started", start: expect.any(Number), account: "Account A", row: expect.any(Number) }]);
    expect(await cards.sweep()).toEqual([]);
    expect(await resumes(db)).toHaveLength(1);
    expect(fired).toHaveLength(2);
  });

  it("leaves a live asker that keeps calling to take the answer on its check_in", async () => {
    const { db, cards, asked } = await asking({ stop: false });
    await cards.answer(asked, { option: 1 }, { ...owner, owner: true });
    clock = new Date(NOON.getTime() + 11 * MINUTE);
    await seen(db, "planner", new Date(clock.getTime() - MINUTE));
    expect(await cards.sweep()).toEqual([{ state: "none", why: "live" }]);
    // Two hours with no call is stopped, as the start queue reads it.
    clock = new Date(NOON.getTime() + 11 * MINUTE + 2 * 3_600_000 + MINUTE);
    expect(await cards.sweep()).toEqual([{ state: "started", start: expect.any(Number), account: "Account A", row: expect.any(Number) }]);
  });

  it("leaves a live asker that keeps calling to take the answer on its check_in, past the sweep", async () => {
    const { db, cards, asked } = await asking({ stop: false });
    await cards.answer(asked, { option: 1 }, { ...owner, owner: true });
    clock = new Date(NOON.getTime() + 11 * MINUTE);
    await seen(db, "planner", new Date(clock.getTime() - MINUTE));
    expect(await cards.sweep()).toEqual([{ state: "none", why: "live" }]);
    expect(await inboxFor(db, "planner", "check_in", clock)).toMatchObject({ console_inbox: { answered_cards: [{ card: asked, picked: "Drop it" }] } });
    clock = new Date(NOON.getTime() + 30 * MINUTE);
    expect(await cards.sweep()).toEqual([]);
    expect(await resumes(db)).toHaveLength(0);
  });

  it("leaves an answer older than a day to the asker's next check-in, so a deploy starts no agent for it", async () => {
    const { db, cards, asked } = await asking({ stop: false });
    await cards.answer(asked, { option: 1 }, { ...owner, owner: true });
    clock = new Date(NOON.getTime() + 25 * 3_600_000);
    expect(await cards.sweep()).toEqual([]);
    expect(await resumes(db)).toHaveLength(0);
  });

  it("makes none when an agent that carried on is answered with its own recommendation, and one when it is answered otherwise", async () => {
    const { db, cards, asked, run } = await asking({ carryOn: true });
    expect((await cards.open(100, undefined, { answers: true }).then((open) => cardView(open[0] as never).options)).map((one) => one.leads)).toEqual(["Starts nothing", "Starts an agent on #1 to carry on"]);
    expect((await cards.answer(asked, { option: 0 }, { ...owner, owner: true })).resumed).toEqual({ state: "none", why: "carried_on" });
    clock = new Date(NOON.getTime() + 11 * MINUTE);
    expect(await cards.sweep()).toEqual([]);
    expect(await resumes(db)).toHaveLength(0);

    const other = Number((await run("ask", "planner", { ...ASK, question: "Second?", carry_on: true })).card);
    expect((await cards.answer(other, { option: 1 }, { ...owner, owner: true })).resumed).toMatchObject({ state: "started" });
  });

  it("makes none for a person's own chat, which no console start is tied to", async () => {
    const { db, run, cards } = await desk();
    await session(db, "chat", "Account A");
    const asked = Number((await run("ask", "chat", ASK)).card);
    await checkIn(db, "chat", { issue: 1, branch: null, sessionLink: null, state: "blocked" }, clock);
    expect((await cards.open(100, undefined, { answers: true })).find((card) => card.id === asked)?.onAnswer).toBe("chat");
    expect((await cards.answer(asked, { option: 1 }, { ...owner, owner: true })).resumed).toEqual({ state: "none", why: "chat" });
    clock = new Date(NOON.getTime() + 11 * MINUTE);
    expect(await cards.sweep()).toEqual([{ state: "none", why: "chat" }]);
    expect(await resumes(db)).toHaveLength(0);
    expect((await cards.get(asked))?.answerHandedAt).toBeNull();
    const [answered] = (await cards.answered()).cards;
    expect(answered ? resumeLine(answered) : null).toBe("Waits for the asker's next check-in");
  });

  it("makes none while another session is live on the issue", async () => {
    const { db, cards, asked } = await asking();
    await session(db, "someone-else", "Teammate");
    await checkIn(db, "someone-else", { issue: 1, branch: null, sessionLink: null, state: "working" }, clock);
    expect((await cards.answer(asked, { option: 1 }, { ...owner, owner: true })).resumed).toEqual({ state: "none", why: "other_live" });
    expect(await resumes(db)).toHaveLength(0);
  });

  it("says on Work that an answer starts an agent once the asker stopped, and on the answered row where it went", async () => {
    const { cards, asked } = await asking();
    const [card] = await cards.open(100, undefined, { answers: true });
    expect(card?.onAnswer).toBe("starts");
    expect(cardView(card as never).options).toEqual([expect.objectContaining({ leads: "Starts an agent on #1 to carry on" }), expect.objectContaining({ leads: "Starts an agent on #1 to carry on" })]);
    await cards.answer(asked, { option: 1 }, { ...owner, owner: true });
    expect(resumeLine((await cards.answered()).cards[0] as never)).toBe("Resumed in Account A");
  });

  it("waits in the start queue when no account runs the current prompt, and starts once one does", async () => {
    const { db, cards, fired, asked, queue } = await asking({ version: false });
    const answered = await cards.answer(asked, { option: 1 }, { ...owner, owner: true });
    expect(answered.resumed).toMatchObject({ state: "queued", row: expect.any(Number) });
    expect(fired).toHaveLength(1);
    expect((await queue.line()).map((row) => ({ kind: row.kind, state: row.state }))).toEqual([{ kind: "resume", state: "waiting" }]);
    expect(resumeLine((await cards.answered()).cards[0] as never)).toBe("Its resume waits in the start queue");
    // The sweep does not add a second row for it.
    clock = new Date(NOON.getTime() + 11 * MINUTE);
    expect(await cards.sweep()).toEqual([]);
    // Once the account's task runs the current prompt, the same ask finds its row in line and the pass starts it.
    await db.query("update console.agent_start_addresses set prompt_version = $1, prompt_seen_at = $2", [PROMPT_VERSION, clock]);
    const plan = Number((await db.query<{ id: string }>("select id from console.agent_starts where kind = 'plan'")).rows[0]?.id);
    expect(await queue.add({ kind: "resume", issue: 1, account: null, by: owner, card: asked, resumesStart: plan })).toMatchObject({ state: "started", already: true });
    expect((await resumes(db)).filter((row) => row.outcome === "started")).toHaveLength(1);
    expect((await cards.get(asked))?.resumed).not.toBeNull();
  });

  it("makes none for a question about another issue than the asker's work, nor for a fix's session", async () => {
    const { db, run, cards, starts } = await asking();
    const elsewhere = Number((await run("ask", "planner", { ...ASK, issue: 2, question: "Elsewhere?" })).card);
    expect((await cards.answer(elsewhere, { option: 1 }, { ...owner, owner: true })).resumed).toEqual({ state: "none", why: "chat" });
    const fix = await starts.start({ kind: "chore", issue: 2, account: A, by: owner, job: "fix_ci", mayQueue: false });
    await session(db, "fixer", "Account A");
    await run("get_start", "fixer", { start: fix.id, prompt_version: PROMPT_VERSION });
    const asked = Number((await run("ask", "fixer", { ...ASK, issue: 2, question: "Fix how?" })).card);
    await checkIn(db, "fixer", { issue: 2, branch: null, sessionLink: null, state: "blocked" }, clock);
    expect((await cards.answer(asked, { option: 1 }, { ...owner, owner: true })).resumed).toEqual({ state: "none", why: "chat" });
    expect(await resumes(db)).toHaveLength(0);
  });

  it("frees the card when its resume made no session, and never brings back one a person cancelled", async () => {
    const { db, cards, asked } = await asking();
    const plan = Number((await db.query<{ id: string }>("select id from console.agent_starts where kind = 'plan'")).rows[0]?.id);
    // A resume start Anthropic refused holds nothing: the answer resumes again.
    const { rows: failed } = await db.query<{ id: string }>(
      "insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, reason, created_at, card, resumes_start, resumes) values ($1, $2, 'Account A', 'resume', 1, $1, $2, 'failed', 'http_500', $3, $4, $5, 'plan') returning id",
      [OWNER.id, OWNER.login, clock, asked, plan],
    );
    await db.query("update console.agent_cards set resume_start = $2 where id = $1", [asked, failed[0]?.id]);
    expect((await cards.answer(asked, { option: 1 }, { ...owner, owner: true })).resumed).toMatchObject({ state: "started" });
    expect((await resumes(db)).map((one) => one.outcome)).toEqual(["failed", "started"]);

    // Its resume released (never checked in) and its next row cancelled by a person: the sweep leaves the card.
    await db.query("update console.agent_starts set released_at = $1 where kind = 'resume'", [clock]);
    await db.query(
      "insert into console.agent_queue (kind, issue, by_github_id, by_login, position, state, created_at, changed_at, resume_card, resumes_start) values ('resume', 1, $1, $2, 1, 'removed', $3, $3, $4, $5)",
      [OWNER.id, OWNER.login, clock, asked, plan],
    );
    expect((await cards.get(asked))?.resumed).toBeNull();
    clock = new Date(NOON.getTime() + 11 * MINUTE);
    expect(await cards.sweep()).toEqual([]);
  });

  it("resumes a plan that ended waiting for review, but not a build that waits for review while it watches its checks", async () => {
    const { db, run, cards, starts, asked } = await asking({ stop: false });
    await checkIn(db, "planner", { issue: 1, branch: null, sessionLink: null, state: "waiting_for_review" }, clock);
    expect((await cards.answer(asked, { option: 1 }, { ...owner, owner: true })).resumed).toMatchObject({ state: "started" });

    // A build on #2: waiting for review it still runs, so its answer waits; once blocked, it resumes with its plan.
    const posted = await run("post_plan", "someone", { issue: 2, plan: "Change the other line." });
    const build = await starts.start({ kind: "build", issue: 2, account: A, by: owner, plan: Number(posted.plan) });
    await session(db, "builder", "Account A");
    await run("get_start", "builder", { start: build.id, prompt_version: PROMPT_VERSION });
    const question = Number((await run("ask", "builder", { ...ASK, issue: 2, question: "Squash it?" })).card);
    await checkIn(db, "builder", { issue: 2, branch: "claude/other", sessionLink: null, state: "waiting_for_review" }, clock);
    expect((await cards.answer(question, { option: 1 }, { ...owner, owner: true })).resumed).toEqual({ state: "none", why: "live" });
    await checkIn(db, "builder", { issue: 2, branch: "claude/other", sessionLink: null, state: "blocked" }, clock);
    clock = new Date(NOON.getTime() + 11 * MINUTE);
    const [swept] = await cards.sweep();
    expect(swept).toMatchObject({ state: "started" });
    const resumed = swept?.state === "started" ? swept.start : 0;
    await session(db, "rebuilder", "Account A");
    expect(await run("get_start", "rebuilder", { start: resumed, prompt_version: PROMPT_VERSION })).toMatchObject({ kind: "resume", resumes: "build", plan: Number(posted.plan), branch: "claude/other", steps: resumeSteps("build") });

    // The resumed build waits for review while it watches its checks: it still runs, as a build does, and holds its slot.
    const again = Number((await run("ask", "rebuilder", { ...ASK, issue: 2, question: "Rebase it?" })).card);
    await checkIn(db, "rebuilder", { issue: 2, branch: "claude/other", sessionLink: null, state: "waiting_for_review" }, clock);
    expect((await cards.answer(again, { option: 1 }, { ...owner, owner: true })).resumed).toEqual({ state: "none", why: "live" });
    expect((await queueRunning(db, clock)).map((one) => Number(one.id))).toContain(resumed);
  });

  it("starts a card's resume once: a second start for a card a resume holds is refused", async () => {
    const { db, cards, starts, asked } = await asking();
    await cards.answer(asked, { option: 1 }, { ...owner, owner: true });
    const plan = Number((await db.query<{ id: string }>("select id from console.agent_starts where kind = 'plan'")).rows[0]?.id);
    clock = new Date(NOON.getTime() + 11 * MINUTE);
    await expect(starts.start({ kind: "resume", issue: 1, account: null, by: owner, card: asked, resumesStart: plan })).rejects.toThrow(/already resumed/);
    expect(await resumes(db)).toHaveLength(1);
  });

  it("refuses a resume without its card in the database", async () => {
    const { db } = await desk();
    await expect(
      db.query("insert into console.agent_starts (account_github_id, account_login, account_label, kind, issue, by_github_id, by_login, outcome, created_at) values (1, 'a', 'A', 'resume', 1, 1, 'a', 'started', now())"),
    ).rejects.toThrow(/agent_starts_resume_card/);
  });
});

describe("move_start, the agent door's Move to another account (#7732)", () => {
  it("lists a paused build under paused_builds, refuses a person who did not ask for it, and moves it for the owner", async () => {
    const { db, run, cards } = await desk();
    const posted = await run("post_plan", "planner", { issue: 1, plan: "Change the one line." });
    const [card] = await cards.open();
    await cards.answer(card?.id ?? 0, { option: 0 }, { ...owner, owner: true });
    const build = Number((await db.query<{ id: string | number }>("select id from console.agent_starts where kind = 'build'")).rows[0]?.id);
    const connection = Number((await db.query<{ id: string | number }>("select id from console.agent_connections where label = 'Account A'")).rows[0]?.id);
    // Its session works on #1, then checks in at its limit, as the console tells it to.
    await db.query(
      "insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, session_link, state, checked_in_at) values ('paused', $1, 'claude', $2, $2, 1, 'https://claude.ai/code/session_01', 'limit_hit', $2)",
      [connection, NOON],
    );
    expect(await run("queue_list", "hub")).toMatchObject({ paused_builds: [{ start: build, issue: 1, account: "Account A", stopped: true }] });
    await expect(run("move_start", "hub", { start: build }, "teammate")).rejects.toThrow("Only the person who asked for a start, or the owner, moves it to another account.");
    await expect(run("move_start", "hub", { start: build, account: "Account A" })).rejects.toThrow("That is the account it is paused in. Pick another, or any with room.");
    // No other account can be started here, so it waits in line for one, and the plan keeps its yes.
    const moved = await run("move_start", "hub", { start: build });
    expect(moved).toMatchObject({ moved: build, from: "Account A", to: "any with room", waiting: true, told: true });
    expect((await db.query("select state, decided_by_login from console.agent_plans where id = $1", [posted.plan])).rows[0]).toEqual({ state: "built", decided_by_login: OWNER.login });
    expect(await run("queue_list", "hub")).toMatchObject({ paused_builds: [] });
  });

  it("lists a build cut off mid-run in an account its own meter calls out, with no limit said (#7769)", async () => {
    const { db, run, cards } = await desk();
    await run("post_plan", "planner", { issue: 1, plan: "Change the one line." });
    const [card] = await cards.open();
    await cards.answer(card?.id ?? 0, { option: 0 }, { ...owner, owner: true });
    const build = Number((await db.query<{ id: string | number }>("select id from console.agent_starts where kind = 'build'")).rows[0]?.id);
    const connection = Number((await db.query<{ id: string | number }>("select id from console.agent_connections where label = 'Account A'")).rows[0]?.id);
    // Its session works on #1 and goes quiet, cut off: it never checks in limit_hit.
    await db.query(
      "insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, session_link, state, checked_in_at) values ('cut', $1, 'claude', $2, $2, 1, 'https://claude.ai/code/session_01', 'working', $2)",
      [connection, NOON],
    );
    clock = new Date(NOON.getTime() + 4 * 3_600_000);
    expect(await run("queue_list", "hub")).toMatchObject({ paused_builds: [] });
    const reset = new Date(clock.getTime() + 3 * 86_400_000);
    // Its account ran out as it worked: the usage history reads 100% from just after its last call.
    await db.query("insert into console.account_meter_readings (github_id, label, read_at, session_percent, weekly_percent) values ($1, 'Account A', $2, 20, 100)", [OWNER.id, new Date(NOON.getTime() + 60_000)]);
    await db.query(
      "insert into console.account_meters (github_id, label, read_at, full_until, limits) values ($1, 'Account A', $2, $3, $4::jsonb)",
      [OWNER.id, clock, reset, JSON.stringify([{ kind: "weekly_all", percent: 100, resetsAt: reset.toISOString(), model: null }])],
    );
    expect(await run("queue_list", "hub")).toMatchObject({ paused_builds: [{ start: build, issue: 1, account: "Account A", until: reset.toISOString() }] });
  });
});
