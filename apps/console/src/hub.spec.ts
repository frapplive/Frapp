import { afterEach, describe, expect, it } from "vitest";
import { MODEL_ASK } from "./tools-hub.js";

import { withoutTexts } from "./agent-mcp.js";
import type { Db } from "./db.js";
import { NOT_RECORDED } from "./secret-shapes.js";
import { message, postMessage, readChannel, readThread } from "./hub.js";
import { agentsSection, type IssueAgents } from "./http/item-data.js";
import { agentsData } from "./health.js";
import { ANSWER_MOST, createStarts, NotStarted, PROMPT_VERSION, reserveWith, sealKey, START_STEPS, startText, TASK_PROMPT, type Account, type Fire, type Fired } from "./starts.js";
import { STARTS_AN_HOUR } from "./settings.js";
import { createQueue } from "./queue.js";
import { OWNER, STRANGER, testDatabase } from "./testing/harness.js";
import type { ToolContext } from "./tool-kit.js";
import { toolNamed } from "./tools.js";

// The Hub is off in the running console (hub-switch.ts `HUB_ENABLED`, #7172) and has no page (#7179). The starts and the queue here run with it on (`hub: true`), so the dark code stays proven.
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
    expect(steps).toEqual({ start: made.id, kind: "answer", steps: START_STEPS.answer, issue: null, channel: "dev", message: asked.id, model: MODEL_ASK });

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

describe("an answer that reads at a glance (#7024)", () => {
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

  it("shows what a follow-up follows to the answering agent", async () => {
    const { db, connectionId, run } = await desk();
    const asked = await postMessage(db, owner, { channel: "dev", text: "@Claude what is next?" }, NOON);
    await answered(db, connectionId, asked.id);
    const followUp = await postMessage(db, owner, { channel: "dev", text: "and then?", follows: asked.id }, minutes(5));
    const read = await run("read_channel", "answerer", { message: followUp.id });
    expect(read.message).toMatchObject({ follows: asked.id });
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

  it("greys out, on an issue's start menu, an account whose only room left is kept for answers", () => {
    const facts = (accounts: Account[]): IssueAgents => ({ reader: { githubId: OWNER.id, login: OWNER.login, owner: true }, refusal: null, blockedBy: [], accounts, starts: [], plan: null, agents: [], warnings: [], live: null, answered: new Map(), queued: [] });
    const account = (planRoom: number): Account => ({ githubId: OWNER.id, login: OWNER.login, label: "Account A", ready: true, setAt: NOON, startedLastHour: STARTS_AN_HOUR - ANSWER_RESERVE, room: ANSWER_RESERVE, planRoom, lastStartAt: null, working: [], limitUntil: null, promptSeenAt: NOON, promptVersion: PROMPT_VERSION, lastCheckInAt: null, silentSince: null, lastTestAt: null, testOut: false, buildUntakenAt: null, signedIn: true, refusedFor: null });
    const choice = (accounts: Account[]) => {
      const control = agentsSection(facts(accounts), NOON)?.control;
      return control?.kind === "menu" ? control.choices.find((one) => one.fields.account === `${OWNER.id}:Account A`) : undefined;
    };
    expect(choice([account(0)])?.disabled).toBe(true);
    expect(choice([account(1)])?.disabled).toBe(false);
    // Not picking up starts (#7087): greyed out and said so, and Health › Agents says it (#7183).
    const silent = { ...account(5), silentSince: NOON };
    expect(choice([silent])).toMatchObject({ disabled: true, label: "Plan it in Account A (not picking up)" });
    const rows = agentsData([silent, account(5)], [], { limits: new Map(), lost: new Map() }, NOON).accounts;
    expect(rows.map((row) => row.state)).toEqual(["not_picking_up", "ready"]);
    expect(rows[0]?.word).toMatch(/no start taken since /);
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
