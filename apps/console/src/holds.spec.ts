import { afterEach, describe, expect, it } from "vitest";

import { inboxFor } from "./agent-talk.js";
import { createCards } from "./cards.js";
import type { Db } from "./db.js";
import { createActs } from "./github-act.js";
import { storeItems } from "./github-copy.js";
import { sweepHolds } from "./holds.js";
import { onHoldWords } from "./hold-words.js";
import { createQueue } from "./queue.js";
import { createStarts, sealKey, type Fire } from "./starts.js";
import { fakeGithub, issue, labelsOf, type Stored } from "./testing/fake-github.js";
import { OWNER, signedIn, STRANGER, testDatabase } from "./testing/harness.js";
import type { ToolContext } from "./tool-kit.js";
import { toolNamed } from "./tools.js";

/**
 * The owner's hold (#7035, plan 283): `set_hold` sets and releases the `parked` label with who and why, the sweep tells
 * the agents on a held issue once, a card's build on a held issue keeps the answer and starts nothing, every start is
 * refused naming the hold, and `check_in` on a held issue leads with it. Anthropic is never called.
 */

const NOON = new Date("2026-12-04T17:00:00Z");
const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire";
const TOKEN_A = "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY = sealKey("a secret only the machine holds");

const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const owner = { githubId: OWNER.id, login: OWNER.login };
const other = { githubId: STRANGER.id, login: STRANGER.login };

async function connection(db: Db, account: { id: number; login: string }, label: string): Promise<number> {
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, $3, 'frapp-console', 'Claude', $4) returning id",
    [account.id, account.login, label, NOON],
  );
  const id = Number(rows[0]?.id);
  await signedIn(db, id);
  return id;
}

/** A session of `connection` checked in on `issue`, as a live agent at work. */
async function workingOn(db: Db, id: string, connectionId: number, number: number) {
  await db.query("insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, state, checked_in_at) values ($1, $2, 'claude', $3, $3, $4, 'working', $3)", [
    id,
    connectionId,
    new Date(NOON.getTime() - 3_600_000),
    number,
  ]);
}

/** A console with the owner's "Account A" and a teammate's "Teammate", and the copy of GitHub holding `items`. */
async function desk(items: Stored[]) {
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, items, NOON);
  const github = fakeGithub(items);
  const ownerConnection = await connection(db, OWNER, "Account A");
  const teammateConnection = await connection(db, STRANGER, "Teammate");
  const fired: string[] = [];
  const fire: Fire = (_url, _token, text) => {
    fired.push(text);
    return Promise.resolve({ ok: true, sessionId: "session_01", sessionUrl: "https://claude.ai/code/session_01" });
  };
  const starts = createStarts({ db, fire, key: () => KEY, now: () => NOON });
  await starts.setAddress(owner, "Account A", URL_A, TOKEN_A);
  const queue = createQueue({ db, starts, now: () => NOON });
  const cards = createCards({ db, queue, now: () => NOON });
  const acts = createActs({ db, app: github.app, now: () => NOON });
  const context = (sessionId: string | null, who: "owner" | "teammate" = "owner"): ToolContext => ({
    db,
    caller: who === "owner" ? { ...owner, connectionId: ownerConnection, label: "Account A" } : { ...other, connectionId: teammateConnection, label: "Teammate" },
    asker: { ...(who === "owner" ? owner : other), name: who === "owner" ? "Paul" : "Shawn", agent: who === "owner" ? "Account A" : "Teammate" },
    session: sessionId ? { id: sessionId, clientName: "claude", clientVersion: null, protocol: null, workingOn: null, branch: null, sessionLink: null, state: null } : null,
    people: [OWNER, STRANGER],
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
  const run = async (name: string, sessionId: string | null, args: Record<string, unknown> = {}, who: "owner" | "teammate" = "owner") =>
    (await toolNamed(name)?.run(context(sessionId, who), args))?.result as Record<string, unknown>;
  /** What the copy would hold after GitHub's delivery: GitHub's own copy of these items, stored. */
  const delivered = async (...numbers: number[]) => storeItems(db, numbers.map((number) => github.issues.get(number) as Stored), NOON);
  const sweep = () => sweepHolds({ db, now: NOON });
  const holdRow = async (number: number) =>
    (await db.query<Record<string, unknown>>("select reason, held_by_login, held_by_name, told_at, released_by_name, released_at from console.holds where issue = $1", [number])).rows[0];
  /** The owner's own press, as a page makes it: no agent. */
  const person = { ...owner, name: "Paul" };
  return { db, github, acts, person, run, sweep, delivered, holdRow, cards, fired, ownerConnection, teammateConnection };
}

describe("set_hold", () => {
  it("holds an issue for the owner with the label, the record and one comment, and releases it without starting anything", async () => {
    const { github, acts, person, run, holdRow, fired } = await desk([issue(5, { labelled: ["P2"] })]);
    const held = await run("set_hold", "hub", { issue: 5, on: true, reason: "spacing only" });
    expect(held).toMatchObject({ number: 5, held: true, changed: true, hold: { held_by: "Paul", reason: "spacing only" } });
    // The Roadmap's Park on an issue already held asks for no reason, and changes nothing: the reason stands.
    expect(await acts.park(person, 5, true, null)).toBe(false);
    expect(labelsOf(github.issues.get(5))).toEqual(["P2", "parked"]);
    expect(await holdRow(5)).toMatchObject({ reason: "spacing only", held_by_login: OWNER.login, held_by_name: "Paul", told_at: null, released_at: null });
    expect(github.comments.get(5)?.map((comment) => comment.body.split("\n")[0])).toEqual([
      "Held by Paul: spacing only. No agent is started on it, and no pull request that closes it is queued, until the hold is released.",
    ]);

    // A hold stops agents, so none lifts it, even one acting for the owner.
    await expect(run("set_hold", "hub", { issue: 5, on: false })).rejects.toThrow(/no agent releases one/);
    expect(labelsOf(github.issues.get(5))).toEqual(["P2", "parked"]);
    // The owner's own press releases it; a second press changes nothing.
    expect(await acts.unpark(person, 5, true)).toBe(true);
    expect(await acts.unpark(person, 5, true)).toBe(false);
    expect(labelsOf(github.issues.get(5))).toEqual(["P2"]);
    expect(await holdRow(5)).toMatchObject({ released_by_name: "Paul", released_at: NOON });
    expect(github.comments.get(5)).toHaveLength(2);
    expect(github.comments.get(5)?.[1]?.body).toMatch(/^Hold released by Paul\. Nothing was started by the release\./);
    // Releasing starts nothing.
    expect(fired).toEqual([]);
  });

  it("keeps an already-told hold told when its reason changes, records Park's missing reason, and takes the record back when GitHub refuses the label", async () => {
    const { github, acts, person, run, sweep, delivered, holdRow } = await desk([issue(5), issue(6), issue(7)]);
    await run("set_hold", "hub", { issue: 5, on: true, reason: "spacing only" });
    await delivered(5);
    expect((await sweep()).told).toEqual([5]);
    await run("set_hold", "hub", { issue: 5, on: true, reason: "now the colours too" });
    expect(await holdRow(5)).toMatchObject({ reason: "now the colours too", told_at: NOON });
    await delivered(5);
    expect((await sweep()).told).toEqual([]);

    // The Roadmap's Park asks for no reason.
    await acts.park(person, 6, true, null);
    expect(await holdRow(6)).toMatchObject({ reason: "(no reason given)", held_by_name: "Paul" });

    github.state.refuse = 502;
    await expect(acts.park(person, 7, true, "wait")).rejects.toThrow();
    expect(await holdRow(7)).toBeUndefined();
  });

  it("is refused to anyone who does not act for the owner, and asks for a reason", async () => {
    const { github, run } = await desk([issue(5)]);
    await expect(run("set_hold", "theirs", { issue: 5, on: true, reason: "mine" }, "teammate")).rejects.toThrow(/only the owner holds or releases/);
    await expect(run("set_hold", "theirs", { issue: 5, on: false }, "teammate")).rejects.toThrow(/only the owner holds or releases/);
    await expect(run("set_hold", "hub", { issue: 5, on: true })).rejects.toThrow(/needs a "reason"/);
    await expect(run("set_hold", "hub", { issue: 5, on: true, reason: "   " })).rejects.toThrow(/needs a "reason"/);
    await expect(run("set_hold", "hub", { issue: 5, on: false, reason: "why" })).rejects.toThrow(/goes with "on": true/);
    expect(labelsOf(github.issues.get(5))).toEqual([]);
    expect(github.sent).toEqual([]);
  });

  it("keeps nothing shaped like a secret in the reason", async () => {
    const { run, holdRow } = await desk([issue(5)]);
    await run("set_hold", "hub", { issue: 5, on: true, reason: `key ghp_${"a".repeat(36)} leaked` });
    expect((await holdRow(5))?.reason).toBe("key [hidden] leaked");
  });
});

describe("the hold sweep", () => {
  it("tells a live agent on the issue and on its pull request once, on their next call, and the queue rows say it is held", async () => {
    const { db, acts, person, run, sweep, delivered, ownerConnection, teammateConnection } = await desk([issue(5, { labelled: ["P2"] }), issue(8, { pull_request: {}, title: "Pull 8", body: "Fixes #5" })]);
    await workingOn(db, "builder", teammateConnection, 5);
    await workingOn(db, "babysitter", ownerConnection, 8);
    await workingOn(db, "elsewhere", ownerConnection, 9);
    await db.query(
      "insert into console.agent_queue (kind, issue, by_github_id, by_login, position, state, created_at, changed_at) values ('plan', 5, $1, $2, 1, 'waiting', $3, $3)",
      [OWNER.id, OWNER.login, NOON],
    );

    await run("set_hold", "hub", { issue: 5, on: true, reason: "spacing only" });
    // Nothing is told until the copy has the label: GitHub's delivery brings it, and the sweep follows.
    await delivered(5);
    expect(await sweep()).toEqual({ found: [], released: [], told: [5] });

    const said = "Paul held #5: spacing only. Stop, push your work in progress to your branch, do not queue, and check in as blocked.";
    for (const session of ["builder", "babysitter"]) {
      const inbox = (await inboxFor(db, session, "check_in", NOON)) as { console_inbox: { messages: { text: string; from: string }[] } };
      expect(inbox.console_inbox.messages.map((message) => message.text)).toEqual([said]);
    }
    expect(await inboxFor(db, "elsewhere", "check_in", NOON)).toBeNull();
    const { rows } = await db.query<{ reason: string }>("select reason from console.agent_queue where issue = 5");
    expect(rows).toEqual([{ reason: "On hold: held by Paul." }]);

    // A second sweep sends nothing again.
    expect(await sweep()).toEqual({ found: [], released: [], told: [] });
    expect((await db.query("select 1 from console.agent_messages")).rows).toHaveLength(2);

    // Released: the queue's rows lose the hold's words, and the agents told of it are told it is over.
    await acts.unpark(person, 5, true);
    expect((await db.query<{ reason: string | null }>("select reason from console.agent_queue where issue = 5")).rows).toEqual([{ reason: null }]);
    await delivered(5);
    await sweep();
    const over = (await inboxFor(db, "builder", "check_in", NOON)) as { console_inbox: { messages: { text: string }[] } };
    expect(over.console_inbox.messages.map((message) => message.text)).toEqual(["The hold on #5 was released by Paul. An earlier message telling you to stop no longer stands."]);
  });

  it("records a label set and taken off by hand on GitHub, and tells the agents both times", async () => {
    const { db, github, sweep, holdRow, teammateConnection } = await desk([issue(6)]);
    await workingOn(db, "builder", teammateConnection, 6);
    (github.issues.get(6) as Stored).labels = [{ name: "parked", color: "ededed" }];
    (github.issues.get(6) as Stored).updated_at = "2026-12-04T17:00:05Z";
    await storeItems(db, [github.issues.get(6) as Stored], NOON);
    expect(await sweep()).toEqual({ found: [6], released: [], told: [6] });
    expect(await holdRow(6)).toMatchObject({ held_by_name: null, reason: null });
    const first = (await inboxFor(db, "builder", "check_in", NOON)) as { console_inbox: { messages: { text: string }[] } };
    expect(first.console_inbox.messages[0]?.text).toBe("#6 was put on hold on GitHub. Stop, push your work in progress to your branch, do not queue, and check in as blocked.");

    (github.issues.get(6) as Stored).labels = [];
    (github.issues.get(6) as Stored).updated_at = "2026-12-04T17:00:09Z";
    await storeItems(db, [github.issues.get(6) as Stored], NOON);
    expect(await sweep()).toEqual({ found: [], released: [6], told: [] });
    expect(await holdRow(6)).toMatchObject({ released_by_name: "on GitHub" });
    // A message to an issue still reaches a session that starts on it for two weeks, so the release is said too.
    const second = (await inboxFor(db, "builder", "check_in", NOON)) as { console_inbox: { messages: { text: string }[] } };
    expect(second.console_inbox.messages.map((message) => message.text)).toEqual(["The hold on #6 was released on GitHub. An earlier message telling you to stop no longer stands."]);
    expect(await sweep()).toEqual({ found: [], released: [], told: [] });
  });

  it("does not take a copy one step behind the console's own hold or release for a change made on GitHub", async () => {
    const { db, acts, person, run, sweep, holdRow, delivered } = await desk([issue(7)]);
    // The copy keeps only newer reads, so a read one step behind is written straight in.
    const stale = (labelled: string[]) =>
      db.query("update console.github_items set labels = $2::jsonb, updated_at = $3 where number = $1", [7, JSON.stringify(labelled.map((name) => ({ name }))), "2026-12-04T16:59:00Z"]);
    // Held, and the copy has a read from before the label went on: not a release on GitHub, and nothing told yet.
    await run("set_hold", "hub", { issue: 7, on: true, reason: "wait" });
    await stale([]);
    expect(await sweep()).toEqual({ found: [], released: [], told: [] });
    expect(await holdRow(7)).toMatchObject({ released_at: null });
    await delivered(7);
    expect((await sweep()).told).toEqual([7]);
    // Released, and the copy has a read from before the label came off: not a new hold set on GitHub.
    await acts.unpark(person, 7, true);
    await stale(["parked"]);
    expect(await sweep()).toEqual({ found: [], released: [], told: [] });
    expect(await holdRow(7)).toMatchObject({ released_by_name: "Paul" });
  });

  it("records a label it first sees long after the issue last changed without telling anyone, as a restored console's copy fills", async () => {
    const { db, sweep, holdRow, teammateConnection } = await desk([issue(6, { labelled: ["parked"], updated_at: "2026-12-01T09:00:00Z" })]);
    await workingOn(db, "builder", teammateConnection, 6);
    expect(await sweep()).toEqual({ found: [6], released: [], told: [] });
    expect(await holdRow(6)).toMatchObject({ held_by_name: null, told_at: NOON });
    expect(await inboxFor(db, "builder", "check_in", NOON)).toBeNull();
  });

  it("sends nothing for an issue that was parked before the console kept holds", async () => {
    const db = await testDatabase();
    open.push(db);
    // The migration's seed: every open issue parked when it ran is recorded as already told.
    await storeItems(db, [issue(9, { labelled: ["parked"] })], NOON);
    await db.query("insert into console.holds (issue, held_at, told_at) values (9, $1, $1)", [NOON]);
    expect(await sweepHolds({ db, now: NOON })).toEqual({ found: [], released: [], told: [] });
    expect((await db.query("select 1 from console.agent_messages")).rows).toEqual([]);
  });
});

describe("work on a held issue", () => {
  it("refuses start_agent of a plan or a build, naming who held it, when and why", async () => {
    const { run, delivered, fired } = await desk([issue(5, { labelled: ["P2"] })]);
    await run("set_hold", "hub", { issue: 5, on: true, reason: "spacing only" });
    await delivered(5);
    const words = '#5 is on hold: held by Paul at 2026-12-04 17:00 UTC, "spacing only".';
    await expect(run("start_agent", "hub", { issue: 5, kind: "plan" })).rejects.toThrow(words);
    await expect(run("start_agent", "hub", { issue: 5, kind: "build", plan: 1 })).rejects.toThrow(words);
    expect(fired).toEqual([]);
    expect(onHoldWords(5, null)).toBe("#5 is on hold: held on GitHub.");
  });

  it("keeps a card's build pick on a held issue, answers the card, starts nothing, and leaves the plan waiting", async () => {
    const { db, run, cards, delivered, fired } = await desk([issue(5, { labelled: ["P2"] })]);
    const posted = await run("post_plan", "planner", { issue: 5, plan: "Change the one line." });
    await run("set_hold", "hub", { issue: 5, on: true, reason: "spacing only" });
    await delivered(5);
    const [card] = await cards.open();
    // Through the tool, as an agent passing on the owner's pick does.
    const told = await run("answer_card", "hub", { card: card?.id, option: 1 });
    expect(told).toMatchObject({ changed: true, not_started: '#5 is on hold: held by Paul at 2026-12-04 17:00 UTC, "spacing only".' });
    expect(told.next).toMatch(/^The answer is kept, and nothing was started/);
    const answered = { ...(await cards.answer(card?.id ?? 0, { option: 0 }, { ...owner, owner: true })), first: told };
    // A second press finds it answered, and still starts nothing.
    expect(answered).toMatchObject({ done: false, started: null, queued: null });
    expect(answered.card).toMatchObject({ state: "answered", answerOption: 0 });
    expect(fired).toEqual([]);
    const { rows } = await db.query<{ state: string }>("select state from console.agent_plans where id = $1", [posted.plan]);
    expect(rows).toEqual([{ state: "waiting" }]);
  });

  it("answers check_in on a held issue with the hold first", async () => {
    const { db, run, delivered, ownerConnection } = await desk([issue(5, { labelled: ["P2"] }), issue(6)]);
    await workingOn(db, "builder", ownerConnection, 5);
    await run("set_hold", "hub", { issue: 5, on: true, reason: "spacing only" });
    await delivered(5);
    const answer = await run("check_in", "builder", { issue: 5, state: "working" });
    expect(Object.keys(answer)[0]).toBe("hold");
    expect(answer.hold).toMatchObject({ held_by: "Paul", held_at: NOON.toISOString(), reason: "spacing only", do_now: expect.stringMatching(/^Stop\./) });
    expect((await run("check_in", "builder", { issue: 6, state: "working" })).hold).toBeUndefined();
    expect(await run("get_issue", "builder", { number: 5, comments: false })).toMatchObject({ hold: { by: "Paul", reason: "spacing only" } });
    expect(await run("get_issue", "builder", { number: 6, comments: false })).toMatchObject({ hold: null });
  });
});
