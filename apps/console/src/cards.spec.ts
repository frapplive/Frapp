import { afterEach, describe, expect, it } from "vitest";

import { buildOption, createCards, LABEL_MOST, planCard, planFacts } from "./cards.js";
import { createQueue } from "./queue.js";
import { areasForPage, areasForTool } from "./changes.js";
import type { Db } from "./db.js";
import { createActs, NotAllowed, NotValid } from "./github-act.js";
import { storeItems } from "./github-copy.js";
import { refreshJourneys } from "./journeys.js";
import { migrate, readMigrations } from "./migrate.js";
import { createStarts, NotStarted, PROMPT_VERSION, sealKey, START_STEPS, type Fire, type Fired } from "./starts.js";
import { fakeGithub, issue, type Stored } from "./testing/fake-github.js";
import { csrfOf, listen, MIGRATIONS, OWNER, signedIn, start, STRANGER, testDatabase, textOf, type Running } from "./testing/harness.js";
import type { ToolContext } from "./tool-kit.js";
import { toolNamed } from "./tools.js";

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
    // 0023 and 0028 add to the cards table, so they run again after it; 0028's columns on starts go too, since it adds them once.
    await db.exec("drop table console.agent_cards; alter table console.agent_starts drop column taken_at, drop column given_back_at; delete from console_meta.migrations where name in ('0009_cards.sql', '0023_plan_card_facts.sql', '0028_silent_accounts.sql');");
    const { rows } = await db.query<{ id: number }>(
      "insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, by_session) values (1, 'Waited through the night.', $1, $2, 'Account A', 'planner') returning id",
      [OWNER.id, OWNER.login],
    );
    await db.query("insert into console.agent_plans (issue, body, by_github_id, by_login, by_label, state) values (2, 'Built already.', $1, $2, 'Account A', 'built')", [OWNER.id, OWNER.login]);
    expect(await migrate(db, readMigrations(MIGRATIONS))).toEqual(["0009_cards.sql", "0023_plan_card_facts.sql", "0028_silent_accounts.sql"]);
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

  it("closes the open card when a tool adds its plan's build to the queue, as answered by the person it acts for (#7187)", async () => {
    const { run, cards } = await desk(ITEMS, () => ({ ok: false, reason: "http_429" }));
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const [card] = await cards.open();
    expect(await run("queue_add", "hub", { issue: 1, kind: "build", plan: posted.plan })).toMatchObject({ waiting: true, place: 1 });
    expect(await cards.get(card?.id ?? 0)).toMatchObject({ state: "answered", answerOption: null, answerText: null, answeredBy: OWNER.login });
    expect(await cards.open()).toEqual([]);
    expect(await run("get_plan", "hub", { plan: posted.plan })).toMatchObject({ state: "waiting", card: { picked: null, note: expect.stringMatching(/from the issue's page or by start_agent/) } });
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

  it("is answered too when the yes is given from the issue's page or by start_agent", async () => {
    const { run, cards } = await desk();
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    await run("start_agent", "hub", { issue: 1, kind: "build", plan: posted.plan });
    expect(await cards.open()).toEqual([]);
    expect((await cards.answered()).cards).toMatchObject([{ planId: posted.plan, state: "answered", answerOption: null, answerText: null, answeredBy: OWNER.login }]);
  });
});

describe("the Inbox page", () => {
  async function app(answer?: () => Fired, items: Stored[] = ITEMS) {
    const made = await desk(items, answer);
    running = await start({ db: made.db, now: () => clock, allowlist: [OWNER, STRANGER], fire: made.fire, startKey: () => KEY });
    const browser = running.browser();
    await browser.signIn(OWNER);
    return { ...made, browser, origin: running.origin };
  }

  it("leads with each waiting card's question and its options as buttons, and folds the answered away under a count", async () => {
    const { run, browser, fired, starts } = await app();
    expect(textOf(await (await browser.get("/inbox")).text())).toContain("No card is waiting for an answer.");
    await run("post_plan", "planner", { issue: 1, plan: "## Steps\n\nChange the one line.", options: THREE, recommended_because: "Step 2 depends on nothing else." });
    await run("post_plan", "their-planner", { issue: 2, plan: "Theirs." }, "teammate");

    const html = await (await browser.get("/inbox")).text();
    const text = textOf(html);
    expect(text).toContain("Waiting for an answer 2");
    // The question comes before who asked and before the plan's words.
    const card = html.slice(html.indexOf('id="card-1"'), html.indexOf('id="card-plan-1"'));
    expect(card.indexOf("Build the plan for #1?")).toBeLessThan(card.indexOf("Account A asks"));
    expect(card).toMatch(/<h2 class="cq"[^>]*>Build the plan for #1\?<\/h2>/);
    expect([...card.matchAll(/<button class="opt[^"]*" type="submit" name="option" value="(\d)">/g)].map((found) => found[1])).toEqual(["1", "2", "3"]);
    expect(card).toMatch(/<button class="opt rec"[^>]*value="1">.*?Build it as written.*?Recommended/);
    expect(text).toContain("Recommended because: Step 2 depends on nothing else.");
    expect(text).toContain("Waiting · Account A asks · Issue #1 · Issue 1");
    expect(card).toContain('placeholder="Something else: your own answer"');
    // The console says on each button what a press does, whatever its author called it.
    expect([...card.matchAll(/<span class="mt sm">(Starts [a-z ]+)<\/span>/g)].map((found) => found[1])).toEqual(["Starts the build", "Starts the build", "Starts nothing"]);
    // The plan's words open in place.
    expect(html).toMatch(/<details id="card-plan-1"><summary>Read the plan<\/summary><div class="md"><h[3-6][^>]*>Steps<\/h[3-6]>/);
    expect(html).not.toContain("<details open");

    // One press on a build option starts the build and folds the card.
    const pressed = await browser.post("/inbox/1/answer", { csrf: csrfOf(html), from: "list", option: "1" });
    // The line says what the press started (#7187), not only that an answer was kept.
    expect([pressed.status, pressed.headers.get("location")]).toEqual([303, "/inbox?done=started&start=1"]);
    expect(fired).toHaveLength(1);
    expect(JSON.parse(fired[0]?.text ?? "{}")).toMatchObject({ kind: "build", issue: 1, started_by: OWNER.login });
    const after = await (await browser.get("/inbox")).text();
    expect(textOf(after)).toContain("Waiting for an answer 1");
    expect(after).not.toContain('<article class="cd" id="card-1"');
    expect(after).toMatch(/<details class="cdn st" id="answered"><summary class="sec">Answered <span class="n">1<\/span>/);
    expect(textOf(after)).toContain("Answered: Build it as written");

    // A second press on the answered card does nothing.
    const second = await browser.post("/inbox/1/answer", { csrf: csrfOf(after), from: "list", option: "3" });
    expect(second.status).toBe(303);
    expect(fired).toHaveLength(1);
    expect(textOf(await (await browser.get("/inbox")).text())).toContain("Answered: Build it as written");

    // A press on a card whose plan was replaced meanwhile starts nothing, and says so.
    await run("post_plan", "their-planner-2", { issue: 2, plan: "Theirs, again." }, "teammate");
    const stale = await browser.post("/inbox/2/answer", { csrf: csrfOf(after), from: "list", option: "1" });
    expect(stale.status).toBe(409);
    expect(textOf(await stale.text())).toContain("A newer plan was posted on #2, so nothing was started.");
    expect(fired).toHaveLength(1);

    // Something else stores the typed answer and holds the plan.
    const typed = await browser.post("/inbox/3/answer", { csrf: csrfOf(after), from: "list", text: "Split it in two first." });
    expect(typed.status).toBe(303);
    expect(fired).toHaveLength(1);
    expect(await starts.planFor(2)).toMatchObject({ state: "waiting" });
    const done = textOf(await (await browser.get("/inbox")).text());
    expect(done).toContain("No card is waiting for an answer.");
    expect(done).toContain("Answered 2");
    expect(done).toContain("Answered: Something else: Split it in two first.");
  });

  it("draws a plan that says what it changes in eight parts, and one that does not as before", async () => {
    const pull = issue(10, { title: "Hub part 2", body: "Fixes #1", pull_request: { merged_at: null } });
    const { db, run, browser } = await app(undefined, [...ITEMS, pull]);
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
    const html = await (await browser.get("/inbox")).text();
    const fix = html.slice(html.indexOf('id="card-1"'), html.indexOf("</article>", html.indexOf('id="card-1"')));
    const parts = [
      'aria-label="Fix-up plan"', // 1. the kind, whose and when
      `<h2 class="cq" id="card-q-1" title="Merge main into #10?">${FIX_UP.outcome}</h2>`, // 2. the outcome, not the question
      '<dl class="cf">', // 3. the facts
      '<ul class="cc" aria-label="What changes">', // 4. before → after
      '<ul class="cy" aria-label="What you will see">', // 5. what you will see
      '<div class="czs">', // 6. the size
      '<form method="post" action="/inbox/1/answer" class="cop"', // 7. the answers
      '<div class="cl">', // 8. the links
    ];
    const at = parts.map((part) => fix.indexOf(part));
    expect(at.every((place) => place >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // Each side of a change is a symbol with its word as its name, then a short label.
    expect(fix).toContain('<span class="s bad" role="img" aria-label="Conflict" title="Conflict"></span><span class="el">Conflicts with main</span>');
    expect(fix).toContain('<span class="s wt" role="img" aria-label="In the queue" title="In the queue"></span><span class="el">In the queue</span>');
    // The pull request with its lines, as tiles with a meter of added against taken out.
    expect(textOf(fix)).toContain("Pull request #10 +120 −30");
    expect(fix).toMatch(/<span class="v">7<\/span><span class="w">Files<\/span>/);
    expect(fix).toMatch(/<span class="v">150<\/span><span class="w">Lines<\/span><span class="mtr" role="img" aria-label="120 added, 30 taken out">/);
    // The recommended answer first, the build marked, one small line each, no "Starts the build" sentence.
    expect([...fix.matchAll(/name="option" value="(\d)"/g)].map((found) => found[1])).toEqual(["1", "2", "3"]);
    expect(fix.match(/aria-label="Starts the build"/g)).toHaveLength(2);
    expect(textOf(fix)).not.toContain("Recommended because");
    expect(fix).toContain('<a class="cxl" href="/pulls/10">Open the PR</a>');
    expect(fix).toMatch(/<details class="cx" id="card-own-1"><summary>Answer in your own words<\/summary><form[^>]*>(?:<input[^>]*>)*<textarea/);
    expect(fix).toContain("<summary>Read the whole plan</summary>");

    const fresh = html.slice(html.indexOf('id="card-2"'), html.indexOf("</article>", html.indexOf('id="card-2"')));
    expect(fresh).toContain('aria-label="New work plan"');
    expect(textOf(fresh)).toContain("Pull request New");
    expect(fresh).not.toContain("Open the PR");
    expect(fresh).toMatch(/<span class="v">Console only<\/span><span class="w">Where<\/span>/);
    expect(fresh).toMatch(/<span class="v">1<\/span><span class="w">Migration<\/span>/);
    // Without a pull request read, lines have no meter.
    expect(fresh).not.toContain('class="mtr"');
    // The recommended answer comes first, and still answers with its own number.
    expect([...fresh.matchAll(/name="option" value="(\d)"/g)].map((found) => found[1])).toEqual(["2", "1"]);

    // A pressed answer on the new card starts its build as on any card.
    expect((await browser.post("/inbox/1/answer", { csrf: csrfOf(html), option: "1" })).status).toBe(303);
  });

  it("keeps the layout every card had for a plan posted without an outcome", async () => {
    const { run, browser } = await app();
    await run("post_plan", "planner", { issue: 1, plan: "Plain." });
    const html = await (await browser.get("/inbox")).text();
    expect(html).toContain('<article class="cd" id="card-1"');
    expect(html).not.toContain('class="cd cdf"');
    expect(html).toContain('placeholder="Something else: your own answer"');
  });

  it("says Needs you nowhere: the page is the Inbox, and the old address moves there", async () => {
    const { browser } = await app();
    for (const path of ["/inbox", "/agents", "/issues", "/issues/1", "/pulls", "/roadmap", "/metrics", "/health", "/settings"]) {
      const page = await browser.get(path);
      expect([path, page.status]).toEqual([path, 200]);
      expect([path, (await page.text()).toLowerCase().includes("needs you")]).toEqual([path, false]);
    }
    expect(textOf(await (await browser.get("/inbox")).text())).toContain("Inbox");
    const moved = await browser.get("/needs-you");
    expect([moved.status, moved.headers.get("location")]).toEqual([301, "/inbox"]);
  });

  it("takes an answer pressed on a page drawn before the rename, at its old address", async () => {
    const { run, browser, fired } = await app();
    await run("post_plan", "planner", { issue: 1, plan: "A plan." });
    const html = await (await browser.get("/inbox")).text();
    const pressed = await browser.post("/needs-you/1/answer", { csrf: csrfOf(html), option: "1" });
    expect([pressed.status, pressed.headers.get("location")]).toEqual([303, "/inbox?done=started&start=1"]);
    expect(fired).toHaveLength(1);
  });

  it("needs the form's token, takes only the card's options, and says a refusal on the card", async () => {
    // Anthropic's 429 is room, which waits in the start queue (#7018); a token it no longer takes is a refusal.
    const { run, browser, fired, cards } = await app(() => ({ ok: false, reason: "http_401" }));
    await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const html = await (await browser.get("/inbox")).text();
    expect((await browser.post("/inbox/1/answer", { csrf: "wrong", option: "1" })).status).toBe(403);
    expect((await browser.post("/inbox/1/answer", { csrf: csrfOf(html), option: "1" }, { Origin: "https://elsewhere.example" })).status).toBe(403);
    expect(fired).toHaveLength(0);

    const outside = await browser.post("/inbox/1/answer", { csrf: csrfOf(html), option: "5" });
    expect(outside.status).toBe(409);
    expect(textOf(await outside.text())).toContain("That is not one of the card's options.");
    expect((await browser.post("/inbox/99/answer", { csrf: csrfOf(html), option: "1" })).status).toBe(409);

    // Anthropic turned the start away: the card is still open, with the reason on it.
    const refused = await browser.post("/inbox/1/answer", { csrf: csrfOf(html), option: "1" });
    expect(refused.status).toBe(502);
    const page = await refused.text();
    expect(page).toMatch(/<article class="cd" id="card-1"[^>]*>.*?role="alert".*?Anthropic did not take the token/);
    // And in the frame's line, which stays until it is closed (#7187): a press never ends in silence.
    expect(page).toMatch(/<div class="ntc bad" role="alert" data-notice="stay">.*?Anthropic did not take the token/);
    expect((await cards.open()).length).toBe(1);
  });

  it("says where the build is in line after a press, with a link to its row, and that it was there already on a second yes (#7187)", async () => {
    const { run, browser, db, starts } = await app(() => ({ ok: false, reason: "http_429" }));
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const held = await run("post_plan", "planner-2", { issue: 2, plan: "Another." });
    const html = await (await browser.get("/inbox")).text();
    const card = (await db.query<{ id: string | number }>("select id from console.agent_cards where plan_id = $1", [posted.plan])).rows[0]?.id;
    const other = (await db.query<{ id: string | number }>("select id from console.agent_cards where plan_id = $1", [held.plan])).rows[0]?.id;
    const pressed = await browser.post(`/inbox/${card}/answer`, { csrf: csrfOf(html), option: "1" });
    const row = (await starts.planFor(1))?.standing;
    if (row?.kind !== "queued") throw new Error(`Not queued: ${row?.kind}`);
    expect([pressed.status, pressed.headers.get("location")]).toEqual([303, `/inbox?done=in_line&row=${row.row}`]);
    const landed = await (await browser.get(pressed.headers.get("location") ?? "")).text();
    expect(landed).toMatch(new RegExp(`<div class="ntc" role="status" data-notice="go">.*?In line, <a href="/queue\\?row=${row.row}">number 1</a>`));
    // The same press again, from a page drawn before: nothing new in line, and the line says it was there already.
    const again = await browser.post(`/inbox/${card}/answer`, { csrf: csrfOf(html), option: "1" });
    expect(again.headers.get("location")).toBe(`/inbox?done=in_line&row=${row.row}&again=1`);
    expect(textOf(await (await browser.get(again.headers.get("location") ?? "")).text())).toContain("Build already in line, number 1");
    expect((await db.query("select 1 from console.agent_queue where kind = 'build' and state = 'waiting'")).rows).toHaveLength(1);

    // "Build the plan" pressed again on the issue's page lands on that same row of the Queue (#7179), with nothing added.
    const built = await browser.post("/issues/1/start", { csrf: csrfOf(html), kind: "build", plan: String(posted.plan), account: "" });
    expect([built.status, built.headers.get("location")]).toEqual([303, `/queue?row=${row.row}`]);
    expect((await db.query("select 1 from console.agent_queue where kind = 'build' and state = 'waiting'")).rows).toHaveLength(1);

    // On their issues' pages, neither plan reads as waiting for a yes once it was answered: one is queued, one closed with no build.
    await browser.post(`/inbox/${other}/answer`, { csrf: csrfOf(html), option: "2" });
    const one = textOf(await (await browser.get("/issues/1")).text());
    // Said once, by the line at the top: the Agents section has the queue's own row for it, not a second plan row.
    expect(one.match(/Build queued, place 1/g) ?? []).toHaveLength(1);
    expect(one).toContain("Waiting for a free slot, number 1 in line.");
    expect(one).not.toContain("waits for a yes");
    const two = textOf(await (await browser.get("/issues/2")).text());
    expect(two).toContain(`Plan ${held.plan}: closed, no build`);
    expect(two).not.toContain("waits for a yes");
  });

  it("says Build already in line on the first press of a card whose plan's build was queued before (#7187)", async () => {
    const { run, browser, db } = await app(() => ({ ok: false, reason: "http_429" }));
    const posted = await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const html = await (await browser.get("/inbox")).text();
    // The build was added while the card stayed open, as it could be before a build in line closed its plan's card.
    const { rows } = await db.query<{ id: string | number }>("update console.agent_queue set state = 'waiting', reason = null where plan_id = $1 returning id", [posted.plan]);
    const pressed = await browser.post("/inbox/1/answer", { csrf: csrfOf(html), option: "1" });
    expect([pressed.status, pressed.headers.get("location")]).toEqual([303, `/inbox?done=in_line&row=${Number(rows[0]?.id)}&again=1`]);
    const after = await (await browser.get("/inbox")).text();
    expect(textOf(after)).toContain("No card is waiting for an answer.");
    expect((await db.query("select 1 from console.agent_queue where kind = 'build' and state in ('waiting', 'starting')")).rows).toHaveLength(1);
  });

  it("shows another person's card without its buttons, and refuses their press", async () => {
    const { run } = await app();
    await run("post_plan", "planner", { issue: 1, plan: "The owner's." });
    const teammate = running?.browser();
    await teammate?.signIn(STRANGER);
    const html = (await (await teammate?.get("/inbox"))?.text()) ?? "";
    // Not theirs to answer, so folded away under "Waiting on others", and not counted (#7076).
    const others = /<details class="cdn st" id="others">[\s\S]*?<\/details>/.exec(html)?.[0] ?? "";
    expect(textOf(others)).toContain("Waiting on others 1");
    expect(others).toContain('id="card-1"');
    expect(html.slice(0, html.indexOf('id="others"'))).not.toContain('id="card-1"');
    // The card is not counted; the one row counted is their own account, which has no start address (#6879).
    expect(html).toContain('<span class="el">Inbox</span><span class="ct" title="1">1</span></a>');
    expect(textOf(html)).toContain("Accounts 1 Set up starting Teammate");
    expect(html).toContain('<div class="opt off rec">');
    expect(html).not.toContain('name="option"');
    expect(textOf(html)).toContain(`${OWNER.login}, whose account asked, or the owner answers this.`);
    const pressed = await teammate?.post("/inbox/1/answer", { csrf: (await teammate?.csrf()) ?? "", option: "1" });
    expect(pressed?.status).toBe(403);
    expect(textOf((await pressed?.text()) ?? "")).toContain("or by the owner");
    // The sidebar counts only what the reader can answer: their own account's row, not the owner's card.
    const page = (await (await teammate?.get("/issues"))?.text()) ?? "";
    expect(textOf(page.replace(/<nav[\s\S]*?<\/nav>/, ""))).not.toContain("Inbox");
    expect(page).toContain('<a class="rw" href="/inbox"><svg');
    expect(page).toContain('<span class="el">Inbox</span><span class="ct" title="1">1</span></a>');
  });

  it("answers a card in the Inbox, also from a page drawn while Home still had cards, and counts the reader's cards in the sidebar", async () => {
    const { run, browser, fired } = await app();
    for (const number of [1, 2]) await run("post_plan", `planner-${number}`, { issue: number, plan: "The plan." });
    const html = await (await browser.get("/inbox")).text();
    // Two cards, and Account A, whose task has not reported the current prompt yet (#6986).
    expect(html).toMatch(/<span class="el">Inbox<\/span><span class="ct"[^>]*>3<\/span>/);
    // The Hub is the channel now (#6948): an answer sent from a page Home drew before lands in the Inbox.
    const pressed = await browser.post("/inbox/2/answer", { csrf: csrfOf(html), from: "home", option: "1" });
    expect([pressed.status, pressed.headers.get("location")]).toEqual([303, "/inbox?done=started&start=1"]);
    expect(fired).toHaveLength(1);
    const wrong = await browser.post("/inbox/1/answer", { csrf: csrfOf(html), from: "home", option: "9" });
    expect(wrong.status).toBe(409);
    expect(textOf(await wrong.text())).toContain("Waiting for an answer 1");
  });

  it("tells the open pages when a card is posted or answered, so they update without a reload", async () => {
    const { run, browser, origin } = await app();
    // A tool that posts or answers a card names the cards among what it changed, and both pages listen for them.
    expect(areasForTool("post_plan")).toContain("cards");
    expect(areasForTool("answer_card")).toEqual(expect.arrayContaining(["cards", "plans"]));
    expect(areasForPage("/inbox")).toContain("cards");
    await run("post_plan", "planner", { issue: 1, plan: "The plan." });
    const html = await (await browser.get("/inbox")).text();
    expect(html).toMatch(/<main class="pane" data-live-areas="[a-z,]*cards[a-z,]*">/);

    const stream = await listen(origin, browser, "/live?areas=cards");
    await browser.post("/inbox/1/answer", { csrf: csrfOf(html), option: "2" });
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
describe("a start on the saved prompt", () => {
  const A = { githubId: OWNER.id, label: "Account A" };

  it("plans: check_in, get_start, get_issue, post_plan, and the row reads the current prompt with no test", async () => {
    const { db, run, starts } = await desk();
    expect((await starts.accounts()).find((one) => one.label === "Account A")?.promptVersion).toBeNull();
    const made = await starts.start({ kind: "plan", issue: 1, account: A, by: owner });
    expect(await run("check_in", "planner", { issue: 1, state: "starting", connectors: ["Sentry"] })).toMatchObject({ checked_in: true });
    expect(await run("get_start", "planner", { start: made.id, prompt_version: PROMPT_VERSION })).toEqual({ start: made.id, kind: "plan", steps: START_STEPS.plan, issue: 1, channel: null, message: null });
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
