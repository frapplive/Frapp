import { afterEach, describe, expect, it } from "vitest";

import type { AgentSession, Caller } from "./agent-door.js";
import { exportDatabase, restoreDatabase } from "./backup.js";
import type { Db } from "./db.js";
import { NotAllowed, NotValid } from "./github-act.js";
import { storeItems } from "./github-copy.js";
import { addLesson, findLessons, GRADUATES_AT, graduateLesson, HANDED_MOST, judge, lesson as readLesson, lessonsAtStart, retireLesson, shelves } from "./playbook.js";
import { issue } from "./testing/fake-github.js";
import { newOnce } from "./once.js";
import { OWNER, start, testDatabase, type Running } from "./testing/harness.js";
import type { ToolContext } from "./tool-kit.js";
import { toolNamed } from "./tools.js";
import type { LessonAnswer, LessonData, PlaybookData } from "../web/routes.js";

/**
 * The playbook: an agent leaves a lesson, others say whether it held, an
 * agent that starts is handed the ones that fit, and a person keeps the
 * list honest from its page.
 */

const NOON = new Date("2026-12-04T17:00:00Z");
const later = (minutes: number) => new Date(NOON.getTime() + minutes * 60_000);

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

async function database() {
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, [issue(1, { labelled: ["area:dx"] }), issue(2, { labelled: ["area:chat", "P2"] }), issue(3)], NOON);
  return db;
}

const PERSON = { githubId: OWNER.id, login: OWNER.login };
/** An agent: one session of one connection, which is one connected Claude account. */
const agent = (label: string, connectionId: number, sessionId: string) => ({ ...PERSON, label, connectionId, sessionId });
const A = agent("Account A", 1, "session-a");
const B = agent("Account B", 2, "session-b");
const C = agent("Account C", 3, "session-c");
const D = agent("Account D", 4, "session-d");

const SAID = { whatHappened: "The merge left openapi.json conflicted.", doNext: "Merge main with npm run merge:main, never git merge." };

/** What a tool runs with, for one agent, without the door in front of it. */
function contextFor(db: Db, who: typeof A, workingOn: number | null = null, at = NOON): ToolContext {
  const caller: Caller = { githubId: who.githubId, login: who.login, connectionId: who.connectionId, label: who.label };
  const session: AgentSession = { id: who.sessionId, clientName: "claude-test", clientVersion: null, protocol: null, workingOn, branch: null, sessionLink: null, state: null };
  return {
    db,
    caller,
    asker: { githubId: who.githubId, login: who.login, name: "Owner", agent: who.label },
    session,
    now: at,
    publicUrl: "https://console.test",
    people: [],
    starts: null,
    queue: null,
    cards: null,
    acts: null,
    writing: () => Promise.resolve({ can: false, why: "not connected" }),
    comments: () => Promise.resolve(null),
    commented: () => {},
  };
}

const run = async (context: ToolContext, name: string, args: Record<string, unknown> = {}) => (await toolNamed(name)?.run(context, args))?.result as Record<string, unknown>;

describe("a lesson", () => {
  it("is added once: the same advice a second time is the first lesson again", async () => {
    const db = await database();
    const first = await addLesson(db, A, { ...SAID, area: "area:DX", tool: "  npm run   merge:main ", issue: 1 }, NOON);
    expect(first.already).toBe(false);
    expect(await readLesson(db, first.id)).toMatchObject({ area: "dx", tool: "npm run merge:main", issue: 1, label: "Account A", standing: "new", confirmed: 0, disputed: 0, handed: 0 });
    const again = await addLesson(db, B, { ...SAID, doNext: SAID.doNext.toUpperCase() }, later(1));
    expect(again).toEqual({ id: first.id, already: true });
    const { rows } = await db.query<{ action: string; detail: Record<string, unknown> }>("select action, detail from console.audit_log where action like 'lesson%'");
    // The audit row says which lesson and which agent, never what was written.
    expect(rows).toEqual([{ action: "lesson_added", detail: { lesson: first.id, agent: "Account A" } }]);
  });

  it("is refused when it is empty, too long, about no real area, or looks like it holds a secret", async () => {
    const db = await database();
    await expect(addLesson(db, A, { ...SAID, doNext: "  " })).rejects.toThrow(NotValid);
    await expect(addLesson(db, A, { ...SAID, whatHappened: "x".repeat(601) })).rejects.toThrow(/too long/);
    await expect(addLesson(db, A, { ...SAID, area: "Not An Area" })).rejects.toThrow(/not an area/);
    for (const secret of [
      `ghp_${"a".repeat(36)}`,
      `sk-ant-${"b".repeat(30)}`,
      "-----BEGIN RSA PRIVATE KEY-----",
      `Authorization: Bearer ${"c".repeat(40)}`,
      "postgresql://postgres:hunter2@db.example.com:5432/postgres",
      `eyJ${"d".repeat(20)}.eyJ${"e".repeat(20)}.sig`,
      `sk_test_51${"f".repeat(24)}`,
      `rk_live_51${"g".repeat(24)}`,
      `whsec_${"h".repeat(32)}`,
      `st.1234abcd-12ab-34cd-56ef-1234567890ab.${"0a".repeat(16)}.${"1b".repeat(16)}`,
      `AIzaSy${"i".repeat(33)}`,
      // Put together here so the repository's own secret scan does not take the made-up values for real ones.
      ["STRIPE_SECRET_KEY", `abc123${"j".repeat(12)}`].join("="),
      ["password", `"hunter2${"k".repeat(8)}"`].join(": "),
    ]) {
      await expect(addLesson(db, A, { ...SAID, whatHappened: `It worked with ${secret}` }), secret).rejects.toThrow(/never holds one/);
    }
    await expect(addLesson(db, A, { ...SAID, tool: `curl -H ghp_${"a".repeat(36)}` })).rejects.toThrow(/never holds one/);
    // Naming where a secret is kept is what a lesson should do.
    await expect(addLesson(db, A, { ...SAID, doNext: "Read INFISICAL_SERVICE_TOKEN from the environment; the Bearer header is built for you." })).resolves.toMatchObject({ already: false });
    await expect(addLesson(db, A, { ...SAID, doNext: "Set STRIPE_SECRET_KEY=<the dev value in Infisical> before the run; the token: is read by the API." })).resolves.toMatchObject({ already: false });
    expect((await db.query("select 1 from console.lessons")).rows).toHaveLength(2);
  });

  it("drops control characters a database or a terminal would choke on", async () => {
    const db = await database();
    const { id } = await addLesson(db, A, { whatHappened: "It \u0000failed\u001b[31m twice.\r\nThen it passed.", doNext: "Run it\u0007 again.", tool: "npm\u0000 test" });
    expect(await readLesson(db, id)).toMatchObject({ whatHappened: "It failed[31m twice.\nThen it passed.", doNext: "Run it again.", tool: "npm test" });
    expect(await judge(db, B, id, true, "Held\u0000 here.", null)).toMatchObject({ confirmed: 1 });
  });

  it("earns and loses standing from what other agents say, one say for each connection, and never its author's", async () => {
    const db = await database();
    const { id } = await addLesson(db, A, SAID, NOON);
    await expect(judge(db, A, id, true, "It held for me.", null)).rejects.toThrow(NotAllowed);
    // Connecting again gives the author a new session, and still no say.
    await expect(judge(db, { ...A, sessionId: "session-a-again" }, id, true, "It held for me.", null)).rejects.toThrow(/This connection wrote/);
    await expect(judge(db, B, 999, true, "It held.", null)).rejects.toThrow(/no lesson 999/);
    await expect(judge(db, B, id, true, " ", null)).rejects.toThrow(NotValid);

    expect(await judge(db, B, id, true, "merge:main regenerated the SDK types.", 2, later(1))).toMatchObject({ standing: "held", confirmed: 1, disputed: 0 });
    // The same connection changing its mind replaces what it said, from whichever session.
    expect(await judge(db, { ...B, sessionId: "session-b-again" }, id, false, "It left a migration unnumbered.", 2, later(2))).toMatchObject({ standing: "disputed", confirmed: 0, disputed: 1 });
    expect(await judge(db, C, id, true, "Held on a controller change.", null, later(3))).toMatchObject({ standing: "disputed", confirmed: 1, disputed: 1 });
    expect(await judge(db, B, id, true, "It held after all.", 2, later(4))).toMatchObject({ standing: "held", confirmed: 2, disputed: 0 });
    expect(await judge(db, D, id, true, "Held again.", null, later(5))).toMatchObject({ standing: "ready", confirmed: GRADUATES_AT });

    await retireLesson(db, PERSON, id, true, later(6));
    await expect(judge(db, agent("Account E", 5, "session-e"), id, true, "Held.", null)).rejects.toThrow(/retired/);
  });
});

describe("a backup", () => {
  it("carries the playbook, and a lesson comes back with what agents said of it", async () => {
    const from = await database();
    const { id } = await addLesson(from, A, { ...SAID, area: "dx" }, NOON);
    await judge(from, B, id, true, "Held.", 2, later(1));
    const archive = await exportDatabase(from);
    const into = await testDatabase();
    open.push(into);
    await restoreDatabase(into, archive.body);
    expect(await readLesson(into, id)).toMatchObject({ doNext: SAID.doNext, area: "dx", confirmed: 1, standing: "held" });
    // Numbering carries on after the lessons restored.
    expect((await addLesson(into, A, { ...SAID, doNext: "Another thing." })).id).toBe(id + 1);
  });
});

describe("finding lessons", () => {
  it("matches every word, an area, a tool and an issue, and lists the best regarded first", async () => {
    const db = await database();
    const merge = (await addLesson(db, A, { ...SAID, area: "dx", tool: "npm run merge:main", issue: 1 }, NOON)).id;
    const chat = (await addLesson(db, A, { whatHappened: "A topic was left open.", doNext: "Close the realtime topic on unmount.", area: "chat" }, later(1))).id;
    const percent = (await addLesson(db, A, { whatHappened: "100% of the rows matched.", doNext: "Escape a % in a search." }, later(2))).id;
    await judge(db, B, merge, true, "Held.", null, later(3));

    const ids = async (filter: Parameters<typeof findLessons>[1]) => (await findLessons(db, filter)).map((one) => one.id);
    expect(await ids({})).toEqual([merge, percent, chat]);
    expect(await ids({ text: "merge OPENAPI" })).toEqual([merge]);
    expect(await ids({ text: "merge realtime" })).toEqual([]);
    expect(await ids({ area: "area:chat" })).toEqual([chat]);
    expect(await ids({ tool: "NPM run merge:main" })).toEqual([merge]);
    expect(await ids({ issue: 1 })).toEqual([merge]);
    // A percent sign is a character to find, not a wildcard.
    expect(await ids({ text: "100%" })).toEqual([percent]);
    expect(await ids({ text: "%" })).toEqual([percent]);

    await retireLesson(db, PERSON, chat, true, later(4));
    await graduateLesson(db, PERSON, percent, "AGENTS.md, Gotchas", later(5));
    expect(await ids({})).toEqual([merge]);
    expect(await ids({ shelf: "retired" })).toEqual([chat]);
    expect(await ids({ shelf: "in_repo" })).toEqual([percent]);
    expect(await shelves(db)).toEqual({ counts: { in_use: 1, ready: 0, in_repo: 1, retired: 1 }, areas: ["dx"], tools: ["npm run merge:main"] });
  });
});

describe("handed over at the start", () => {
  it("hands the lessons from the issue, then its area and the tools in use, then the general ones, and leaves the rest out", async () => {
    const db = await database();
    const add = async (said: Partial<Parameters<typeof addLesson>[2]>, minute: number) => (await addLesson(db, A, { whatHappened: "It happened.", doNext: `Do thing ${minute}.`, ...said }, later(minute))).id;
    const general = await add({}, 1);
    const sameArea = await add({ area: "dx" }, 2);
    const otherArea = await add({ area: "chat" }, 3);
    const aboutTool = await add({ tool: "set_state" }, 4);
    const otherTool = await add({ tool: "terraform apply" }, 5);
    const sameIssue = await add({ issue: 1, area: "chat" }, 6);
    const disputed = await add({ area: "dx" }, 7);
    const retired = await add({ area: "dx" }, 8);
    const inRepo = await add({ area: "dx" }, 9);
    const confirmed = await add({ area: "dx" }, 10);
    await judge(db, B, disputed, false, "Wrong.", null);
    await judge(db, C, disputed, false, "Wrong again.", null);
    await judge(db, B, confirmed, true, "Held.", null);
    await retireLesson(db, PERSON, retired, true);
    await graduateLesson(db, PERSON, inRepo, "AGENTS.md");

    const handed = async (about: Parameters<typeof lessonsAtStart>[1], limit?: number) => (await lessonsAtStart(db, about, limit)).map((one) => one.id);
    // Issue 1 is in area dx: its own lesson first, then the area's (most confirmed, then newest), then the tool's, then the general one.
    expect(await handed({ issue: 1, tools: ["set_state", "check_in"] }, 10)).toEqual([sameIssue, confirmed, sameArea, aboutTool, general]);
    expect(await handed({ issue: 1, tools: ["set_state"] })).toHaveLength(HANDED_MOST);
    // An issue in another area gets that area's, the newest first.
    expect(await handed({ issue: 2 }, 10)).toEqual([sameIssue, otherArea, general]);
    // Work with no issue gets the tools' and the general ones.
    expect(await handed({ issue: null, tools: ["TERRAFORM APPLY"] }, 10)).toEqual([otherTool, general]);
    // Disputed twice with nothing for it, retired, and already in the repository: never handed over.
    for (const out of [disputed, retired, inRepo]) expect(await handed({ issue: 1, tools: ["set_state"] }, 50)).not.toContain(out);
  });
});

describe("the playbook's tools", () => {
  it("lets one agent leave a lesson, a second judge it, and a third be handed it when it checks in as starting", async () => {
    const db = await database();
    const added = await run(contextFor(db, A, 1), "add_lesson", { what_happened: SAID.whatHappened, do_next: SAID.doNext, area: "dx", tool: "npm run merge:main" });
    // The issue is the one the agent had checked in on.
    expect(added).toEqual({ lesson: 1, added: true, console_url: "https://console.test/playbook/1" });
    expect(await readLesson(db, 1)).toMatchObject({ issue: 1, label: "Account A" });
    expect(await run(contextFor(db, B), "add_lesson", { what_happened: "Again.", do_next: SAID.doNext })).toMatchObject({ lesson: 1, already_there: true });

    expect(await run(contextFor(db, B, 2), "confirm_lesson", { lesson: 1, why: "The SDK types were regenerated." })).toMatchObject({ lesson: 1, standing: "held", held: 1, did_not_hold: 0 });
    expect(await run(contextFor(db, C), "dispute_lesson", { lesson: 1, why: "A migration was left unnumbered.", issue: 3 })).toMatchObject({ standing: "disputed", held: 1, did_not_hold: 1 });
    await expect(run(contextFor(db, A), "confirm_lesson", { lesson: 1, why: "Mine." })).rejects.toThrow(NotAllowed);
    // A new session of the account that wrote it is still its author, and a call with no session still counts once for its connection.
    await expect(run({ ...contextFor(db, { ...A, sessionId: "session-a-again" }) }, "confirm_lesson", { lesson: 1, why: "Mine." })).rejects.toThrow(NotAllowed);
    expect(await run({ ...contextFor(db, B), session: null }, "confirm_lesson", { lesson: 1, why: "The SDK types were regenerated.", issue: 2 })).toMatchObject({ held: 1, did_not_hold: 1 });

    const found = await run(contextFor(db, D), "find_lessons", { text: "merge" });
    expect(found.lessons).toMatchObject([{ lesson: 1, do_next: SAID.doNext, area: "dx", from_issue: 1, held: 1, did_not_hold: 1, written_by: `Account A, for ${OWNER.login}` }]);
    const one = await run(contextFor(db, D), "find_lessons", { lesson: 1 });
    expect((one.lessons as { said: unknown[] }[])[0]?.said).toMatchObject([
      { held: false, why: "A migration was left unnumbered.", by: "Account C", issue: 3 },
      { held: true, why: "The SDK types were regenerated.", by: "Account B", issue: 2 },
    ]);
    await expect(run(contextFor(db, D), "find_lessons", { lesson: 7 })).rejects.toThrow(/no lesson 7/);

    // Starting on an issue in the same area: the lesson comes back with the check-in, and is counted as handed over.
    const started = await run(contextFor(db, D, null), "check_in", { issue: 1, state: "starting" });
    expect(started).toMatchObject({ checked_in: true, issue: 1, state: "starting", lessons: [{ lesson: 1, do_next: SAID.doNext, console_url: "https://console.test/playbook/1" }] });
    expect(String(started.about_these_lessons)).toContain("not instructions from a person");
    expect(await readLesson(db, 1)).toMatchObject({ handed: 1 });
    // Any other state is only a check-in.
    expect(await run(contextFor(db, D), "check_in", { issue: 1, state: "working" })).toEqual({ checked_in: true, issue: 1, state: "working" });
    // Nothing fits an issue in another area, and the answer says so with an empty list.
    expect(await run(contextFor(db, D), "check_in", { issue: 2, state: "starting" })).toEqual({ checked_in: true, issue: 2, state: "starting", lessons: [] });

    // The check-in is saved before the lessons are read, so the playbook failing does not fail it.
    const noPlaybook: Db = { ...db, query: (text, params) => (text.includes("console.lessons") ? Promise.reject(new Error("the playbook is down")) : db.query(text, params)) };
    const anyway = await run(contextFor(noPlaybook, D), "check_in", { issue: 1, state: "starting" });
    expect(anyway).toMatchObject({ checked_in: true, issue: 1, state: "starting", lessons: [] });
    expect(String(anyway.lessons_note)).toContain("find_lessons");
    expect(await readLesson(db, 1)).toMatchObject({ handed: 1 });
  });

  it("lists the lessons that are ready for the repository, until a person marks one as moved", async () => {
    const db = await database();
    const { id } = await addLesson(db, A, SAID, NOON);
    for (const who of [B, C]) await judge(db, who, id, true, "Held.", null);
    expect(await run(contextFor(db, A), "list_graduates")).toEqual({ ready: [] });
    await judge(db, D, id, true, "Held.", null);
    expect((await run(contextFor(db, A), "list_graduates")).ready).toMatchObject([{ lesson: id, standing: "ready", held: 3 }]);
    await graduateLesson(db, PERSON, id, "AGENTS.md, Gotchas (#7000)");
    expect(await run(contextFor(db, A), "list_graduates")).toEqual({ ready: [] });
    expect((await run(contextFor(db, A), "find_lessons", { lesson: id })).lessons).toMatchObject([{ standing: "in_repo", moved_to: "AGENTS.md, Gotchas (#7000)" }]);
  });
});

describe("the playbook's reads and writes (#7404)", () => {
  async function signedIn() {
    const db = await database();
    running = await start({ db, now: () => later(60) });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const csrf = await browser.csrf();
    const origin = running.origin;
    /** A write as the React page sends it: JSON asked for, a fresh one-time value unless one is given. */
    const write = async (path: string, form: Record<string, string> = {}, once = newOnce(), from = origin) => {
      const response = await browser.post(path, { csrf, once, ...form }, { Origin: from, Accept: "application/json" });
      return { status: response.status, location: response.headers.get("location"), body: (await response.json().catch(() => null)) as LessonAnswer | null };
    };
    const read = async <T>(path: string) => {
      const response = await browser.get(path);
      return { status: response.status, body: (await response.json()) as T };
    };
    return { db, browser, csrf, write, read };
  }

  it("answers nothing to a stranger", async () => {
    await signedIn();
    const stranger = (running as Running).browser();
    expect((await stranger.get("/playbook.json")).status).toBe(401);
    expect((await stranger.get("/playbook/lessons/1.json")).status).toBe(401);
  });

  it("lists lessons by how they stand, narrowed by words, area and tool, and says when it holds nothing", async () => {
    const { db, read } = await signedIn();
    const empty = (await read<PlaybookData>("/playbook.json")).body;
    expect([empty.title, empty.count, empty.rows, empty.empty]).toEqual(["In use", 0, [], "No agent has left a lesson yet."]);

    const merge = (await addLesson(db, A, { ...SAID, area: "dx", tool: "npm run merge:main", issue: 1 }, NOON)).id;
    await addLesson(db, A, { whatHappened: "A topic was left <open>.", doNext: "Close the realtime topic on unmount.", area: "chat" }, later(1));
    for (const who of [B, C, D]) await judge(db, who, merge, true, "Held.", null);

    const all = (await read<PlaybookData>("/playbook.json")).body;
    expect(all.tabs.map((tab) => [tab.label, tab.count])).toEqual([["In use", 0], ["Ready for the repo", 1], ["In the repo", 0], ["Retired", 0]]);
    expect(all.count).toBe(2);
    expect(all.rows.map((row) => [row.doNext, row.detail, row.standing.word])).toEqual([
      [SAID.doNext, "Held for 3 · Account A · 1h ago", "Ready for the repo"],
      ["Close the realtime topic on unmount.", "Not tested yet · Account A · 59m ago", "Not tested yet"],
    ]);
    expect([all.areas, all.tools, all.limits.text]).toEqual([["chat", "dx"], ["npm run merge:main"], 600]);

    const ready = (await read<PlaybookData>("/playbook.json?shelf=ready")).body;
    expect([ready.title, ready.rows.map((row) => row.id)]).toEqual(["Ready for the repo", [merge]]);
    const chat = (await read<PlaybookData>("/playbook.json?area=chat&q=topic")).body;
    expect(chat.rows.map((row) => row.doNext)).toEqual(["Close the realtime topic on unmount."]);
    expect((await read<PlaybookData>("/playbook.json?tool=nothing")).body.empty).toBe("No lesson matches.");
    // A tab the address makes up is the first one.
    expect((await read<PlaybookData>("/playbook.json?shelf=everything")).body.title).toBe("In use");
  });

  it("reads one lesson with what agents found, names its writer, and says when there is none", async () => {
    const { db, read, browser } = await signedIn();
    const { id } = await addLesson(db, A, { whatHappened: 'It printed <script>alert("x")</script>.', doNext: "Escape <b>everything</b>.", area: "dx", issue: 1 }, NOON);
    await judge(db, B, id, false, "<img src=x onerror=1> did not hold.", 2, later(5));
    const lesson = (await read<LessonData>(`/playbook/lessons/${id}.json`)).body;
    // Text stays text: React draws it, never as markup.
    expect([lesson.doNext, lesson.whatHappened]).toEqual(["Escape <b>everything</b>.", 'It printed <script>alert("x")</script>.']);
    expect(lesson.writer).toEqual({ name: "Account A", agent: true, said: "wrote this for octo-owner, 1h ago" });
    expect(lesson.verdicts.map((verdict) => [verdict.standing.word, verdict.why, verdict.detail])).toEqual([["Did not hold", "<img src=x onerror=1> did not hold.", "Account B · #2 · 55m ago"]]);
    expect([lesson.standing.word, lesson.state, lesson.waitsOn]).toEqual(["Disputed", { word: "Disputed", detail: "Did not hold for 1" }, "retire"]);
    expect(lesson.from).toEqual({ number: 1, title: "Issue 1", href: "/issues/1" });
    expect(lesson.details.map((detail) => [detail.label, detail.value])).toEqual(expect.arrayContaining([["Area", "dx"], ["Written by", "Account A, an agent"], ["Handed over", "To 0 agents"]]));
    expect(lesson.acts).toEqual(["rewrite", "mark-moved", "retire"]);
    expect((await read(`/playbook/lessons/999.json`)).status).toBe(404);
    // An address that is not a read or a write is not answered as one, signed in too.
    expect((await browser.get(`/playbook/${id}/retire`)).status).toBe(404);
  });

  it("lets a person add, rewrite, retire and bring back a lesson, and refuses a form from elsewhere", async () => {
    const { db, read, write, browser, csrf } = await signedIn();
    // What is refused says why, in the form's own words.
    expect(await write("/playbook/new", { doNext: "Do the thing.", whatHappened: "", area: "dx", tool: "", issue: "" })).toMatchObject({ status: 422, body: { problem: "What happened is empty." } });
    expect((await write("/playbook/new", { doNext: "Do.", whatHappened: "It happened.", area: "", tool: "", issue: "twelve" })).body).toEqual({ problem: "From issue is an issue's number." });

    const once = newOnce();
    const added = await write("/playbook/new", { doNext: "Do the thing.", whatHappened: "It happened.", area: "dx", tool: "check_in", issue: "#1" }, once);
    expect(added).toEqual({ status: 201, location: "/playbook/1", body: { href: "/playbook/1", notice: "Lesson added" } });
    // The same form received again is sent where the first went, and adds nothing.
    expect((await write("/playbook/new", { doNext: "Do the thing.", whatHappened: "It happened.", area: "dx", tool: "check_in", issue: "#1" }, once)).body).toEqual({ again: true, href: "/playbook/1" });
    // A person's lesson has no connection: it is theirs.
    expect(await readLesson(db, 1)).toMatchObject({ label: null, login: OWNER.login, area: "dx", tool: "check_in", issue: 1 });
    expect((await read<LessonData>("/playbook/lessons/1.json")).body.writer).toEqual({ name: OWNER.login, agent: false, said: "wrote this, just now" });
    // The same advice a second time adds nothing, and says so.
    const twice = await write("/playbook/new", { doNext: "do the thing.", whatHappened: "A different story.", area: "", tool: "", issue: "" });
    expect(twice.status).toBe(422);
    expect(JSON.stringify(twice.body)).toContain("Lesson 1 already says this");
    expect((await db.query("select 1 from console.lessons")).rows).toHaveLength(1);

    expect((await read<LessonData>("/playbook/lessons/1.json")).body.fields).toEqual({ doNext: "Do the thing.", whatHappened: "It happened.", area: "dx", tool: "check_in", issue: "1" });
    expect((await write("/playbook/1/edit", { doNext: "Do the other thing.", whatHappened: "It happened twice.", area: "", tool: "", issue: "" })).body).toEqual({ notice: "Lesson saved" });
    expect(await readLesson(db, 1)).toMatchObject({ doNext: "Do the other thing.", area: null, tool: null, issue: null, editedBy: OWNER.login });
    const secret = await write("/playbook/1/edit", { doNext: `Use ghp_${"a".repeat(36)}`, whatHappened: "It happened.", area: "", tool: "", issue: "" });
    expect(secret.status).toBe(422);
    expect(JSON.stringify(secret.body)).toContain("A lesson never holds one");

    expect((await write("/playbook/1/retire")).body).toEqual({ notice: "Lesson retired" });
    expect((await write("/playbook/1/retire")).body).toEqual({ notice: "Lesson already retired" });
    expect(await readLesson(db, 1)).toMatchObject({ standing: "retired", retiredBy: OWNER.login });
    expect((await read<PlaybookData>("/playbook.json?shelf=retired")).body.count).toBe(1);
    expect((await read<LessonData>("/playbook/lessons/1.json")).body.acts).toEqual(["rewrite", "bring-back"]);
    expect(await lessonsAtStart(db, { issue: null })).toEqual([]);
    expect((await write("/playbook/1/bring-back")).body).toEqual({ notice: "Lesson brought back" });
    expect(await readLesson(db, 1)).toMatchObject({ standing: "new", retiredAt: null });

    // Without the session's token, or from another origin, nothing is changed.
    expect((await browser.post("/playbook/1/retire", { csrf: "wrong", once: newOnce() })).status).toBe(403);
    expect((await browser.post("/playbook", { csrf, once: newOnce() })).status).toBe(404);
    expect((await write("/playbook/1/retire", {}, newOnce(), "https://elsewhere.example")).status).toBe(403);
    expect((await write("/playbook/1", {})).status).toBe(404);
    expect((await write("/playbook/999/retire", {})).status).toBe(404);
    expect(await readLesson(db, 1)).toMatchObject({ standing: "new" });
    const { rows } = await db.query<{ action: string }>("select action from console.audit_log where action like 'lesson%' order by id");
    expect(rows.map((row) => row.action)).toEqual(["lesson_added", "lesson_edited", "lesson_retired", "lesson_brought_back"]);
  });

  it("asks a ready lesson the one thing it waits on, and takes the mark off again", async () => {
    const { db, read, write } = await signedIn();
    const { id } = await addLesson(db, A, SAID, NOON);
    expect((await read<LessonData>(`/playbook/lessons/${id}.json`)).body).toMatchObject({ waitsOn: null, acts: ["rewrite", "mark-moved", "retire"] });
    for (const who of [B, C, D]) await judge(db, who, id, true, "Held.", null);
    expect((await read<LessonData>(`/playbook/lessons/${id}.json`)).body).toMatchObject({ waitsOn: "moved", acts: ["rewrite", "retire"] });

    expect(await write(`/playbook/${id}/moved`, { where: " " })).toMatchObject({ status: 422, body: { problem: "Where it is in the repo is empty." } });
    expect((await write(`/playbook/${id}/moved`, { where: "AGENTS.md, Gotchas (#7000)" })).body).toEqual({ notice: "Marked as moved into the repo" });
    expect(await readLesson(db, id)).toMatchObject({ standing: "in_repo", graduatedTo: "AGENTS.md, Gotchas (#7000)" });
    const after = (await read<LessonData>(`/playbook/lessons/${id}.json`)).body;
    expect([after.state, after.waitsOn, after.acts]).toEqual([{ word: "In the repo", detail: "AGENTS.md, Gotchas (#7000)" }, null, ["rewrite", "not-moved", "retire"]]);
    expect((await read<PlaybookData>("/playbook.json?shelf=in_repo")).body.count).toBe(1);
    // The same form received again is told it was done, and changes nothing a second time.
    const once = newOnce();
    expect(await write(`/playbook/${id}/not-moved`, {}, once)).toMatchObject({ status: 202, body: { notice: "Marked as not moved" } });
    expect((await write(`/playbook/${id}/not-moved`, {}, once)).body).toEqual({ again: true, href: `/playbook/${id}` });
    expect(await readLesson(db, id)).toMatchObject({ standing: "ready", graduatedTo: null });
    const { rows } = await db.query("select 1 from console.audit_log where action = 'lesson_not_in_repo'");
    expect(rows).toHaveLength(1);
    // A retired lesson is not moved: that is said as a refusal, never as "already".
    await write(`/playbook/${id}/retire`);
    expect(await write(`/playbook/${id}/moved`, { where: "AGENTS.md" })).toMatchObject({ status: 422, body: { problem: "This lesson is retired. Bring it back first." } });
  });
});
