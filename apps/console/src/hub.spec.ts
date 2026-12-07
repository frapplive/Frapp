import { afterEach, describe, expect, it } from "vitest";

import { withoutTexts } from "./agent-mcp.js";
import type { Db } from "./db.js";
import { NOT_RECORDED } from "./secret-shapes.js";
import { answeringAccount, cannotAnswer, NO_ACCOUNT } from "./http/hub-http.js";
import { storeItems } from "./github-copy.js";
import { asksClaude, FOLLOW_MINUTES, followsAnswer, markAnswer, markRead, message, postMessage, readChannel, readThread, UNMARKED_HOURS, unreadForYou, waitingAnswer, type Thread } from "./hub.js";
import { channelPage, foldAt, messagesHtml, words, type ChannelData } from "./http/hub-pages.js";
import { issueAgents, silentLines } from "./http/start-pages.js";
import type { Linked } from "./work.js";
import { issue } from "./testing/fake-github.js";
import { ANSWER_MOST, createStarts, NotStarted, PROMPT_VERSION, reserveWith, sealKey, START_STEPS, startText, STARTS_AN_HOUR, TASK_PROMPT, type Account, type Fire, type Fired } from "./starts.js";
import { createQueue } from "./queue.js";
import { behindSettled } from "./drain.js";
import { csrfOf, OWNER, type Running, start, STRANGER, testDatabase, textOf } from "./testing/harness.js";
import type { ToolContext } from "./tool-kit.js";
import { toolNamed } from "./tools.js";

// The Hub is off in the running console (hub-switch.ts `HUB_ENABLED`, #7172). Everything here runs with it on (`hub: true`), so the dark code stays proven.
const ANSWER_RESERVE = reserveWith(true);

/**
 * The Hub's channel, step 1 of #6866: people write in `#dev`, and an
 * `@Claude` starts an answer in the writer's own Claude account, whose agent
 * reads its start with get_start and replies once with post_reply. Anthropic
 * is never called: `fire` is a stand-in that records what it was handed.
 */

const NOON = new Date("2026-12-05T17:00:00Z");
const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire";
const TOKEN_A = "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY = sealKey("a secret only the machine holds");

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const owner = { githubId: OWNER.id, login: OWNER.login };
const other = { githubId: STRANGER.id, login: STRANGER.login };

async function connection(db: Db, account: { id: number; login: string }, label: string): Promise<number> {
  const { rows } = await db.query<{ id: string | number }>(
    "insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, $3, 'frapp-console', 'Claude', $4) returning id",
    [account.id, account.login, label, NOON],
  );
  return Number(rows[0]?.id);
}

function fakeFire(answer: () => Fired = () => ({ ok: true, sessionId: "session_01", sessionUrl: "https://claude.ai/code/session_01" })) {
  const fired: { url: string; token: string; text: string }[] = [];
  const fire: Fire = (url, token, text) => {
    fired.push({ url, token, text });
    return Promise.resolve(answer());
  };
  return { fire, fired };
}

/** A database with Account A connected for the owner and its start address stored, and a desk to start from. */
async function desk() {
  const db = await testDatabase();
  open.push(db);
  const connectionId = await connection(db, OWNER, "Account A");
  const { fire, fired } = fakeFire();
  let clock = NOON;
  const starts = createStarts({ hub: true, db, fire, key: () => KEY, now: () => clock });
  await starts.setAddress(owner, "Account A", URL_A, TOKEN_A);
  const context = (sessionId: string | null, caller: { githubId: number; login: string; connectionId: number; label: string } = { ...owner, connectionId, label: "Account A" }): ToolContext => ({
    db,
    caller,
    asker: { githubId: caller.githubId, login: caller.login, name: caller.login, agent: caller.label },
    session: sessionId ? { id: sessionId, clientName: "claude", clientVersion: null, protocol: null, workingOn: null, branch: null, sessionLink: null, state: null } : null,
    people: [],
    now: clock,
    publicUrl: "https://console.example",
    acts: null,
    writing: () => Promise.resolve({ can: true, why: "" }),
    comments: () => Promise.resolve(null),
    commented: () => {},
    starts,
    queue: createQueue({ hub: true, db, starts, now: () => clock }),
    cards: null,
  });
  const run = async (name: string, sessionId: string | null, args: Record<string, unknown>, caller?: Parameters<typeof context>[1]) =>
    (await toolNamed(name)?.run(context(sessionId, caller), args))?.result as Record<string, unknown>;
  /** A test start on Account A whose agent called get_start: the account now runs the current prompt. */
  const proven = async () => {
    const test = await starts.start({ kind: "test", issue: null, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
    await run("get_start", "tester", { start: test.id, prompt_version: PROMPT_VERSION });
  };
  return { db, starts, fired, connectionId, context, run, proven, tick: (seconds: number) => (clock = new Date(clock.getTime() + seconds * 1000)) };
}

const refusal = async (work: Promise<unknown>) => {
  const error = await work.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  expect(error).toBeInstanceOf(Error);
  return (error as Error).message;
};

describe("a channel", () => {
  it("keeps messages and replies one level deep, and reads oldest first", async () => {
    const db = await testDatabase();
    open.push(db);
    const first = await postMessage(db, owner, { channel: "dev", text: "  What merged today?  " }, NOON);
    expect(first.text).toBe("What merged today?");
    const reply = await postMessage(db, other, { channel: "dev", text: "Two pull requests.", replyTo: first.id }, NOON);
    const second = await postMessage(db, other, { channel: "dev", text: "Thanks" }, NOON);
    expect(await refusal(postMessage(db, owner, { channel: "dev", text: "A reply to a reply", replyTo: reply.id }))).toMatch(/one level deep/);
    expect(await refusal(postMessage(db, owner, { channel: "general", text: "Hello" }))).toMatch(/no channel/);
    expect(await refusal(postMessage(db, owner, { channel: "dev", text: "   " }))).toMatch(/Nothing was written/);

    const threads = await readChannel(db, "dev");
    expect(threads.map((thread) => [thread.id, thread.replies.map((one) => one.id)])).toEqual([
      [first.id, [reply.id]],
      [second.id, []],
    ]);
    expect((await readThread(db, reply.id))?.id).toBe(first.id);
  });

  it("refuses a text shaped like a secret, and stores nothing", async () => {
    const db = await testDatabase();
    open.push(db);
    expect(await refusal(postMessage(db, owner, { channel: "dev", text: `here: ${TOKEN_A}` }))).toMatch(/token or a key/);
    expect((await db.query("select 1 from console.hub_messages")).rows).toEqual([]);
  });

  it("hears @Claude as a word, in any case, and nothing else", () => {
    for (const text of ["@Claude what changed?", "hey @claude, look", "(@CLAUDE)", "@Claude"]) expect(asksClaude(text)).toBe(true);
    for (const text of ["claude what changed?", "mail me@claude.ai", "@Claudette", "@claude-bot", "@@claude"]) expect(asksClaude(text)).toBe(false);
  });
});

describe("an answer start", () => {
  it("is refused for an account whose task has not proved it runs the current prompt", async () => {
    const { db, starts, fired } = await desk();
    const asked = await postMessage(db, owner, { channel: "dev", text: "@Claude hi" }, NOON);
    const error = await starts.start({ kind: "answer", issue: null, message: asked.id, account: { githubId: OWNER.id, label: "Account A" }, by: owner }).catch((thrown: unknown) => thrown);
    expect(error).toBeInstanceOf(NotStarted);
    expect((error as Error).message).toMatch(/Store the new prompt and run a test start/);
    expect(fired).toEqual([]);
  });

  it("carries ids only, is read with get_start's fixed steps, and is one per message for ten minutes", async () => {
    const { db, starts, fired, run, proven, tick } = await desk();
    await proven();
    expect((await starts.accounts())[0]?.promptSeenAt).toEqual(NOON);
    const asked = await postMessage(db, owner, { channel: "dev", text: "@Claude what changed in the console this week?" }, NOON);
    const made = await starts.start({ kind: "answer", issue: null, message: asked.id, account: { githubId: OWNER.id, label: "Account A" }, by: owner });

    const handed = JSON.parse(fired.at(-1)?.text ?? "{}") as Record<string, unknown>;
    // The same keys as every start: what was asked never leaves the console in the payload.
    expect(Object.keys(handed)).toEqual(Object.keys(JSON.parse(startText({ id: 1, kind: "plan", issue: 1, plan: null, account: "A", by: "b" })) as object));
    expect(handed).toMatchObject({ start: made.id, kind: "answer", issue: null, plan: null });
    expect(JSON.stringify(handed)).not.toContain("console this week");

    const steps = await run("get_start", "answerer", { start: made.id });
    expect(steps).toEqual({ start: made.id, kind: "answer", steps: START_STEPS.answer, issue: null, channel: "dev", message: asked.id });

    expect(await refusal(starts.start({ kind: "answer", issue: null, message: asked.id, account: { githubId: OWNER.id, label: "Account A" }, by: owner }))).toMatch(/last 10 minutes/);
    tick(11 * 60);
    await starts.start({ kind: "answer", issue: null, message: asked.id, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
  });

  it("counts against the account's hour like every start", async () => {
    const { db, starts, proven } = await desk();
    await proven();
    for (let made = 1; made < STARTS_AN_HOUR; made += 1) {
      const asked = await postMessage(db, owner, { channel: "dev", text: `@Claude question ${made}` }, NOON);
      await starts.start({ kind: "answer", issue: null, message: asked.id, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
    }
    const last = await postMessage(db, owner, { channel: "dev", text: "@Claude one too many" }, NOON);
    expect(await refusal(starts.start({ kind: "answer", issue: null, message: last.id, account: { githubId: OWNER.id, label: "Account A" }, by: owner }))).toMatch(/in the last hour/);
  });

  it("is read only from its own account, and taken by one session", async () => {
    const { db, starts, run, proven } = await desk();
    await proven();
    const theirs = await connection(db, STRANGER, "Shawn");
    const asked = await postMessage(db, owner, { channel: "dev", text: "@Claude hi" }, NOON);
    const made = await starts.start({ kind: "answer", issue: null, message: asked.id, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
    expect(await refusal(run("get_start", "theirs", { start: made.id }, { ...other, connectionId: theirs, label: "Shawn" }))).toMatch(/No start \d+ was made in this account/);
    await run("get_start", "answerer", { start: made.id });
    expect(await refusal(run("get_start", "another", { start: made.id }))).toMatch(/already taken by another session/);
    // The same session reading it again is fine.
    await run("get_start", "answerer", { start: made.id });
  });

  it("is replied to once, by its own session, under its own message", async () => {
    const { db, starts, run, proven, tick } = await desk();
    await proven();
    const asked = await postMessage(db, owner, { channel: "dev", text: "@Claude hi" }, NOON);
    const elsewhere = await postMessage(db, owner, { channel: "dev", text: "Another message" }, NOON);
    const made = await starts.start({ kind: "answer", issue: null, message: asked.id, account: { githubId: OWNER.id, label: "Account A" }, by: owner });

    expect(await refusal(run("post_reply", "answerer", { message: asked.id, text: "Hello" }))).toMatch(/not started to answer/);
    await run("get_start", "answerer", { start: made.id });
    expect(await refusal(run("post_reply", "stranger-session", { message: asked.id, text: "Hello" }))).toMatch(/not started to answer/);
    expect(await refusal(run("post_reply", "answerer", { message: elsewhere.id, text: "Hello" }))).toMatch(/not started to answer/);

    tick(74);
    const replied = await run("post_reply", "answerer", { message: asked.id, text: "Hello. I read list_pulls." });
    expect(replied).toMatchObject({ replied: true, channel: "dev" });
    const reply = await message(db, replied.id as number);
    expect(reply).toMatchObject({ replyTo: asked.id, label: "Account A", login: OWNER.login });
    expect(((reply?.at.getTime() ?? 0) - NOON.getTime()) / 1000).toBe(74);

    expect(await refusal(run("post_reply", "answerer", { message: asked.id, text: "Twice" }))).toMatch(/answered it already/);
    expect(await refusal(run("post_reply", "answerer", { message: replied.id as number, text: "Under a reply" }))).toMatch(/one level deep/);
  });
});

describe("the account an @Claude runs in", () => {
  const at = new Date("2026-12-05T15:00:00Z");
  const account = (label: string, more: Partial<Account> = {}): Account => ({
    githubId: OWNER.id,
    login: OWNER.login,
    label,
    ready: true,
    setAt: at,
    startedLastHour: 0,
    room: STARTS_AN_HOUR,
    planRoom: STARTS_AN_HOUR - 3,
    lastStartAt: null,
    working: [],
    limitUntil: null,
    promptSeenAt: at,
    promptVersion: 1,
    lastCheckInAt: null,
    silentSince: null,
    lastTestAt: null,
    testOut: false,
    buildUntakenAt: null,
    signedIn: true,
    refusedFor: null,
    ...more,
  });

  it("passes over the writer's account that is at its usage limit for one that is not", () => {
    const limited = account("Account A", { limitUntil: new Date("2026-12-05T18:00:00Z") });
    expect(answeringAccount([limited, account("Account B")], { githubId: OWNER.id }, at)?.label).toBe("Account B");
    // Once the limit has lifted, the first is the first again.
    expect(answeringAccount([limited, account("Account B")], { githubId: OWNER.id }, new Date("2026-12-05T19:00:00Z"))?.label).toBe("Account A");
    // With nothing else, the limited one is still named, so the start says why it was refused.
    expect(answeringAccount([limited], { githubId: OWNER.id }, at)?.label).toBe("Account A");
  });

  it("passes over an account not picking up starts, and says so when it is the only one (#7087)", () => {
    const silent = account("Account A", { silentSince: new Date("2026-12-05T14:00:00Z") });
    expect(answeringAccount([silent, account("Account B")], { githubId: OWNER.id }, at)?.label).toBe("Account B");
    expect(cannotAnswer([silent, account("Account B")], { githubId: OWNER.id }, at)).toBeNull();
    expect(cannotAnswer([silent], { githubId: OWNER.id }, at)?.words).toBe("@Claude can't answer you: Account A has not picked up a start since December 5 at 9:00 AM.");
  });
});

describe("the saved prompt", () => {
  it("names no kind: every kind's steps come from get_start, with the prompt's version", () => {
    expect(TASK_PROMPT).toContain(`Call get_start with the payload's start number and "prompt_version": ${PROMPT_VERSION}. Follow the steps it answers.`);
    expect(TASK_PROMPT).toContain(`version ${PROMPT_VERSION}.`);
    for (const word of ['"build"', '"test"', '"answer"', "kind is", "get_plan", "post_plan", "get_issue", "Never merge", "whoami"]) expect(TASK_PROMPT).not.toContain(word);
    // "plan" is there once, as a key of the payload, and in no step.
    expect(TASK_PROMPT.match(/plan/g)).toHaveLength(1);
    for (const word of ["check_in", "get_start", "report_gap", '"connectors"', "limit_hit", "routine-fire-payload"]) expect(TASK_PROMPT).toContain(word);
    expect(START_STEPS.test).toContain("Call whoami, then check_in");
  });

  it("is proved again after the address is stored again", async () => {
    const { starts, proven } = await desk();
    await proven();
    expect((await starts.accounts())[0]).toMatchObject({ promptVersion: PROMPT_VERSION });
    expect((await starts.accounts())[0]?.promptSeenAt).not.toBeNull();
    await starts.setAddress(owner, "Account A", URL_A, TOKEN_A);
    expect((await starts.accounts())[0]).toMatchObject({ promptSeenAt: null, promptVersion: null });
  });
});

describe("a test start", () => {
  it("made before the address was stored again does not prove the new task's prompt", async () => {
    const { starts, run, tick } = await desk();
    const old = await starts.start({ kind: "test", issue: null, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
    tick(60);
    await starts.setAddress(owner, "Account A", URL_A, TOKEN_A);
    await run("get_start", "tester", { start: old.id, prompt_version: PROMPT_VERSION });
    expect((await starts.accounts())[0]).toMatchObject({ promptSeenAt: null, promptVersion: null });
    // A test made since is the proof.
    const fresh = await starts.start({ kind: "test", issue: null, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
    await run("get_start", "tester", { start: fresh.id, prompt_version: PROMPT_VERSION });
    expect((await starts.accounts())[0]?.promptSeenAt).not.toBeNull();
    expect((await starts.accounts())[0]?.promptVersion).toBe(PROMPT_VERSION);
  });
});

describe("the call log", () => {
  it("keeps none of what a Hub tool was sent or answered", () => {
    expect(toolNamed("read_channel")?.private).toBe(true);
    expect(toolNamed("post_reply")?.private).toBe(true);
    expect(withoutTexts({ message: 3, text: "Short.", needs_you: ["Review #1"], details: "- #1" })).toEqual({ message: 3, text: NOT_RECORDED, needs_you: [NOT_RECORDED], details: NOT_RECORDED });
    expect(withoutTexts({ message: 3, text: "a question" })).toEqual({ message: 3, text: NOT_RECORDED });
    expect(withoutTexts({ channel: "dev", messages: [{ id: 1, text: "hi", replies: [{ id: 2, text: "hello" }] }] })).toEqual({
      channel: "dev",
      messages: [{ id: 1, text: NOT_RECORDED, replies: [{ id: 2, text: NOT_RECORDED }] }],
    });
  });
});

describe("the #dev page", () => {

  it("posts a message, starts an @Claude in the writer's own account, and shows the reply with how long it took", async () => {
    const db = await testDatabase();
    open.push(db);
    let clock = NOON;
    const connectionId = await connection(db, OWNER, "Account A");
    const fake = fakeFire();
    running = await start({ hub: true, db, now: () => clock, allowlist: [OWNER, STRANGER], fire: fake.fire, startKey: () => KEY });
    const starts = createStarts({ hub: true, db, fire: fake.fire, key: () => KEY, now: () => clock });
    await starts.setAddress(owner, "Account A", URL_A, TOKEN_A);
    const test = await starts.start({ kind: "test", issue: null, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
    await starts.steps(test.id, { githubId: OWNER.id, label: "Account A" }, "tester");

    const browser = running.browser();
    await browser.signIn(OWNER);
    expect((await browser.get("/hub")).headers.get("location")).toBe("/hub/dev");
    const page = await (await browser.get("/hub/dev")).text();
    expect(textOf(page)).toContain("No messages yet");
    const csrf = csrfOf(page);

    const plain = await browser.post("/hub/dev", { csrf, text: "Morning, all <b>bold</b>" });
    expect(plain.status).toBe(303);
    await behindSettled();
    expect(fake.fired.length).toBe(1);

    const asked = await browser.post("/hub/dev", { csrf, text: "@Claude what changed in the console this week?" });
    expect(asked.status).toBe(303);
    // The start is made after the post is answered (drain.ts `afterAnswer`).
    await behindSettled();
    expect(fake.fired.length).toBe(2);
    const id = Number(/#m(\d+)$/.exec(asked.headers.get("location") ?? "")?.[1]);
    let shown = await (await browser.get("/hub/dev")).text();
    expect(shown).toContain("Morning, all &lt;b&gt;bold&lt;/b&gt;");
    expect(textOf(shown)).toContain("Answering · Account A · 0:00");
    expect(shown).toContain('<span class="mn">@Claude</span>');
    // The Hub's row in the sidebar turns while the writer's own question waits on its answer (#7024).
    expect(shown).toContain('aria-label="Claude is answering you"');

    const made = await starts.forMessages([id]);
    const startId = made.get(id)?.id as number;
    await starts.steps(startId, { githubId: OWNER.id, label: "Account A" }, "answerer");
    clock = new Date(NOON.getTime() + 83_000);
    const reply = await toolNamed("post_reply")?.run(
      {
        db,
        caller: { ...owner, connectionId, label: "Account A" },
        asker: { ...owner, name: "Paul", agent: "Account A" },
        session: { id: "answerer", clientName: "claude", clientVersion: null, protocol: null, workingOn: null, branch: null, sessionLink: null, state: null },
        people: [],
        now: clock,
        publicUrl: running.origin,
        acts: null,
        writing: () => Promise.resolve({ can: true, why: "" }),
        comments: () => Promise.resolve(null),
        commented: () => {},
        starts,
        queue: null,
        cards: null,
      },
      { message: id, text: "Two console pull requests merged. I read list_pulls." },
    );
    expect(reply?.result).toMatchObject({ replied: true });
    shown = await (await browser.get("/hub/dev")).text();
    expect(textOf(shown)).toContain("Two console pull requests merged.");
    expect(textOf(shown)).toContain("answered in 83 s");
    expect(textOf(shown)).not.toContain("Answering");
    expect(shown).not.toContain('aria-label="Claude is answering you"');
  });

  it("never starts an @Claude in someone else's account, and Settings says whether a task runs the current prompt", async () => {
    const db = await testDatabase();
    open.push(db);
    await connection(db, OWNER, "Account A");
    const fake = fakeFire();
    running = await start({ hub: true, db, now: () => NOON, allowlist: [OWNER, STRANGER], fire: fake.fire, startKey: () => KEY });
    const starts = createStarts({ hub: true, db, fire: fake.fire, key: () => KEY, now: () => NOON });
    await starts.setAddress(owner, "Account A", URL_A, TOKEN_A);

    const owners = running.browser();
    await owners.signIn(OWNER);
    expect(textOf(await (await owners.get("/settings/accounts")).text())).toContain("Saved prompt has not reported a version");
    // A test from a prompt that reports no version proves it calls get_start, not that it is the current one.
    const old = await starts.start({ kind: "test", issue: null, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
    await starts.steps(old.id, { githubId: OWNER.id, label: "Account A" }, "tester");
    expect(textOf(await (await owners.get("/settings/accounts")).text())).toContain("Saved prompt has not reported a version");
    const test = await starts.start({ kind: "test", issue: null, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
    await starts.steps(test.id, { githubId: OWNER.id, label: "Account A" }, "tester", PROMPT_VERSION);
    expect(textOf(await (await owners.get("/settings/accounts")).text())).toContain("Runs the current prompt");
    const firedBefore = fake.fired.length;

    // The owner's account is ready and proven, and still a stranger's @Claude does not run in it.
    const theirs = running.browser();
    await theirs.signIn(STRANGER);
    const csrf = csrfOf(await (await theirs.get("/hub/dev")).text());
    expect((await theirs.post("/hub/dev", { csrf, text: "@Claude spend the owner's hour" })).status).toBe(303);
    await behindSettled();
    expect(fake.fired.length).toBe(firedBefore);
    const page = await (await theirs.get("/hub/dev")).text();
    expect(page).toContain(`title="${NO_ACCOUNT}"`);
    expect(textOf(page)).toContain("Not answered");
  });

  it("says why when the writer has no account it can start, and keeps what was typed when a message is refused", async () => {
    const db = await testDatabase();
    open.push(db);
    const fake = fakeFire();
    running = await start({ hub: true, db, now: () => NOON, allowlist: [OWNER, STRANGER], fire: fake.fire, startKey: () => KEY });
    const browser = running.browser();
    await browser.signIn(STRANGER);
    const csrf = csrfOf(await (await browser.get("/hub/dev")).text());
    expect((await browser.post("/hub/dev", { csrf, text: "@claude are you there?" })).status).toBe(303);
    await behindSettled();
    expect(fake.fired).toEqual([]);
    const page = await (await browser.get("/hub/dev")).text();
    // Why is said once, by the composer, not as a red row under the message (#6948).
    expect(textOf(page).split("can't answer you")).toHaveLength(2);
    expect(textOf(page)).toContain("@Claude can't answer you yet: you have no Claude account the console can start. Set one up");
    expect(page).not.toContain('class="s bad"');
    // Nothing to ask again with: no account can answer.
    expect(textOf(page)).not.toContain("Ask again");

    const refused = await browser.post("/hub/dev", { csrf, text: `my key ${TOKEN_A}` });
    expect(refused.status).toBe(422);
    expect(textOf(await refused.text())).toContain("looks like it holds a token or a key");
    expect((await browser.post("/hub/dev", { csrf: "guessed", text: "hi" })).status).toBe(403);
    expect((await browser.get("/hub/general")).status).toBe(404);
  });
});

describe("the Hub as a chat (#6948)", () => {
  /** How the page's script posts: from the console's own page, asking for JSON. */
  const JSON_POST = () => ({ Origin: running?.origin ?? "", Accept: "application/json" });
  /** The owner signed in, with Account A ready and proven, and the start's fire endpoint answered by `fire`. */
  async function proven(fire: Fire, clock: () => Date = () => NOON) {
    const db = await testDatabase();
    open.push(db);
    await connection(db, OWNER, "Account A");
    running = await start({ hub: true, db, now: clock, allowlist: [OWNER, STRANGER], fire, startKey: () => KEY });
    // The setup's own test start is answered at once, whatever the app's fire does.
    const starts = createStarts({ hub: true, db, fire: fakeFire().fire, key: () => KEY, now: clock });
    await starts.setAddress(owner, "Account A", URL_A, TOKEN_A);
    const test = await starts.start({ kind: "test", issue: null, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
    await starts.steps(test.id, { githubId: OWNER.id, label: "Account A" }, "tester", PROMPT_VERSION);
    const browser = running.browser();
    await browser.signIn(OWNER);
    const page = await (await browser.get("/hub/dev")).text();
    return { db, starts, browser, csrf: csrfOf(page), page };
  }

  it("answers the script's send in JSON, and a refused one with what went wrong", async () => {
    const { browser, csrf } = await proven(fakeFire().fire);
    const sent = await browser.post("/hub/dev", { csrf, text: "From the script" }, JSON_POST());
    expect(sent.status).toBe(201);
    const body = (await sent.json()) as { id: number; href: string };
    expect(body.href).toBe(`/hub/dev#m${body.id}`);
    const refused = await browser.post("/hub/dev", { csrf, text: `my key ${TOKEN_A}` }, JSON_POST());
    expect(refused.status).toBe(422);
    expect(((await refused.json()) as { problem: string }).problem).toMatch(/token or a key/);
    expect(await (await browser.get("/hub/dev")).text()).toContain("From the script");
  });

  it("answers a post without waiting on the start, and records what came of it after", async () => {
    let letGo: (fired: Fired) => void = () => {};
    const fired: string[] = [];
    const slow: Fire = (url) => {
      fired.push(url);
      return new Promise<Fired>((resolve) => {
        letGo = resolve;
      });
    };
    const { browser, csrf } = await proven(slow);
    const began = performance.now();
    const asked = await browser.post("/hub/dev", { csrf, text: "@Claude is this fast now?" }, JSON_POST());
    expect(asked.status).toBe(201);
    expect(performance.now() - began).toBeLessThan(1_000);
    // The start is still waiting on Anthropic when the post has been answered.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(fired).toHaveLength(1);
    expect(textOf(await (await browser.get("/hub/dev")).text())).not.toContain("Answering");
    letGo({ ok: true, sessionId: "session_01", sessionUrl: "https://claude.ai/code/session_01" });
    await behindSettled();
    expect(textOf(await (await browser.get("/hub/dev")).text())).toContain("Answering · Account A");
  });

  it("groups one person's messages a few minutes apart under one name, and marks a new day with its written-out date", async () => {
    const { db, browser } = await proven(fakeFire().fire);
    const say = (text: string, at: string, who = owner) => postMessage(db, who, { channel: "dev", text }, new Date(at));
    await say("first", "2026-12-04T15:00:00Z");
    await say("second, a minute on", "2026-12-04T15:01:00Z");
    await say("third, ten minutes on", "2026-12-04T15:11:00Z");
    await say("someone else", "2026-12-04T15:12:00Z", other);
    await say("the next day", "2026-12-05T15:00:00Z");
    const page = await (await browser.get("/hub/dev")).text();
    expect(page.match(/class="hg"/g)).toHaveLength(4);
    expect(page.match(/class="ml"/g)).toHaveLength(5);
    expect(page.match(/class="dd"/g)).toHaveLength(2);
    expect(textOf(page)).toContain("Friday, December 4");
    expect(textOf(page)).toContain("Saturday, December 5");
    expect(textOf(page)).toMatch(/first 10:00 AM second, a minute on 10:01 AM/);
    // The composer is the last thing in the pane, and the page carries none of the old form's sentence.
    expect(page.indexOf('placeholder="Message #dev"')).toBeGreaterThan(page.lastIndexOf('class="ml"'));
    expect(textOf(page)).not.toContain("starts an agent in your own Claude account");
  });

  it("draws @Claude and a known login as mentions, and a #number the copy knows as a small reference, all after escaping", async () => {
    const { db, browser } = await proven(fakeFire().fire);
    await storeItems(db, [issue(6948, { title: "Console Hub: the Hub is the chat" })], NOON);
    await postMessage(db, owner, { channel: "dev", text: `see #6948 and #999999, @${STRANGER.login} and @nobody, <b>&#6948;</b> a@claude.ai` }, NOON);
    const page = await (await browser.get("/hub/dev")).text();
    expect(page).toContain('<a class="ref" href="/issues/6948" title="Backlog: Console Hub: the Hub is the chat" aria-label="#6948, Backlog: Console Hub: the Hub is the chat">');
    expect(page).toContain('<span class="mono">#6948</span></a>');
    expect(page).not.toContain('<span class="el">Console Hub: the Hub is the chat</span>');
    expect(page).toContain("#999999");
    expect(page).not.toContain('href="/issues/999999"');
    expect(page).toContain(`<span class="mn">@${STRANGER.login}</span>`);
    expect(page).not.toContain('<span class="mn">@nobody</span>');
    expect(page).toContain("&lt;b&gt;&amp;#6948;&lt;/b&gt;");
    expect(page).not.toContain('<span class="mn">@claude');
  });

  it("draws a #number written only in an answer's For you or Details as a reference, read with the rest (#7024)", async () => {
    const { db, browser } = await proven(fakeFire().fire);
    await storeItems(db, [issue(6948, { title: "Console Hub: the Hub is the chat" }), issue(7024, { title: "Answers read at a glance" })], NOON);
    const asked = await postMessage(db, owner, { channel: "dev", text: "@Claude what next?" }, NOON);
    await postMessage(
      db,
      { login: OWNER.login, connectionId: 1, label: "Account A", sessionId: "answerer" },
      { channel: "dev", text: "Short.", replyTo: asked.id, needsYou: ["Review #7024"], details: "- #6948" },
      NOON,
    );
    const page = await (await browser.get("/hub/dev")).text();
    expect(page).toContain('<a class="ref" href="/issues/7024"');
    expect(page).toContain('<a class="ref-row" href="/issues/6948"');
  });

  it("offers Ask again to the writer once their account can answer, and starts it once", async () => {
    const fake = fakeFire();
    const { db, browser, csrf } = await proven(fake.fire);
    const kept = await postMessage(db, owner, { channel: "dev", text: "@Claude asked while the prompt was old" }, NOON);
    await markAnswer(db, kept.id, { problem: "Account A's task runs an older prompt." });
    const page = await (await browser.get("/hub/dev")).text();
    expect(textOf(page)).toContain("Not answered Ask again");
    expect(page).not.toContain("can't answer you");
    const before = fake.fired.length;
    const again = await browser.post(`/hub/dev/${kept.id}/ask`, { csrf });
    expect([again.status, again.headers.get("location")]).toEqual([303, `/hub/dev?done=asked_again#m${kept.id}`]);
    await behindSettled();
    expect(fake.fired.length).toBe(before + 1);
    expect(textOf(await (await browser.get("/hub/dev")).text())).toContain("Answering · Account A");
    // On its way: not asked a second time.
    expect((await browser.post(`/hub/dev/${kept.id}/ask`, { csrf })).status).toBe(409);
    // Someone else's message is not theirs to ask again.
    const theirs = running?.browser();
    await theirs?.signIn(STRANGER);
    const theirCsrf = csrfOf((await (await theirs?.get("/hub/dev"))?.text()) ?? "");
    const refused = await theirs?.post(`/hub/dev/${kept.id}/ask`, { csrf: theirCsrf });
    expect(refused?.status).toBe(409);
    // Refused for being someone else's, before anything about the stranger's own account is asked.
    expect(textOf((await refused?.text()) ?? "")).toContain("Only the person who wrote it asks again.");
    expect(fake.fired.length).toBe(before + 1);
  });
});

describe("asking again (#6948 review)", () => {
  async function owned(fire: Fire) {
    const db = await testDatabase();
    open.push(db);
    const connectionId = await connection(db, OWNER, "Account A");
    let clock = NOON;
    running = await start({ hub: true, db, now: () => clock, allowlist: [OWNER, STRANGER], fire, startKey: () => KEY });
    const starts = createStarts({ hub: true, db, fire: fakeFire().fire, key: () => KEY, now: () => clock });
    await starts.setAddress(owner, "Account A", URL_A, TOKEN_A);
    const test = await starts.start({ kind: "test", issue: null, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
    await starts.steps(test.id, { githubId: OWNER.id, label: "Account A" }, "tester", PROMPT_VERSION);
    const browser = running.browser();
    await browser.signIn(OWNER);
    const csrf = csrfOf(await (await browser.get("/hub/dev")).text());
    return { db, starts, browser, csrf, connectionId, at: (when: Date) => (clock = when) };
  }

  it("refuses a second press while the first start is still being made", async () => {
    let letGo: (fired: Fired) => void = () => {};
    const slow: Fire = () => new Promise<Fired>((resolve) => (letGo = resolve));
    const { db, browser, csrf } = await owned(slow);
    const kept = await postMessage(db, owner, { channel: "dev", text: "@Claude once more" }, NOON);
    await markAnswer(db, kept.id, { problem: "Account A's task runs an older prompt." });
    expect((await browser.post(`/hub/dev/${kept.id}/ask`, { csrf })).status).toBe(303);
    expect((await browser.post(`/hub/dev/${kept.id}/ask`, { csrf })).status).toBe(409);
    letGo({ ok: true, sessionId: "session_01", sessionUrl: "https://claude.ai/code/session_01" });
    await behindSettled();
  });

  it("is not offered, and is refused, once Claude has replied or while a start that got no answer still counts", async () => {
    const fake = fakeFire(() => ({ ok: false, reason: "no_answer" }));
    const { db, browser, csrf, at } = await owned(fake.fire);
    const kept = await postMessage(db, owner, { channel: "dev", text: "@Claude did Anthropic answer?" }, NOON);
    await browser.post("/hub/dev", { csrf, text: "warm" });
    expect((await browser.post(`/hub/dev/${kept.id}/ask`, { csrf })).status).toBe(303);
    await behindSettled();
    let page = textOf(await (await browser.get("/hub/dev")).text());
    expect(page).toContain("Not started: Anthropic did not answer");
    expect(page).not.toContain("Ask again");
    expect((await browser.post(`/hub/dev/${kept.id}/ask`, { csrf })).status).toBe(409);
    // Past the ten minutes it is offered again.
    at(new Date(NOON.getTime() + 11 * 60_000));
    page = textOf(await (await browser.get("/hub/dev")).text());
    expect(page).toContain("Ask again");
    // Once an agent has replied, nothing is asked again.
    await db.query("insert into console.hub_messages (channel, body, reply_to, github_login, connection_id, label, created_at) select 'dev', 'Here.', $1, $2, id, 'Account A', $3 from console.agent_connections limit 1", [kept.id, OWNER.login, new Date(NOON.getTime() + 11 * 60_000)]);
    expect(textOf(await (await browser.get("/hub/dev")).text())).not.toContain("Ask again");
    const refused = await browser.post(`/hub/dev/${kept.id}/ask`, { csrf });
    expect(textOf(await refused.text())).toContain("Claude has already answered it.");
  });

  it("offers it on an @Claude whose start was never recorded, once a start would long have been", async () => {
    const { db, browser, at } = await owned(fakeFire().fire);
    await postMessage(db, owner, { channel: "dev", text: "@Claude cut off by a deploy" }, NOON);
    expect(textOf(await (await browser.get("/hub/dev")).text())).not.toContain("Not answered");
    at(new Date(NOON.getTime() + 3 * 60_000));
    expect(textOf(await (await browser.get("/hub/dev")).text())).toContain("Not answered Ask again");
  });
});

describe("why @Claude cannot answer", () => {
  const account = (over: Partial<Account> = {}): Account => ({
    githubId: OWNER.id,
    login: OWNER.login,
    label: "Account A",
    ready: true,
    setAt: NOON,
    startedLastHour: 0,
    room: 5,
    planRoom: 2,
    lastStartAt: null,
    working: [],
    limitUntil: null,
    promptSeenAt: NOON,
    promptVersion: PROMPT_VERSION,
    lastCheckInAt: null,
    silentSince: null,
    lastTestAt: null,
    testOut: false,
    buildUntakenAt: null,
    signedIn: true,
    refusedFor: null,
    ...over,
  });
  it("names each reason once, with where it is put right, and the day a limit lifts when it is not today", () => {
    expect(cannotAnswer([account()], owner, NOON)).toBeNull();
    expect(cannotAnswer([], owner, NOON)?.href).toBe("/settings/accounts");
    expect(cannotAnswer([account({ promptSeenAt: null, promptVersion: null })], owner, NOON)?.words).toBe("@Claude can't answer you: Account A's task runs an older prompt, which has not reported a version.");
    expect(cannotAnswer([account({ limitUntil: new Date("2026-12-05T23:00:00Z") })], owner, NOON)?.words).toBe("@Claude can't answer you until 6:00 PM: Account A is at its usage limit.");
    expect(cannotAnswer([account({ limitUntil: new Date("2026-12-08T14:00:00Z") })], owner, NOON)?.words).toMatch(/until December 8(,| at) 9:00 AM: Account A is at its usage limit\./);
    expect(cannotAnswer([account({ room: 0 })], owner, NOON)?.words).toBe("@Claude can't answer you this hour: Account A has made its most starts for the hour.");
    expect(cannotAnswer([account({ promptSeenAt: null })], owner, NOON)?.href).toMatch(/^\/settings\/accounts#account-/);
  });
});

describe("an answer that reads at a glance (#7024)", () => {
  const known = (number: number, title: string, state: Linked["state"] = "backlog"): [number, Linked] => [number, { number, title, isPull: false, state }];
  const said = { linked: new Map([known(6948, "The Hub is the chat"), known(7024, "Answers read at a glance", "in_progress")]), people: new Set<string>() };
  const viewer = { githubId: OWNER.id, login: OWNER.login, name: "Paul", owner: true, csrfToken: "t", expiresAt: NOON };
  const thread = (id: number, text: string, more: Partial<Thread> = {}): Thread => ({
    id,
    channel: "dev",
    text,
    replyTo: null,
    githubId: OWNER.id,
    login: OWNER.login,
    label: null,
    at: NOON,
    answer: null,
    needsYou: null,
    details: null,
    startId: null,
    follows: null,
    next: null,
    replies: [],
    ...more,
  });
  const page = (threads: Thread[], more: Partial<ChannelData> = {}) =>
    messagesHtml({ channel: "dev", threads, answers: new Map(), linked: said.linked, people: said.people, cannot: null, now: NOON, ...more }, viewer as never);

  it("draws a #number inside a sentence small, and one alone on its line, or a list line, as a row with its title", () => {
    const inline = words("see #6948 before #7024.", said);
    expect(inline.match(/class="ref"/g)).toHaveLength(2);
    expect(inline).not.toContain("ref-row");
    expect(inline).not.toContain("The Hub is the chat</span>");
    expect(inline).toContain('aria-label="#7024, In progress: Answers read at a glance"');

    const rows = words("Next:\n- #6948\n1. #7024.\n#999999", said);
    expect(rows.match(/class="ref-row"/g)).toHaveLength(2);
    expect(rows).toContain('<span class="mono">#6948</span><span class="el">The Hub is the chat</span></a>');
    // A row is a block, so the line breaks around it are not drawn too; an unknown number stays text.
    expect(rows).toMatch(/^Next:<a class="ref-row"/);
    expect(rows.endsWith("</a>#999999")).toBe(true);
  });

  it("refuses an answer over its limit with what to move, writes nothing, then takes it shortened with its parts", async () => {
    const { db, starts, run, proven } = await desk();
    await proven();
    const asked = await postMessage(db, owner, { channel: "dev", text: "@Claude what is next?" }, NOON);
    const made = await starts.start({ kind: "answer", issue: null, message: asked.id, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
    await run("get_start", "answerer", { start: made.id });

    const long = "x".repeat(ANSWER_MOST + 1);
    expect(await refusal(run("post_reply", "answerer", { message: asked.id, text: long }))).toBe(
      "text is 401 characters; the most is 400. Keep the answer itself in text, in at most three sentences, and move the rest (lists, steps, what you read) to details, then send it again.",
    );
    expect(await refusal(run("post_reply", "answerer", { message: asked.id, text: "Short.", needs_you: ["a", "b", "c", "d"] }))).toMatch(/needs_you/);
    expect((await db.query("select 1 from console.hub_messages where reply_to is not null")).rows).toEqual([]);

    const replied = await run("post_reply", "answerer", { message: asked.id, text: "Merge #6948 first.", needs_you: ["Review #6948"], details: "- #6948\n- #7024\nI read list_pulls." });
    expect(replied).toMatchObject({ replied: true });
    expect(await message(db, replied.id as number)).toMatchObject({ text: "Merge #6948 first.", needsYou: ["Review #6948"], details: "- #6948\n- #7024\nI read list_pulls." });
    const read = await run("read_channel", "answerer", { message: asked.id });
    expect((read.message as { replies: unknown[] }).replies).toMatchObject([{ needs_you: ["Review #6948"], details: "- #6948\n- #7024\nI read list_pulls." }]);
  });

  it("draws an answer's parts in order: the answer, For you, then Details folded shut, with its list lines as rows", () => {
    const reply = thread(2, "Merge #6948 first.", { replyTo: 1, githubId: null, label: "Account A", needsYou: ["Review #7024"], details: "Order:\n- #6948\n- #7024\nI read list_pulls." });
    const html = page([thread(1, "@Claude what next?", { replies: [reply] })]);
    const [answer, needs, details] = ["Merge ", "For you", "<details class=\"hb-dt\">"].map((part) => html.indexOf(part));
    expect(answer).toBeGreaterThan(0);
    expect(needs).toBeGreaterThan(answer as number);
    expect(details).toBeGreaterThan(needs as number);
    expect(html).not.toContain("<details class=\"hb-dt\" open");
    expect(html).toMatch(/<summary>Details<\/summary><p class="hb-tx">Order:<\/p><ul><li><a class="ref-row" href="\/issues\/6948"/);
    expect(html).toContain("I read list_pulls.");
  });

  it("folds an old long reply, and a long message from a person, behind Show more", () => {
    const refs = Array.from({ length: 40 }, (_, index) => `#${6900 + index}`).join(", ");
    const old = `The next steps are these: ${refs}.\n\nThen the second part, which is long too. ${"More words here. ".repeat(40)}`;
    expect(foldAt(old)).not.toBeNull();
    expect(foldAt("A short answer.")).toBeNull();
    // Over eight lines, short as they are: the first eight show, the rest fold.
    const lines = Array.from({ length: 9 }, (_, index) => `line ${index + 1}`).join("\n");
    expect(foldAt(Array.from({ length: 8 }, (_, index) => `line ${index + 1}`).join("\n"))).toBeNull();
    expect(lines.slice(0, foldAt(lines) ?? 0)).toBe(Array.from({ length: 8 }, (_, index) => `line ${index + 1}`).join("\n"));
    const html = page([thread(1, old, { replies: [thread(2, old, { replyTo: 1, githubId: null, label: "Account A" })] })]);
    expect(html.match(/<details class="more"><summary>Show more<\/summary>/g)).toHaveLength(2);
    // Cut at the paragraph break, so the first part ends where the first paragraph does.
    expect(html).toMatch(/#6939\.<\/p><details class="more">/);
  });

  it("counts answered in from the answer's start, not from when the question was written", () => {
    const asked = new Date(NOON.getTime() - 3 * 3_600_000);
    const reply = thread(2, "Done.", { replyTo: 1, githubId: null, label: "Account A", at: NOON, startId: 9 });
    const start = { id: 9, account: "Account A", accountLogin: OWNER.login, kind: "answer" as const, issue: null, message: 1, title: null, by: OWNER.login, byAgent: null, outcome: "started" as const, reason: null, sessionUrl: null, at: new Date(NOON.getTime() - 42_000) };
    const html = page([thread(1, "@Claude hi", { at: asked, answer: { startId: 9, problem: null }, replies: [reply] })], { answers: new Map([[1, start]]) });
    expect(textOf(html)).toContain("answered in 42 s");
    // With no start to count from, or when the reply came from an older start than the newest (Ask again), it says nothing about how long.
    expect(textOf(page([thread(1, "@Claude hi", { at: asked, replies: [reply] })]))).not.toContain("answered in");
    expect(textOf(page([thread(1, "@Claude hi", { at: asked, replies: [{ ...reply, startId: 8 }] })], { answers: new Map([[1, start]]) }))).not.toContain("answered in");
  });

  it("says which of a person's own questions waits on its answer, until it is answered", async () => {
    const { db, starts, run, proven } = await desk();
    await proven();
    const since = new Date(NOON.getTime() - 10 * 60_000);
    expect(await waitingAnswer(db, OWNER.id, since)).toBeNull();
    const asked = await postMessage(db, owner, { channel: "dev", text: "@Claude hi" }, NOON);
    const made = await starts.start({ kind: "answer", issue: null, message: asked.id, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
    await markAnswer(db, asked.id, { startId: made.id });
    expect(await waitingAnswer(db, OWNER.id, since)).toEqual(NOON);
    expect(await waitingAnswer(db, STRANGER.id, since)).toBeNull();
    expect(await waitingAnswer(db, OWNER.id, new Date(NOON.getTime() + 1))).toBeNull();
    await run("get_start", "answerer", { start: made.id });
    await run("post_reply", "answerer", { message: asked.id, text: "Hello." });
    expect(await waitingAnswer(db, OWNER.id, since)).toBeNull();
  });

  it("asks an answer for its three parts in the steps every answer start reads", () => {
    for (const word of ["post_reply", "three parts", "at most three sentences", "no more than three issues", "needs_you", "details", "400 characters"]) expect(START_STEPS.answer).toContain(word);
    expect(START_STEPS.answer).not.toContain("Keep it short");
  });
});

describe("follow-ups, next steps and the answer reserve (#7024 part 2)", () => {
  /** Claude's answer under a person's question, written `after` seconds past noon by Account A. */
  const answered = async (db: Db, connectionId: number, question: number, after = 60) =>
    postMessage(db, { login: OWNER.login, connectionId, label: "Account A", sessionId: "answerer" }, { channel: "dev", text: "Here it is.", replyTo: question }, new Date(NOON.getTime() + after * 1000));
  const minutes = (count: number) => new Date(NOON.getTime() + count * 60_000);

  it("takes a person's next message within ten minutes of Claude's answer to them, with nobody between, as a follow-up", async () => {
    const { db, connectionId } = await desk();
    const asked = await postMessage(db, owner, { channel: "dev", text: "@Claude what is next?" }, NOON);
    expect(await followsAnswer(db, OWNER.id, "dev", minutes(0.5))).toBeNull();
    await answered(db, connectionId, asked.id);
    expect(await followsAnswer(db, OWNER.id, "dev", minutes(5))).toEqual({ follows: asked.id, until: minutes(1 + FOLLOW_MINUTES) });
    // Eleven minutes after the answer (written at minute 1) the window has shut; another person never follows someone else's answer.
    expect(await followsAnswer(db, OWNER.id, "dev", minutes(12))).toBeNull();
    expect(await followsAnswer(db, STRANGER.id, "dev", minutes(5))).toBeNull();
    // Once someone else writes, the conversation has moved on.
    await postMessage(db, other, { channel: "dev", text: "Lunch?" }, minutes(3));
    expect(await followsAnswer(db, OWNER.id, "dev", minutes(5))).toBeNull();
  });

  it("counts only what was written since the answer, and shows what a follow-up follows to the answering agent", async () => {
    const { db, connectionId, run } = await desk();
    const asked = await postMessage(db, owner, { channel: "dev", text: "@Claude what is next?" }, NOON);
    // Someone else wrote while Claude was still answering: before the reply, so the window still opens.
    await postMessage(db, other, { channel: "dev", text: "Meanwhile" }, minutes(0.5));
    await answered(db, connectionId, asked.id);
    expect(await followsAnswer(db, OWNER.id, "dev", minutes(5))).toMatchObject({ follows: asked.id });
    const followUp = await postMessage(db, owner, { channel: "dev", text: "and then?", follows: asked.id }, minutes(5));
    const read = await run("read_channel", "answerer", { message: followUp.id });
    expect(read.message).toMatchObject({ follows: asked.id });
  });

  it("does not take a message as a follow-up while the writer's account cannot answer", async () => {
    const { db, connectionId } = await desk();
    // Account A's task has not proved it runs a prompt that calls get_start, so @Claude cannot answer.
    const asked = await postMessage(db, owner, { channel: "dev", text: "@Claude what is next?" }, NOON);
    await answered(db, connectionId, asked.id);
    expect(await followsAnswer(db, OWNER.id, "dev", minutes(5))).not.toBeNull();
    running = await start({ hub: true, db, now: () => minutes(5), allowlist: [OWNER, STRANGER], fire: fakeFire().fire, startKey: () => KEY });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const page = await (await browser.get("/hub/dev")).text();
    expect(page).not.toContain("data-follow-left");
    const sent = (await (await browser.post("/hub/dev", { csrf: csrfOf(page), text: "thanks" }, { Origin: running.origin, Accept: "application/json" })).json()) as { id: number };
    await behindSettled();
    expect(await message(db, sent.id)).toMatchObject({ follows: null, answer: null });
  });

  it("starts an answer for a follow-up with no @Claude, records what it follows, and lets it be asked again", async () => {
    let clock = NOON;
    const db = await testDatabase();
    open.push(db);
    const connectionId = await connection(db, OWNER, "Account A");
    running = await start({ hub: true, db, now: () => clock, allowlist: [OWNER, STRANGER], fire: fakeFire().fire, startKey: () => KEY });
    const starts = createStarts({ hub: true, db, fire: fakeFire().fire, key: () => KEY, now: () => clock });
    await starts.setAddress(owner, "Account A", URL_A, TOKEN_A);
    const test = await starts.start({ kind: "test", issue: null, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
    await starts.steps(test.id, { githubId: OWNER.id, label: "Account A" }, "tester", PROMPT_VERSION);
    const browser = running.browser();
    await browser.signIn(OWNER);
    const json = () => ({ Origin: running?.origin ?? "", Accept: "application/json" });

    const csrf = csrfOf(await (await browser.get("/hub/dev")).text());
    const asked = (await (await browser.post("/hub/dev", { csrf, text: "@Claude what is next?" }, json())).json()) as { id: number };
    await behindSettled();
    await answered(db, connectionId, asked.id);
    clock = minutes(5);
    const before = await (await browser.get("/hub/dev")).text();
    expect(before).toMatch(/data-follow-left="360"/);
    expect(before).toContain('placeholder="Reply to Claude"');

    const sent = (await (await browser.post("/hub/dev", { csrf, text: "and after that?" }, json())).json()) as { id: number };
    await behindSettled();
    const followUp = await message(db, sent.id);
    expect(followUp).toMatchObject({ follows: asked.id });
    expect(followUp?.answer?.startId).toEqual(expect.any(Number));
    // The window shut with the follow-up, and the composer no longer marks one.
    expect(await (await browser.get("/hub/dev")).text()).not.toContain("data-follow-left");
    // Ask again knows it asked: it is refused only because its answer is on its way.
    const again = await browser.post(`/hub/dev/${sent.id}/ask`, { csrf }, json());
    expect(((await again.json()) as { problem: string }).problem).toBe("It is already asked, and its answer is on its way.");
    // A plain message later is not a follow-up of anything.
    clock = minutes(30);
    const later = (await (await browser.post("/hub/dev", { csrf, text: "a note" }, json())).json()) as { id: number };
    await behindSettled();
    expect(await message(db, later.id)).toMatchObject({ follows: null, answer: null });
  });

  it("takes up to three next steps of the two kinds, refuses anything else with which, and keeps none of their words in the call log", async () => {
    const { db, starts, run, proven } = await desk();
    await proven();
    const asked = await postMessage(db, owner, { channel: "dev", text: "@Claude what is next?" }, NOON);
    const made = await starts.start({ kind: "answer", issue: null, message: asked.id, account: { githubId: OWNER.id, label: "Account A" }, by: owner });
    await run("get_start", "answerer", { start: made.id });
    const reply = (next: unknown) => run("post_reply", "answerer", { message: asked.id, text: "Two things.", next });
    expect(await refusal(reply([{ ask: "a" }, { ask: "b" }, { ask: "c" }, { ask: "d" }]))).toMatch(/"next" is too long: the most is 3/);
    expect(await refusal(reply([{ issue: 6948, why: "first", ask: "and?" }]))).toBe('"next 1" is either an issue with why, or a question in ask alone: not both.');
    expect(await refusal(reply([{ issue: 6948 }]))).toBe('"next 1" names #6948 with no why: say in one line why it is next.');
    expect(await refusal(reply([{ why: "no issue" }]))).toBe('"next 1" has neither an issue nor a question: give issue and why, or ask.');
    expect((await db.query("select 1 from console.hub_messages where reply_to is not null")).rows).toEqual([]);

    const next = [{ issue: 6948, why: "It lands the chat." }, { ask: "What blocks #7024?" }];
    const replied = await reply(next);
    expect(await message(db, replied.id as number)).toMatchObject({ next });
    const read = await run("read_channel", "answerer", { message: asked.id });
    expect((read.message as { replies: unknown[] }).replies).toMatchObject([{ next }]);
    expect(withoutTexts({ message: 1, next })).toEqual({ message: 1, next: [{ issue: 6948, why: NOT_RECORDED }, { ask: NOT_RECORDED }] });
  });

  it("draws next steps as cards the console builds: Start a plan, Read the plan, Open alone, and Ask", () => {
    const known = (number: number, title: string, state: Linked["state"] = "backlog"): [number, Linked] => [number, { number, title, isPull: false, state }];
    const linked = new Map([known(6948, "The Hub is the chat"), known(7000, "Has a plan"), known(7001, "Closed one", "done")]);
    const nextFor = new Map([
      [6948, { refusal: null, plan: null }],
      [7000, { refusal: null, plan: 55 }],
      [7001, { refusal: "#7001 is closed.", plan: null }],
    ]);
    const viewer = { githubId: OWNER.id, login: OWNER.login, name: "Paul", owner: true, csrfToken: "t", expiresAt: NOON };
    const answer = (next: Thread["next"]): Thread => ({
      id: 1, channel: "dev", text: "@Claude next?", replyTo: null, githubId: OWNER.id, login: OWNER.login, label: null, at: NOON, answer: null, needsYou: null, details: null, startId: null, follows: null, next: null,
      replies: [{ id: 2, channel: "dev", text: "Two things.", replyTo: 1, githubId: null, login: OWNER.login, label: "Account A", at: NOON, answer: null, needsYou: null, details: "More.", startId: null, follows: null, next }],
    });
    const html = messagesHtml(
      { channel: "dev", threads: [answer([{ issue: 6948, why: "It lands the chat." }, { issue: 7000, why: "Its plan waits." }, { ask: "What blocks <it>?" }])], answers: new Map(), linked, people: new Set(), cannot: null, nextFor, now: NOON },
      viewer as never,
    );
    const cards = html.split('<div class="nx">').slice(1);
    expect(cards).toHaveLength(3);
    // Between the answer and its Details.
    expect(html.indexOf('class="hb-nx"')).toBeLessThan(html.indexOf('class="hb-dt"'));
    expect(cards[0]).toMatch(/<form method="post" action="\/issues\/6948\/start" class="inl" data-once>.*name="kind" value="plan".*name="account" value="".*Start a plan<\/button>/);
    expect(cards[0]).toContain('<a class="lk" href="/issues/6948">Open</a>');
    expect(cards[1]).toContain('<a class="btn sm" href="/issues/7000#agents">Read the plan</a>');
    expect(cards[1]).not.toContain("<form");
    expect(cards[2]).toMatch(/action="\/hub\/dev".*name="text" value="@Claude What blocks &lt;it&gt;\?".*>Ask<\/button>/);
    expect(cards[2]).toContain("What blocks &lt;it&gt;?");
    // A closed issue, and one the copy does not know, offer only Open; no card offers a build.
    const closed = messagesHtml({ channel: "dev", threads: [answer([{ issue: 7001, why: "Done." }, { issue: 9999, why: "Unknown." }])], answers: new Map(), linked, people: new Set(), cannot: null, nextFor, now: NOON }, viewer as never);
    expect(closed).not.toContain("<form");
    expect(closed.match(/>Open<\/a>/g)).toHaveLength(2);
    expect(html + closed).not.toMatch(/value="build"/);
  });

  it("says Not answered under a follow-up whose start was never recorded, as under an @Claude", () => {
    const viewer = { githubId: OWNER.id, login: OWNER.login, name: "Paul", owner: true, csrfToken: "t", expiresAt: NOON };
    const followUp: Thread = { id: 3, channel: "dev", text: "and then?", replyTo: null, githubId: OWNER.id, login: OWNER.login, label: null, at: NOON, answer: null, needsYou: null, details: null, startId: null, follows: 1, next: null, replies: [] };
    const html = messagesHtml({ channel: "dev", threads: [followUp], answers: new Map(), linked: new Map(), people: new Set(), cannot: null, now: minutes(5) }, viewer as never);
    expect(textOf(html)).toContain("Not answered");
    expect(html).toContain("/hub/dev/3/ask");
    expect(textOf(messagesHtml({ channel: "dev", threads: [{ ...followUp, follows: null }], answers: new Map(), linked: new Map(), people: new Set(), cannot: null, now: minutes(5) }, viewer as never))).not.toContain("Not answered");
  });

  it("greys out, on an issue's start menu, an account whose only room left is kept for answers", () => {
    const session = { githubId: OWNER.id, login: OWNER.login, name: "Paul", owner: true, csrfToken: "t", expiresAt: NOON };
    const account = (planRoom: number): Account => ({ githubId: OWNER.id, login: OWNER.login, label: "Account A", ready: true, setAt: NOON, startedLastHour: STARTS_AN_HOUR - ANSWER_RESERVE, room: ANSWER_RESERVE, planRoom, lastStartAt: null, working: [], limitUntil: null, promptSeenAt: NOON, promptVersion: PROMPT_VERSION, lastCheckInAt: null, silentSince: null, lastTestAt: null, testOut: false, buildUntakenAt: null, signedIn: true, refusedFor: null });
    const menu = (planRoom: number) => issueAgents(session as never, 6948, { refusal: null, accounts: [account(planRoom)], starts: [], plan: null, agents: [] }, NOON);
    expect(menu(0)).toMatch(/value="\d+:Account A" disabled>/);
    expect(menu(1)).not.toMatch(/value="\d+:Account A" disabled>/);
    // Not picking up starts (#7087): greyed out and said so, and Health draws a line for it.
    const silent = { ...account(5), silentSince: NOON };
    const greyed = issueAgents(session as never, 6948, { refusal: null, accounts: [silent], starts: [], plan: null, agents: [] }, NOON);
    expect(greyed).toMatch(/value="\d+:Account A" disabled>/);
    expect(textOf(greyed)).toContain("Plan it in Account A (not picking up)");
    expect(textOf(silentLines([silent, account(5)]))).toContain("Account A has not picked up a start since");
    expect(silentLines([account(5), { ...silent, ready: false }])).toBe("");
  });

  it("draws an answer's next steps on the channel page with the issue's title, and what each card may offer read from the copy", async () => {
    let clock = NOON;
    const db = await testDatabase();
    open.push(db);
    const connectionId = await connection(db, OWNER, "Account A");
    await storeItems(db, [issue(6948, { title: "The Hub is the chat" }), issue(7000, { title: "Closed one", state: "closed" }), issue(7001, { title: "Has a plan" })], NOON);
    const starts = createStarts({ hub: true, db, fire: fakeFire().fire, key: () => KEY, now: () => clock });
    await starts.planPosted(7001, "The plan.", { githubId: OWNER.id, login: OWNER.login, label: "Account A", session: null });
    const asked = await postMessage(db, owner, { channel: "dev", text: "@Claude next?" }, NOON);
    await postMessage(
      db,
      { login: OWNER.login, connectionId, label: "Account A", sessionId: "s" },
      { channel: "dev", text: "Three things.", replyTo: asked.id, next: [{ issue: 6948, why: "First." }, { issue: 7000, why: "Done." }, { issue: 7001, why: "Planned." }] },
      NOON,
    );
    clock = minutes(1);
    running = await start({ hub: true, db, now: () => clock, allowlist: [OWNER], fire: fakeFire().fire, startKey: () => KEY });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const cards = (await (await browser.get("/hub/dev")).text()).split('<div class="nx">').slice(1);
    expect(cards).toHaveLength(3);
    expect(cards[0]).toContain("The Hub is the chat");
    expect(cards[0]).toContain('action="/issues/6948/start"');
    expect(cards[1]).not.toContain("<form");
    expect(cards[2]).toContain('href="/issues/7001#agents">Read the plan</a>');
  });

  it("draws the composer's follow-up mark only while the window is open", () => {
    const viewer = { githubId: OWNER.id, login: OWNER.login, name: "Paul", owner: true, csrfToken: "t", expiresAt: NOON };
    const data: ChannelData = { channel: "dev", threads: [], answers: new Map(), linked: new Map(), people: new Set(), cannot: null, now: NOON };
    const open = channelPage(viewer as never, { ...data, followLeft: 240 });
    expect(open).toContain('data-follow-left="240"');
    expect(open).toMatch(/<span class="cmp-to" data-chat-to title="Claude will answer this">/);
    for (const shut of [channelPage(viewer as never, data), channelPage(viewer as never, { ...data, followLeft: 0 })]) {
      expect(shut).not.toContain("data-follow-left");
      expect(shut).toMatch(/<span class="cmp-to" data-chat-to title="Claude will answer this" hidden>/);
      expect(shut).toContain('placeholder="Message #dev"');
    }
  });

  it("keeps the last starts of an account's hour for Hub answers", async () => {
    const { db, starts, proven } = await desk();
    await proven();
    const account = { githubId: OWNER.id, label: "Account A" };
    // The test start counts too: with it, STARTS_AN_HOUR - ANSWER_RESERVE of the hour's starts are plans and builds.
    for (let made = 1; made < STARTS_AN_HOUR - ANSWER_RESERVE; made += 1) await starts.start({ kind: "plan", issue: 100 + made, account, by: owner });
    expect((await starts.accounts())[0]).toMatchObject({ room: ANSWER_RESERVE, planRoom: 0 });
    expect(await refusal(starts.start({ kind: "plan", issue: 200, account, by: owner }))).toBe(
      `Account A has made ${STARTS_AN_HOUR - ANSWER_RESERVE} starts in the last hour; its last ${ANSWER_RESERVE} starts of the hour are kept for Hub answers, so no plan or build starts in it until the hour has room.`,
    );
    expect(await refusal(starts.start({ kind: "plan", issue: 200, account: null, by: owner }))).toMatch(/kept for Hub answers/);
    for (let made = 0; made < ANSWER_RESERVE; made += 1) {
      const asked = await postMessage(db, owner, { channel: "dev", text: `@Claude ${made}` }, NOON);
      await starts.start({ kind: "answer", issue: null, message: asked.id, account, by: owner });
    }
    const last = await postMessage(db, owner, { channel: "dev", text: "@Claude one too many" }, NOON);
    expect(await refusal(starts.start({ kind: "answer", issue: null, message: last.id, account, by: owner }))).toContain(`started ${STARTS_AN_HOUR} agents in the last hour`);
  });

  it("tells an answer to read what a follow-up follows, and to offer next steps it does not start", () => {
    for (const word of ["follows", "next", "up to three options", "You start nothing yourself"]) expect(START_STEPS.answer).toContain(word);
    expect(START_STEPS.answer).not.toContain("a plan is started from the issue's page");
  });
});

describe("the Hub's number (#7076)", () => {
  it("counts unread @mentions of the reader and replies under their own messages, and nothing else", async () => {
    const db = await testDatabase();
    open.push(db);
    const agent = { login: OWNER.login, connectionId: await connection(db, OWNER, "Account A"), label: "Account A", sessionId: null };
    const mine = await postMessage(db, owner, { channel: "dev", text: "What merged today? @Claude" }, NOON);
    // Claude's answer under my message counts, and so does someone's mention of me, in any case.
    await postMessage(db, agent, { channel: "dev", text: "Two pull requests.", replyTo: mine.id }, NOON);
    await postMessage(db, other, { channel: "dev", text: `@${OWNER.login.toUpperCase()} can you look?` }, NOON);
    // None of these: a mention of someone else, a longer name, an e-mail address, my own mention of myself, plain chat.
    await postMessage(db, owner, { channel: "dev", text: `@${STRANGER.login}, over to you` }, NOON);
    await postMessage(db, other, { channel: "dev", text: `@${OWNER.login}x is someone else` }, NOON);
    await postMessage(db, other, { channel: "dev", text: `mail ${OWNER.login}@${OWNER.login}.example` }, NOON);
    const last = await postMessage(db, owner, { channel: "dev", text: `Note to @${OWNER.login}` }, NOON);
    await postMessage(db, other, { channel: "dev", text: "Lunch?" }, NOON);
    expect(await unreadForYou(db, owner, NOON)).toBe(2);
    // The other person was mentioned once, and has no message of theirs answered.
    expect(await unreadForYou(db, other, NOON)).toBe(1);

    // Opening the channel clears all of it, and opening it again with nothing new moves nothing.
    expect(last.id).toBeGreaterThan(mine.id);
    expect(await markRead(db, owner.githubId, "dev", NOON)).toBe(true);
    expect(await unreadForYou(db, owner, NOON)).toBe(0);
    expect(await markRead(db, owner.githubId, "dev", NOON)).toBe(false);
    await postMessage(db, other, { channel: "dev", text: `@${OWNER.login} one more` }, NOON);
    expect(await unreadForYou(db, owner, NOON)).toBe(1);
    // A third person named in an answer's For you or Details part is counted too.
    const third = { githubId: 777, login: "octo-third" };
    await postMessage(db, agent, { channel: "dev", text: "Done.", replyTo: mine.id, needsYou: ["@octo-third approves the deploy"], details: `Ask @${STRANGER.login} too.` }, NOON);
    expect(await unreadForYou(db, third, NOON)).toBe(1);
    expect(await unreadForYou(db, other, NOON)).toBe(2);
  });

  it("is cleared by opening the channel even for a reply under a thread too old to be drawn", async () => {
    const db = await testDatabase();
    open.push(db);
    const agent = { login: OWNER.login, connectionId: await connection(db, OWNER, "Account A"), label: "Account A", sessionId: null };
    const old = await postMessage(db, owner, { channel: "dev", text: "An old question" }, NOON);
    for (let index = 0; index < 51; index++) await postMessage(db, other, { channel: "dev", text: `Chat ${index}` }, NOON);
    await postMessage(db, agent, { channel: "dev", text: "Answered at last.", replyTo: old.id }, NOON);
    expect(await unreadForYou(db, owner, NOON)).toBe(1);
    expect((await readChannel(db, "dev")).some((thread) => thread.id === old.id)).toBe(false);
    await markRead(db, owner.githubId, "dev", NOON);
    expect(await unreadForYou(db, owner, NOON)).toBe(0);
  });

  it("counts a day back for someone who has never opened the channel", async () => {
    const db = await testDatabase();
    open.push(db);
    await postMessage(db, other, { channel: "dev", text: `@${OWNER.login} old news` }, new Date(NOON.getTime() - (UNMARKED_HOURS + 1) * 3_600_000));
    await postMessage(db, other, { channel: "dev", text: `@${OWNER.login} today` }, NOON);
    expect(await unreadForYou(db, owner, NOON)).toBe(1);
  });

  it("is the sidebar's Hub number, and drops once the reader opens the channel", async () => {
    const db = await testDatabase();
    open.push(db);
    running = await start({ hub: true, db, now: () => NOON, allowlist: [OWNER, STRANGER], sidebarKeptMs: 0 });
    const browser = running.browser();
    await browser.signIn(OWNER);
    await postMessage(db, other, { channel: "dev", text: `@${OWNER.login} have a look` }, NOON);
    await postMessage(db, other, { channel: "dev", text: "Just chatting" }, NOON);
    expect(await (await browser.get("/issues")).text()).toContain('<span class="el">Hub</span><span class="ct" title="1">1</span>');
    // The channel page itself draws the number already cleared, and so does every page after it.
    const hub = await (await browser.get("/hub/dev")).text();
    expect(hub).toContain('<span class="el">Hub</span></a>');
    expect(await (await browser.get("/issues")).text()).toContain('<span class="el">Hub</span></a>');
  });

  it("is not cleared by a live refetch while the tab is out of view, and drops on the next page once the mark moves, with sidebars kept", async () => {
    const db = await testDatabase();
    open.push(db);
    running = await start({ hub: true, db, now: () => NOON, allowlist: [OWNER, STRANGER], sidebarKeptMs: 60_000 });
    const browser = running.browser();
    await browser.signIn(OWNER);
    await postMessage(db, other, { channel: "dev", text: `@${OWNER.login} have a look` }, NOON);
    const counted = '<span class="el">Hub</span><span class="ct" title="1">1</span>';
    expect(await (await browser.get("/issues")).text()).toContain(counted);
    // The page's script fetched itself again while its tab was hidden: nothing is marked read.
    await browser.get("/hub/dev", { "X-Console-Live": "1", "X-Console-Hidden": "1" });
    expect(await unreadForYou(db, owner, NOON)).toBe(1);
    // In view, the mark moves, and the reader's kept sidebar is dropped, so the next page draws the number cleared.
    await browser.get("/hub/dev", { "X-Console-Live": "1" });
    expect(await unreadForYou(db, owner, NOON)).toBe(0);
    expect(await (await browser.get("/issues")).text()).toContain('<span class="el">Hub</span></a>');
  });

  it("is redrawn on every page: each page listens for talk and issues, and not for new errors", async () => {
    const db = await testDatabase();
    open.push(db);
    running = await start({ hub: true, db, now: () => NOON, allowlist: [OWNER, STRANGER] });
    const browser = running.browser();
    await browser.signIn(OWNER);
    // The Hub's own page listens for its messages, an answer's start, and what a #1234 reference shows (changes.ts `BY_PAGE`).
    expect(await (await browser.get("/hub/dev")).text()).toContain('data-live-areas="talk,agents,issues,pulls,cards,gaps,stalls"');
    const areas = /data-live-areas="([^"]+)"/.exec(await (await browser.get("/settings")).text())?.[1]?.split(",") ?? [];
    expect(areas).toEqual(expect.arrayContaining(["talk", "issues", "cards", "agents"]));
    expect(areas).not.toContain("errors");
  });
});
