import { afterEach, describe, expect, it } from "vitest";
import type { CommentsData, ItemData, ItemPress, NewIssueData, RoadmapData } from "../web/routes.js";

import type { Db } from "./db.js";
import { GithubRefused, type Granted } from "./github-app.js";
import { createGithubCopy, storeItems } from "./github-copy.js";
import { fakeGithub, issue, labelsOf, type Stored } from "./testing/fake-github.js";
import { OWNER, start, testDatabase, textOf, type Running } from "./testing/harness.js";
import { issueChoices, related } from "./work.js";
import type { HealthData } from "../web/routes.js";

const NOON = new Date("2026-12-04T17:00:00Z");

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

/** A signed-in browser on a console whose copy holds these items and whose App can write (or is granted what `granted` says). */
/** Overview's console lines as "label value" text (#7183: Health's lines are data in /health.json). */
const linesOf = (body: string) => (JSON.parse(body) as HealthData).console.lines.map((line) => `${line.label} ${line.value}`).join(" · ");

async function signedIn(items: Stored[], granted?: Granted | null, connected = true, name?: string) {
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, items, NOON);
  await db.query("update console.github_sync set last_read_at = $1", [NOON]);
  const github = fakeGithub(items, granted);
  const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: () => {} });
  running = await start({ db, now: () => NOON, ...(name ? { allowlist: [{ ...OWNER, name }] } : {}), ...(connected ? { copy: () => ({ webhookSecret: "secret", copy, app: github.app }) } : {}) });
  const browser = running.browser();
  await browser.signIn(OWNER);
  const page = async (path: string) => {
    const response = await browser.get(path);
    const html = await response.text();
    return { status: response.status, html, text: textOf(html), location: response.headers.get("location") };
  };
  const csrf = await browser.csrf();
  const post = async (path: string, form: Record<string, string>, headers?: Record<string, string>) => {
    const response = await browser.post(path, { csrf, ...form }, headers);
    const html = await response.text();
    return { status: response.status, html, text: textOf(html), location: response.headers.get("location") };
  };
  /** A write as the React pages send it (web/api.ts `postForm`): asked in JSON, told in place. */
  const origin = running.origin;
  const postJson = async (path: string, form: Record<string, string>) => {
    const response = await browser.post(path, { csrf, ...form }, { Origin: origin, Accept: "application/json" });
    return { status: response.status, body: (await response.json()) as Record<string, unknown>, location: response.headers.get("location") };
  };
  /** What an item's React page reads (#7400): every word it shows. */
  const item = async (number: number) => (await (await browser.get(`/issues/${number}.json`)).json()) as ItemData;
  const commentsOf = async (number: number) => (await (await browser.get(`/issues/${number}/comments.json`)).json()) as CommentsData;
  const newIssue = async () => (await (await browser.get("/issues/new.json")).json()) as NewIssueData;
  const audited = async () =>
    (await db.query<{ action: string; detail: Record<string, unknown> }>("select action, detail from console.audit_log where action not in ('sign_in') order by id")).rows;
  return { db, page, post, postJson, item, commentsOf, newIssue, audited, logs: running.logs, origin, ...github };
}

/** Every press an item's page offers, wherever it sits. */
const pressesOf = (data: ItemData): ItemPress[] => [
  ...(data.now?.presses ?? []),
  ...[...data.state, ...(data.pulls?.rows ?? []), ...(data.merge?.rows ?? []), ...(data.agents?.rows ?? [])].flatMap((row) => row.presses),
];
/** The words of an item's State block. */
const stateText = (data: ItemData) => data.state.map((row) => `${row.mark?.word ?? ""} ${row.title}`).join(" · ");

const NEW = { title: "Long channel names push the header buttons off screen", text: "On a narrow phone the buttons leave the screen.", where: "backlog", priority: "P2", area: "", kind: "bug", epic: "" };

describe("whether the console may write", () => {
  it("offers New issue when GitHub granted the App write on issues", async () => {
    const { page, newIssue } = await signedIn([issue(1)]);
    // All issues (#7181) offers it: the Roadmap's tab says where it is and that it can be pressed.
    expect(JSON.parse((await page("/roadmap/issues.json")).html).file).toEqual({ href: "/issues/new", can: true, why: "" });
    // New issue is a React page (#7400): its address answers the app, and its read says it can be filed.
    const form = await page("/issues/new");
    expect(form.status).toBe(200);
    expect(form.html).toContain('<div id="app">');
    const offered = await newIssue();
    expect([offered.can, offered.why]).toEqual([true, ""]);
    // Close and Cancel go back to the Roadmap's All issues tab (#7181).
    expect(offered.home).toBe("/roadmap?tab=issues");
  });

  it("greys New issue and says why when the App only reads, and has no form to post", async () => {
    const { page, sent, item, newIssue } = await signedIn([issue(1, { labelled: ["triage"] })], { issues: "read" });
    const work = JSON.parse((await page("/roadmap/issues.json")).html);
    expect(work.file).toEqual({ href: "/issues/new", can: false, why: "The console's GitHub App can read issues but not write them" });
    // New issue's read says it cannot be filed, and why: the React page draws no form to post (web/pages/new-issue.tsx).
    expect(await newIssue()).toMatchObject({ can: false, why: "The console's GitHub App can read issues but not write them" });
    // An issue's page offers no comment box, no priority menu, no Close and no Move to Backlog.
    const one = await item(1);
    expect(one.write).toEqual({ can: false, why: "The console's GitHub App can read issues but not write them" });
    expect([one.priority, one.ending]).toEqual([null, { close: false, reopen: false }]);
    expect(pressesOf(one).filter((press) => press.kind === "backlog")).toEqual([]);
    expect(sent).toHaveLength(0);
  });

  it("says the same when the console is not connected, and refuses a write outright", async () => {
    const { page, post } = await signedIn([issue(1)], undefined, false);
    expect(JSON.parse((await page("/roadmap/issues.json")).html).file.why).toBe("The console is not connected to GitHub");
    const refused = await post("/issues/new", NEW);
    expect(refused.status).toBe(403);
    expect(refused.text).toContain("not connected to GitHub");
  });

  it("holds one view briefly, and none after it, while GitHub has not said what the App may do", async () => {
    const { page, app } = await signedIn([issue(1)]);
    // GitHub is asked and never answers.
    app.allowed = () => new Promise(() => {});
    expect(linesOf((await page("/health.json")).html)).toContain("GitHub App");
    const started = Date.now();
    const work = JSON.parse((await page("/roadmap/issues.json")).html);
    expect(work.file.why).toBe("GitHub has not said what the console may do");
    expect((await page("/issues/1.json")).status).toBe(200);
    expect((await page("/health.json")).status).toBe(200);
    // The first view waited its second and a half; these three did not wait at all.
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("shows on Health what GitHub granted", async () => {
    const write = await signedIn([issue(1)]);
    expect(linesOf((await write.page("/health.json")).html)).toContain("GitHub App Reads the repository, writes issues");
    await running?.stop();
    const read = await signedIn([issue(1)], { issues: "read" });
    expect(linesOf((await read.page("/health.json")).html)).toContain("GitHub App Reads the repository. Not allowed to write issues");
  });
});

describe("a new issue", () => {
  it("is filed with its labels and its asker, put under its epic, and is in the copy at once", async () => {
    const { post, item, sent, issues, audited } = await signedIn([issue(5, { title: "[Epic] Chat" }), issue(6, { parent: 5, labelled: ["area:chat"] })]);
    const filed = await post("/issues/new", { ...NEW, area: "area:chat", epic: "5" });
    expect(filed.status).toBe(303);
    expect(filed.location).toBe("/issues/7?done=filed&n=7");
    expect(sent[0]).toEqual({
      method: "POST",
      path: "/issues",
      body: {
        title: NEW.title,
        body: "Asked by: octo-owner (from the Frapp console), 2026-12-04\nEpic: #5\n\nOn a narrow phone the buttons leave the screen.\n",
        labels: ["P2", "area:chat", "bug"],
      },
    });
    expect(sent[1]).toEqual({ method: "POST", path: "/issues/5/sub_issues", body: { sub_issue_id: issues.get(7)?.id } });
    // No delivery and no catch-up read has happened: the page reads the copy, and the copy already has it.
    const made = await item(7);
    expect(made.title).toBe(NEW.title);
    expect(made.details.find((detail) => detail.label === "Epic")).toMatchObject({ kind: "link", value: "Chat", href: "/issues/5" });
    expect(stateText(made)).toContain("Backlog");
    // The audit row names the number and never what was written.
    expect(await audited()).toEqual([{ action: "issue_created", detail: { number: 7, epic: 5 } }]);
  });

  it("goes to triage when asked to, with nothing but its title", async () => {
    const { post, sent } = await signedIn([issue(1)]);
    await post("/issues/new", { title: "  Something is off  ", text: "", where: "triage", priority: "", area: "", kind: "", epic: "" });
    expect(sent).toEqual([{ method: "POST", path: "/issues", body: { title: "Something is off", body: "Asked by: octo-owner (from the Frapp console), 2026-12-04\n", labels: ["triage"] } }]);
  });

  it("comes back with what was typed when it cannot be sent, and sends nothing", async () => {
    const { post, postJson, sent, audited } = await signedIn([
      issue(1),
      issue(2, { state: "closed", state_reason: "completed", closed_at: "2026-12-01T12:00:00Z" }),
      issue(3, { pull_request: {}, title: "Pull 3" }),
    ]);
    // A form sent without JSON is told why on a page of its own.
    const empty = await post("/issues/new", { ...NEW, title: "   " });
    expect(empty.status).toBe(422);
    expect(empty.text).toContain("The title is empty.");
    // New issue asks in JSON and is told why in place; the page keeps what was typed itself (web/pages/new-issue.tsx).
    expect(await postJson("/issues/new", { ...NEW, title: "   " })).toMatchObject({ status: 422, body: { problem: "The title is empty." } });
    for (const [change, says] of [
      [{ priority: "P9" }, "That priority is not one the tracker has."],
      // The backlog expects a priority; triage is where an issue waits for one.
      [{ priority: "" }, "The backlog expects a priority. Give it one, or send it to triage."],
      [{ area: "chat" }, "That area is not one the tracker has."],
      // A label nothing uses is not sent, because GitHub would make it.
      [{ area: "area:invented" }, "That area is not one the tracker has."],
      [{ kind: "chore" }, "That kind is not one the tracker has."],
      [{ epic: "2" }, "That epic is not an open issue."],
      [{ epic: "99" }, "That epic is not an open issue."],
      [{ epic: "five" }, "That epic is not an open issue."],
      // A pull request is in the copy too, and is nobody's epic.
      [{ epic: "3" }, "That epic is not an open issue."],
      [{ title: "x".repeat(257) }, "The title is too long"],
    ] as const) {
      const refused = await postJson("/issues/new", { ...NEW, ...change });
      expect([refused.status, refused.body], says).toEqual([422, { problem: expect.stringContaining(says) }]);
    }
    expect(sent).toHaveLength(0);
    expect(await audited()).toEqual([]);
  });

  it("is filed once when the button is pressed twice", async () => {
    const { post, sent } = await signedIn([issue(1)]);
    const first = await post("/issues/new", NEW);
    const second = await post("/issues/new", NEW);
    // The second press is the console's own catch (no one-time value here): the same issue, said as already filed.
    expect(second.location).toBe(`${first.location}&again=1`);
    expect(sent.filter((call) => call.path === "/issues")).toHaveLength(1);
  });

  it("is filed once when the second press arrives while GitHub is still answering the first", async () => {
    const { post, sent, state } = await signedIn([issue(1)]);
    let answer = () => {};
    state.hold = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const first = post("/issues/new", NEW);
    // The first press is with GitHub and has no number yet.
    await expect.poll(() => sent.length).toBe(1);
    const second = post("/issues/new", NEW);
    await new Promise((resolve) => setTimeout(resolve, 50));
    answer();
    expect((await first).location).toBe("/issues/2?done=filed&n=2");
    expect((await second).location).toBe("/issues/2?done=filed&n=2&again=1");
    expect(sent.filter((call) => call.path === "/issues")).toHaveLength(1);
  });

  it("lands on the issue GitHub made even when the console could not record that it did", async () => {
    const { post, db, issues, logs } = await signedIn([issue(1)]);
    // The audit log cannot be written: the issue is on GitHub all the same, and saying "it may not have worked" would get it filed twice.
    await db.query("alter table console.audit_log rename to audit_log_away");
    const filed = await post("/issues/new", NEW);
    expect(filed.location).toBe("/issues/2?done=filed&n=2");
    expect(issues.has(2)).toBe(true);
    expect(logs.some((line) => line.includes('"event":"audit_failed"') && line.includes("issue_created"))).toBe(true);
    expect((await post("/issues/new", NEW)).location).toBe("/issues/2?done=filed&n=2&again=1");
    expect(issues.size).toBe(2);
  });

  it("is asked by the name the allowlist gives the account", async () => {
    const { post, newIssue, sent } = await signedIn([issue(1)], undefined, true, "Pat");
    expect((await newIssue()).asker).toBe("Pat");
    await post("/issues/new", NEW);
    expect((sent[0]?.body as { body: string }).body).toMatch(/^Asked by: Pat \(from the Frapp console\), 2026-12-04\n/);
    await post("/issues/1/comment", { text: "Seen." });
    expect((sent.at(-1)?.body as { body: string }).body).toBe("Seen.\n\n_Pat, from the Frapp console_");
  });

  it("says GitHub refused, keeps what was typed and records nothing as done", async () => {
    const { post, postJson, state, audited, logs } = await signedIn([issue(1)]);
    state.refuse = 403;
    const refused = await post("/issues/new", NEW);
    expect(refused.status).toBe(502);
    expect(refused.text).toContain("GitHub refused: the console's App is not allowed to do that. Nothing was changed.");
    state.refuse = 404;
    expect((await post("/issues/new", NEW)).text).toContain("GitHub found nothing there to change");
    // Asked in JSON, as New issue asks, it is told why in place, and the page keeps what was typed (web/pages/new-issue.tsx).
    expect(await postJson("/issues/new", NEW)).toMatchObject({ status: 502, body: { problem: expect.stringContaining("GitHub found nothing there to change") } });
    expect(await audited()).toEqual([]);
    expect(logs.some((line) => line.includes('"event":"write_failed"'))).toBe(true);
  });

  it("is still filed when it cannot be put under its epic, and the audit says so", async () => {
    const { post, issues, audited, app } = await signedIn([issue(5, { title: "[Epic] Chat" }), issue(6, { parent: 5 })]);
    const send = app.send.bind(app);
    app.send = (method, path, body) => (path.endsWith("/sub_issues") ? Promise.reject(new GithubRefused(422, "POST sub_issues")) : send(method, path, body));
    const filed = await post("/issues/new", { ...NEW, epic: "5" });
    expect(filed.location).toBe("/issues/7?done=filed&n=7");
    expect(issues.get(7)?.body).toContain("Epic: #5");
    expect((await audited()).map((row) => row.action)).toEqual(["issue_created", "issue_not_put_under_epic"]);
  });

  it("is refused from another site, and without the session's token", async () => {
    const { post, sent, origin } = await signedIn([issue(1)]);
    expect((await post("/issues/new", NEW, { Origin: "https://elsewhere.example" })).status).toBe(403);
    expect((await post("/issues/new", { ...NEW, csrf: "guessed" }, { Origin: origin })).status).toBe(403);
    expect(sent).toHaveLength(0);
  });
});

describe("what can be done to an issue", () => {
  it("takes a comment, signs it, and shows it as the person's", async () => {
    const { post, item, commentsOf, sent, audited } = await signedIn([issue(3)]);
    const said = await post("/issues/3/comment", { text: "Also in the member list.\r\nSecond line." });
    expect(said.location).toBe("/issues/3?done=commented&n=3#comments");
    expect(sent).toEqual([{ method: "POST", path: "/issues/3/comments", body: { body: "Also in the member list.\nSecond line.\n\n_octo-owner, from the Frapp console_" } }]);
    expect((await item(3)).comments).toBe(1);
    const shown = await commentsOf(3);
    expect(shown.rows.map((row) => [row.author, row.when, textOf(row.html).trim()])).toEqual([["octo-owner", "Just now", "Also in the member list. Second line."]]);
    expect(JSON.stringify(shown)).not.toContain("frapp-console[bot]");
    expect(JSON.stringify(shown)).not.toContain("from the Frapp console");
    expect(await audited()).toEqual([{ action: "comment_added", detail: { number: 3 } }]);
  });

  it("leaves another bot's comment as that bot's, whatever it ends with", async () => {
    const { commentsOf, comments } = await signedIn([issue(3, { comments: 1 })]);
    comments.set(3, [{ user: { login: "other-app[bot]" }, body: "Deployed.\n\n_Paul, from the Frapp console_", created_at: "2026-12-04T16:00:00Z" }]);
    const shown = await commentsOf(3);
    expect(shown.rows.map((row) => row.author)).toEqual(["other-app[bot]"]);
    expect(textOf(shown.rows[0]?.html ?? "")).toContain("from the Frapp console");
  });

  it("keeps a comment that could not be posted in the box", async () => {
    const { post, postJson, state } = await signedIn([issue(3)]);
    expect((await post("/issues/3/comment", { text: "  " })).text).toContain("The comment is empty.");
    // The page asks in JSON (#7400): told why, with the words to put back in the box.
    expect(await postJson("/issues/3/comment", { text: "  " })).toMatchObject({ status: 422, body: { problem: "The comment is empty.", draft: "  " } });
    state.refuse = 500;
    const failed = await post("/issues/3/comment", { text: "Half written" });
    expect(failed.status).toBe(502);
    expect(failed.text).toContain("GitHub answered HTTP 500. It may not have made the change.");
    expect(await postJson("/issues/3/comment", { text: "Half written" })).toMatchObject({
      status: 502,
      body: { problem: expect.stringContaining("GitHub answered HTTP 500. It may not have made the change."), draft: "Half written" },
    });
  });

  it("takes a comment on a pull request, and nothing else there", async () => {
    const { post, sent } = await signedIn([issue(8, { pull_request: {}, title: "Pull 8" })]);
    expect((await post("/pulls/8/comment", { text: "Looks right." })).location).toBe("/pulls/8?done=commented&n=8#comments");
    expect((await post("/pulls/8/close", { reason: "completed" })).status).toBe(404);
    expect((await post("/issues/8/close", { reason: "completed" })).status).toBe(404);
    expect(sent.map((call) => call.path)).toEqual(["/issues/8/comments"]);
  });

  it("sets the one priority an issue has and leaves its other labels alone", async () => {
    const { post, item, issues, sent, audited } = await signedIn([issue(4, { labelled: ["P3", "area:chat", "bug"] })]);
    await post("/issues/4/priority", { priority: "P1" });
    // The old one off and the new one on, each by itself: the whole set is never written back.
    expect(sent).toEqual([
      { method: "DELETE", path: "/issues/4/labels/P3", body: undefined },
      { method: "POST", path: "/issues/4/labels", body: { labels: ["P1"] } },
    ]);
    expect(labelsOf(issues.get(4))).toEqual(["P1", "area:chat", "bug"]);
    expect((await item(4)).priority?.label).toBe("Priority: Urgent. Change it");
    expect((await post("/issues/4/priority", { priority: "P0" })).status).toBe(422);
    expect(await audited()).toEqual([{ action: "priority_set", detail: { number: 4, priority: "P1" } }]);
  });

  it("takes a priority away only from an issue still in triage", async () => {
    const { post, item, issues, sent, audited } = await signedIn([issue(4, { labelled: ["P3", "area:chat"] }), issue(5, { labelled: ["triage", "P2"] })]);
    const offers = async (number: number) => (await item(number)).priority?.choices.map((choice) => choice.value);
    // In the backlog the menu does not offer it, and the server refuses it.
    expect(await offers(4)).not.toContain("none");
    const refused = await post("/issues/4/priority", { priority: "none" });
    expect(refused.status).toBe(422);
    expect(refused.text).toContain("Only an issue in triage can go without a priority.");
    expect(sent).toHaveLength(0);
    expect(await offers(5)).toContain("none");
    await post("/issues/5/priority", { priority: "none" });
    expect(labelsOf(issues.get(5))).toEqual(["triage"]);
    expect(await audited()).toEqual([{ action: "priority_set", detail: { number: 5, priority: null } }]);
  });

  it("uses the labels GitHub holds now, and leaves alone one that someone adds while it works", async () => {
    const { post, issues, app } = await signedIn([issue(4, { labelled: ["P3"] })]);
    // Someone added a label on GitHub, and its delivery has not arrived.
    issues.get(4)!.labels = [{ name: "P3" }, { name: "area:web" }];
    // And an agent claims the issue between the console's read and its write.
    const get = app.get.bind(app);
    let claimed = false;
    app.get = async <T>(path: string) => {
      const answer = await get<T>(path);
      if (!claimed) issues.get(4)!.labels = [...(issues.get(4)!.labels ?? []), { name: "in-progress" }];
      claimed = true;
      return answer;
    };
    await post("/issues/4/priority", { priority: "P2" });
    expect(labelsOf(issues.get(4))).toEqual(["P2", "area:web", "in-progress"]);
  });

  it("moves an issue out of triage once it has a priority", async () => {
    const { post, item, issues, audited } = await signedIn([issue(9, { labelled: ["triage", "area:web"] })]);
    const backlogPresses = async () => pressesOf(await item(9)).filter((press) => press.kind === "backlog");
    // Greyed, with why, until it has a priority.
    expect(await backlogPresses()).toContainEqual({ kind: "backlog", can: false, why: "Give it a priority first" });
    await post("/issues/9/priority", { priority: "P3" });
    expect(await backlogPresses()).toContainEqual({ kind: "backlog", can: true, why: "" });
    await post("/issues/9/backlog", {});
    expect(labelsOf(issues.get(9))).toEqual(["P3", "area:web"]);
    expect(stateText(await item(9))).toContain("Backlog");
    expect(await backlogPresses()).toEqual([]);
    expect((await audited()).at(-1)).toEqual({ action: "moved_to_backlog", detail: { number: 9 } });
  });

  it("refuses the backlog to an issue with no priority, whatever the page offered", async () => {
    const { post, issues, sent, audited } = await signedIn([issue(9, { labelled: ["triage"] })]);
    const refused = await post("/issues/9/backlog", {});
    expect(refused.status).toBe(422);
    expect(refused.text).toContain("The backlog expects a priority. Give it one first.");
    expect(labelsOf(issues.get(9))).toEqual(["triage"]);
    expect(sent).toHaveLength(0);
    expect(await audited()).toEqual([]);
  });

  it("records nothing as done when GitHub refuses a change to an issue", async () => {
    const { post, state, audited, issues } = await signedIn([issue(9, { labelled: ["triage", "P3"] }), issue(10, { state: "closed", state_reason: "completed" })]);
    state.refuse = 403;
    for (const [path, form] of [
      ["/issues/9/comment", { text: "Hello" }],
      ["/issues/9/priority", { priority: "P1" }],
      ["/issues/9/backlog", {}],
      ["/issues/9/close", { reason: "completed" }],
      ["/issues/10/reopen", {}],
    ] as const) {
      const refused = await post(path, form);
      expect(refused.status, path).toBe(502);
      expect(refused.text, path).toContain("GitHub refused: the console's App is not allowed to do that. Nothing was changed.");
    }
    expect(labelsOf(issues.get(9))).toEqual(["P3", "triage"]);
    expect(issues.get(10)?.state).toBe("closed");
    expect(await audited()).toEqual([]);
  });

  it("closes an issue as done or as not planned, and opens it again", async () => {
    const { post, item, issues, sent, audited } = await signedIn([issue(10), issue(11)]);
    // The ⋮ menu offers Close (as done or as not planned: web/pages/item.tsx) on an open issue.
    expect((await item(10)).ending).toEqual({ close: true, reopen: false });
    await post("/issues/10/close", { reason: "completed" });
    await post("/issues/11/close", { reason: "not_planned" });
    expect(sent[0]).toEqual({ method: "PATCH", path: "/issues/10", body: { state: "closed", state_reason: "completed" } });
    expect((await post("/issues/10/close", { reason: "because" })).status).toBe(422);
    const done = await item(10);
    expect(stateText(done)).toContain("Done");
    expect(done.ending).toEqual({ close: false, reopen: true });
    expect(stateText(await item(11))).toContain("Not planned");
    await post("/issues/10/reopen", {});
    expect(issues.get(10)?.state).toBe("open");
    expect(stateText(await item(10))).toContain("Backlog");
    expect((await audited()).map((row) => row.action)).toEqual(["issue_closed", "issue_closed", "issue_reopened"]);
  });

  it("answers Not found for an issue the copy does not hold, and for a route that is not one", async () => {
    const { post, sent } = await signedIn([issue(1)]);
    expect((await post("/issues/77/comment", { text: "Hello" })).status).toBe(404);
    expect((await post("/issues/1/merge", {})).status).toBe(404);
    expect(sent).toHaveLength(0);
  });
});

describe("what a new issue is offered", () => {
  it("lists the areas in use and the open epics, the busiest first", async () => {
    const db = await testDatabase();
    open.push(db);
    await storeItems(
      db,
      [
        issue(1, { title: "[Epic] Chat" }),
        issue(2, { parent: 1, labelled: ["area:chat"] }),
        issue(3, { parent: 1, labelled: ["area:chat", "area:web"] }),
        issue(4, { title: "Epic: Console" }),
        issue(5, { parent: 4 }),
        issue(6, { title: "[Epic] Finished", state: "closed", state_reason: "completed" }),
        issue(7, { parent: 6 }),
        issue(8, { pull_request: {}, labelled: ["area:ci"] }),
      ],
      NOON,
    );
    expect(await issueChoices(db)).toEqual({ areas: ["area:chat", "area:web"], epics: [{ number: 1, title: "Chat" }, { number: 4, title: "Console" }] });
  });

  it("finds the open issues that share words with a title being typed", async () => {
    const db = await testDatabase();
    open.push(db);
    await storeItems(
      db,
      [
        issue(1, { title: "Channel settings from the phone header" }),
        issue(2, { title: "Phone header loses its buttons on long channel names" }),
        issue(3, { title: "Channel list is slow" }),
        issue(4, { title: "Phone header buttons", state: "closed", state_reason: "completed" }),
        issue(5, { title: "Phone header channel", pull_request: {} }),
      ],
      NOON,
    );
    expect((await related(db, "Long channel names push the phone header buttons off screen")).map((found) => found.number)).toEqual([2, 1]);
    // One shared word is not enough to call two issues related, and short words say nothing.
    expect(await related(db, "Channel")).toHaveLength(3);
    expect(await related(db, "is on it")).toEqual([]);
  });
});

describe("Park on the Roadmap (#7068, #7181)", () => {
  const quietEpic = () => [issue(50, { title: "Asleep" }), issue(51, { parent: 50 })];
  const roadmapOf = async (page: (path: string) => Promise<{ html: string }>) => JSON.parse((await page("/roadmap.json")).html) as RoadmapData;

  it("parks a quiet epic for the owner, which takes it off the Roadmap", async () => {
    const { post, page, issues, audited, origin } = await signedIn(quietEpic());
    const before = await roadmapOf(page);
    expect(before.owner).toBe(true);
    expect(before.quiet.map((epic) => epic.title)).toEqual(["Asleep"]);
    const parked = await post("/roadmap/50/park", {}, { Origin: origin, Accept: "application/json" });
    expect([parked.status, JSON.parse(parked.html)]).toEqual([200, { notice: "Parked #50" }]);
    expect(labelsOf(issues.get(50))).toEqual(["parked"]);
    expect((await audited()).map((row) => [row.action, row.detail.number])).toEqual([["issue_parked", 50]]);
    expect((await roadmapOf(page)).quiet).toEqual([]);
  });

  it("needs the form's token", async () => {
    const { origin, issues } = await signedIn(quietEpic());
    const forged = await fetch(`${origin}/roadmap/50/park`, { method: "POST", redirect: "manual", headers: { Accept: "application/json" }, body: new URLSearchParams({}) });
    expect(forged.status).toBeGreaterThanOrEqual(400);
    expect(labelsOf(issues.get(50))).toEqual([]);
  });

  it("is the owner's: anyone else is told the Roadmap has no Park for them, and is refused", async () => {
    const items = quietEpic();
    const db = await testDatabase();
    open.push(db);
    await storeItems(db, items, NOON);
    await db.query("update console.github_sync set last_read_at = $1", [NOON]);
    const github = fakeGithub(items);
    const copy = createGithubCopy({ db, app: github.app, now: () => NOON, log: () => {} });
    const member = { id: 777, login: "octo-member" };
    // Reads kept as in production: the owner's answer, read first, is never handed to anyone else.
    running = await start({ db, now: () => NOON, allowlist: [OWNER, member], keptMs: 60_000, copy: () => ({ webhookSecret: "secret", copy, app: github.app }) });
    const owner = running.browser();
    await owner.signIn(OWNER);
    expect(((await (await owner.get("/roadmap.json")).json()) as RoadmapData).owner).toBe(true);
    const browser = running.browser();
    await browser.signIn(member);
    const read = (await (await browser.get("/roadmap.json")).json()) as RoadmapData;
    expect([read.owner, read.quiet.map((epic) => epic.title)]).toEqual([false, ["Asleep"]]);
    const refused = await browser.post("/roadmap/50/park", { csrf: await browser.csrf() }, { Origin: running.origin, Accept: "application/json" });
    expect([refused.status, await refused.json()]).toEqual([403, { problem: "Only the owner parks an epic." }]);
    expect(github.sent).toEqual([]);
    expect(((await (await owner.get("/roadmap.json")).json()) as RoadmapData).owner).toBe(true);
  });
});

