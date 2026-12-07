import { afterEach, describe, expect, it } from "vitest";

import type { AgentSession, Caller } from "./agent-door.js";
import { exportDatabase, restoreDatabase } from "./backup.js";
import type { Db } from "./db.js";
import { NotAllowed, NotValid } from "./github-act.js";
import { storeItems } from "./github-copy.js";
import { addLesson, findLessons, GRADUATES_AT, graduateLesson, HANDED_MOST, judge, lesson as readLesson, lessonsAtStart, retireLesson, shelves } from "./playbook.js";
import { issue } from "./testing/fake-github.js";
import { OWNER, start, testDatabase, textOf, type Running } from "./testing/harness.js";
import type { ToolContext } from "./tool-kit.js";
import { toolNamed } from "./tools.js";
import { account, person } from "./http/who.js";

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

describe("the playbook's pages", () => {
  async function signedIn() {
    const db = await database();
    running = await start({ db, now: () => later(60) });
    const browser = running.browser();
    await browser.signIn(OWNER);
    const csrf = await browser.csrf();
    return { db, browser, csrf };
  }

  it("names an agent's lesson by its account: a square", async () => {
    const { db, browser } = await signedIn();
    const id = (await addLesson(db, A, SAID, NOON)).id;
    expect(await (await browser.get(`/playbook/${id}`)).text()).toContain(`<dd>${account(A.label)}</dd>`);
  });

  it("is in the sidebar, and says so when it holds nothing", async () => {
    const { browser } = await signedIn();
    const html = await (await browser.get("/playbook")).text();
    expect(html).toContain('<a class="mi" href="/playbook" aria-current="page">');
    expect(textOf(html)).toContain("In use 0");
    expect(textOf(html)).toContain("No agent has left a lesson yet.");
    // Signed out, nothing says the page exists.
    const stranger = (running as Running).browser();
    expect((await stranger.get("/playbook")).headers.get("location")).toBe("/");
  });

  it("lists lessons by how they stand, narrowed by words, area and tool", async () => {
    const { db, browser } = await signedIn();
    const merge = (await addLesson(db, A, { ...SAID, area: "dx", tool: "npm run merge:main", issue: 1 }, NOON)).id;
    await addLesson(db, A, { whatHappened: "A topic was left <open>.", doNext: "Close the realtime topic on unmount.", area: "chat" }, later(1));
    for (const who of [B, C, D]) await judge(db, who, merge, true, "Held.", null);

    const all = textOf(await (await browser.get("/playbook")).text());
    expect(all).toContain("In use 2");
    expect(all).toContain("Ready for the repo 1");
    expect(all).toContain(`${SAID.doNext} Held for 3 · Account A · 1h ago`);
    expect(all).toContain("Close the realtime topic on unmount. Not tested yet · Account A");

    const ready = await (await browser.get("/playbook?shelf=ready")).text();
    expect(textOf(ready)).toContain("Ready for the repo 1");
    expect(ready).toContain(`href="/playbook/${merge}"`);
    expect(ready).not.toContain("realtime");
    const chat = textOf(await (await browser.get("/playbook?area=chat&q=topic")).text());
    expect(chat).toContain("In use 1");
    expect(chat).not.toContain("merge:main never");
    expect(chat).toContain("Clear filters");
    expect(textOf(await (await browser.get("/playbook?tool=nothing")).text())).toContain("No lesson matches.");
    // A shelf the address makes up is the first one.
    expect(textOf(await (await browser.get("/playbook?shelf=everything")).text())).toContain("In use 2");
  });

  it("shows one lesson with what agents found, and nothing an agent wrote reaches the page as markup", async () => {
    const { db, browser } = await signedIn();
    const { id } = await addLesson(db, A, { whatHappened: 'It printed <script>alert("x")</script>.', doNext: "Escape <b>everything</b>.", area: "dx", issue: 1 }, NOON);
    await judge(db, B, id, false, "<img src=x onerror=1> did not hold.", 2, later(5));
    const html = await (await browser.get(`/playbook/${id}`)).text();
    expect(html).not.toMatch(/<script>alert|<b>everything|<img src=x/);
    const text = textOf(html);
    expect(text).toContain("Escape &lt;b&gt;everything&lt;/b&gt;.");
    expect(text).toContain("Account A wrote this for octo-owner, 1h ago");
    expect(text).toContain("What agents found 1");
    expect(text).toContain("Account B · #2 ·");
    expect(text).toContain("Disputed Did not hold for 1");
    expect(text).toContain("From Issue 1 #1");
    expect(text).toContain("Handed over To 0 agents");
    expect((await browser.get("/playbook/999")).status).toBe(404);
    expect((await browser.get(`/playbook/${id}/retire`)).status).toBe(404);
    expect((await browser.get("/playbook/nothing")).status).toBe(404);
  });

  it("lets a person add, rewrite, retire and bring back a lesson, and refuses a form from elsewhere", async () => {
    const { db, browser, csrf } = await signedIn();
    expect(textOf(await (await browser.get("/playbook/new")).text())).toContain("New lesson");

    // What was typed comes back with the reason when it is not taken.
    const refused = await browser.post("/playbook/new", { csrf, doNext: "Do the thing.", whatHappened: "", area: "dx", tool: "", issue: "" });
    expect(refused.status).toBe(422);
    const refusedHtml = await refused.text();
    expect(textOf(refusedHtml)).toContain("What happened is empty.");
    expect(refusedHtml).toContain(">Do the thing.</textarea>");
    expect((await browser.post("/playbook/new", { csrf, doNext: "Do.", whatHappened: "It happened.", area: "", tool: "", issue: "twelve" })).status).toBe(422);

    const added = await browser.post("/playbook/new", { csrf, doNext: "Do the thing.", whatHappened: "It happened.", area: "dx", tool: "check_in", issue: "#1" });
    expect(added.headers.get("location")).toBe("/playbook/1?done=lesson_added");
    // A person's lesson has no connection: it is theirs.
    expect(await readLesson(db, 1)).toMatchObject({ label: null, login: OWNER.login, area: "dx", tool: "check_in", issue: 1 });
    // Its page names its writer as a person: a circle.
    expect(await (await browser.get("/playbook/1")).text()).toContain(`<dd>${person(OWNER.login)}</dd>`);
    // The same advice a second time adds nothing, and says so with what was typed still there.
    const twice = await browser.post("/playbook/new", { csrf, doNext: "do the thing.", whatHappened: "A different story.", area: "", tool: "", issue: "" });
    expect(twice.status).toBe(422);
    expect(textOf(await twice.text())).toContain("Lesson 1 already says this");
    expect((await db.query("select 1 from console.lessons")).rows).toHaveLength(1);

    expect(await (await browser.get("/playbook/1/edit")).text()).toContain(">Do the thing.</textarea>");
    expect((await browser.post("/playbook/1/edit", { csrf, doNext: "Do the other thing.", whatHappened: "It happened twice.", area: "", tool: "", issue: "" })).headers.get("location")).toBe("/playbook/1?done=lesson_saved");
    expect(await readLesson(db, 1)).toMatchObject({ doNext: "Do the other thing.", area: null, tool: null, issue: null, editedBy: OWNER.login });
    const secret = await browser.post("/playbook/1/edit", { csrf, doNext: `Use ghp_${"a".repeat(36)}`, whatHappened: "It happened.", area: "", tool: "", issue: "" });
    expect(secret.status).toBe(422);
    expect(textOf(await secret.text())).toContain("A lesson never holds one");

    expect((await browser.post("/playbook/1/retire", { csrf })).headers.get("location")).toBe("/playbook/1?done=lesson_retired");
    expect(await readLesson(db, 1)).toMatchObject({ standing: "retired", retiredBy: OWNER.login });
    expect(textOf(await (await browser.get("/playbook?shelf=retired")).text())).toContain("Retired 1");
    expect(await lessonsAtStart(db, { issue: null })).toEqual([]);
    await browser.post("/playbook/1/bring-back", { csrf });
    expect(await readLesson(db, 1)).toMatchObject({ standing: "new", retiredAt: null });

    // Without the session's token, or from another origin, nothing is changed.
    expect((await browser.post("/playbook/1/retire", { csrf: "wrong" })).status).toBe(403);
    expect((await browser.post("/playbook/1/retire", { csrf }, { Origin: "https://elsewhere.example" })).status).toBe(403);
    expect((await browser.post("/playbook", { csrf })).status).toBe(404);
    expect((await browser.post("/playbook/1", { csrf })).status).toBe(404);
    expect(await readLesson(db, 1)).toMatchObject({ standing: "new" });
    const { rows } = await db.query<{ action: string }>("select action from console.audit_log where action like 'lesson%' order by id");
    expect(rows.map((row) => row.action)).toEqual(["lesson_added", "lesson_edited", "lesson_retired", "lesson_brought_back"]);
  });

  it("offers a ready lesson the one thing it waits on, and takes the mark off again", async () => {
    const { db, browser, csrf } = await signedIn();
    const { id } = await addLesson(db, A, SAID, NOON);
    // Not ready: the form is asked for from the menu.
    const before = await (await browser.get(`/playbook/${id}`)).text();
    expect(before).not.toContain('name="where"');
    expect(before).toContain(`href="/playbook/${id}?move=1"`);
    expect(await (await browser.get(`/playbook/${id}?move=1`)).text()).toContain('name="where"');
    for (const who of [B, C, D]) await judge(db, who, id, true, "Held.", null);
    const ready = await (await browser.get(`/playbook/${id}`)).text();
    expect(ready).toContain('name="where"');
    // The page fetched by address updates by itself (changes.ts); the same page answering a form is not asked for again.
    expect(ready).toMatch(/data-live-areas="playbook[a-z,]*"/);

    const empty = await browser.post(`/playbook/${id}/moved`, { csrf, where: " " });
    expect(empty.status).toBe(422);
    const refused = await empty.text();
    expect(textOf(refused)).toContain("Where it is in the repo is empty.");
    expect(refused).toContain('<main class="pane">');
    expect(refused).not.toContain("data-live-areas");
    await browser.post(`/playbook/${id}/moved`, { csrf, where: "AGENTS.md, Gotchas (#7000)" });
    expect(await readLesson(db, id)).toMatchObject({ standing: "in_repo", graduatedTo: "AGENTS.md, Gotchas (#7000)" });
    const after = textOf(await (await browser.get(`/playbook/${id}`)).text());
    expect(after).toContain("In the repo AGENTS.md, Gotchas (#7000)");
    expect(textOf(await (await browser.get("/playbook?shelf=in_repo")).text())).toContain("In the repo 1");
    await browser.post(`/playbook/${id}/not-moved`, { csrf });
    expect(await readLesson(db, id)).toMatchObject({ standing: "ready", graduatedTo: null });
  });
});
