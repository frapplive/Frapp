import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { GithubRefused, type GithubApp, type Granted } from "./github-app.js";
import { createGithubCopy, storeItems, type GithubIssue } from "./github-copy.js";
import { OWNER, start, testDatabase, textOf, type Running } from "./testing/harness.js";
import { issueChoices, related } from "./work.js";

const NOON = new Date("2026-12-04T17:00:00Z");

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

type Stored = GithubIssue & { id: number };

function issue(number: number, over: Partial<GithubIssue> & { labelled?: string[]; parent?: number } = {}): Stored {
  const { labelled = [], parent, ...rest } = over;
  return {
    id: 1000 + number,
    number,
    title: `Issue ${number}`,
    state: "open",
    user: { login: "octo-author" },
    assignees: [],
    labels: labelled.map((name) => ({ name, color: "ededed" })),
    comments: 0,
    body: "",
    created_at: "2026-11-01T12:00:00Z",
    updated_at: "2026-12-04T16:00:00Z",
    ...(parent ? { parent_issue_url: `https://api.github.com/repos/frapplive/Frapp/issues/${parent}` } : {}),
    ...rest,
  };
}

const labelsOf = (stored: GithubIssue | undefined) => (stored?.labels ?? []).map((label) => (typeof label === "string" ? label : label.name)).sort();

/** GitHub as the App sees it, in memory: it takes the writes the console makes and answers the reads that follow. */
function fakeGithub(items: Stored[], granted: Granted | null = { issues: "write", pull_requests: "read" }) {
  const issues = new Map(items.map((item) => [item.number, structuredClone(item)]));
  const comments = new Map<number, { user: { login: string }; body: string; created_at: string }[]>();
  const sent: { method: string; path: string; body: unknown }[] = [];
  /** `refuse` answers every write with that status; `hold` keeps New issue waiting until it is called, the way a slow GitHub would. */
  const state: { refuse: number | null; hold: Promise<void> | null } = { refuse: null, hold: null };
  const stamp = "2026-12-04T17:00:01Z";
  const app: GithubApp = {
    get<T>(path: string) {
      const reply = (body: unknown) => Promise.resolve({ status: 200, body: body as T, remaining: 4000, resetAt: null });
      const list = /^\/issues\/(\d+)\/comments/.exec(path);
      if (list) return reply(comments.get(Number(list[1])) ?? []);
      const one = /^\/issues\/(\d+)$/.exec(path);
      const found = one ? issues.get(Number(one[1])) : undefined;
      return found ? reply(structuredClone(found)) : Promise.reject(new GithubRefused(404, `GET ${path}`));
    },
    async send<T>(method: "POST" | "PATCH" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
      if (state.refuse) throw new GithubRefused(state.refuse, `${method} ${path}`);
      sent.push({ method, path, body });
      if (state.hold && path === "/issues") await state.hold;
      const given = (body ?? {}) as { title?: string; body?: string; labels?: string[]; state?: string; state_reason?: string; sub_issue_id?: number };
      if (method === "POST" && path === "/issues") {
        const number = Math.max(0, ...issues.keys()) + 1;
        const made = issue(number, { title: given.title ?? "", body: given.body ?? "", labelled: given.labels ?? [], user: { login: "frapp-console[bot]" }, created_at: stamp, updated_at: stamp });
        issues.set(number, made);
        return Promise.resolve(structuredClone(made) as T);
      }
      const under = /^\/issues\/(\d+)\/sub_issues$/.exec(path);
      if (under) {
        const child = [...issues.values()].find((candidate) => candidate.id === given.sub_issue_id);
        if (!child) return Promise.reject(new GithubRefused(404, `${method} ${path}`));
        child.parent_issue_url = `https://api.github.com/repos/frapplive/Frapp/issues/${under[1]}`;
        return Promise.resolve({} as T);
      }
      const said = /^\/issues\/(\d+)\/comments$/.exec(path);
      const edited = /^\/issues\/(\d+)$/.exec(path);
      const labelled = /^\/issues\/(\d+)\/labels(?:\/(.+))?$/.exec(path);
      const target = issues.get(Number((said ?? edited ?? labelled)?.[1]));
      if (!target) return Promise.reject(new GithubRefused(404, `${method} ${path}`));
      target.updated_at = stamp;
      if (said) {
        comments.set(target.number, [...(comments.get(target.number) ?? []), { user: { login: "frapp-console[bot]" }, body: given.body ?? "", created_at: stamp }]);
        target.comments = (target.comments ?? 0) + 1;
        return Promise.resolve({} as T);
      }
      if (labelled) {
        // One label on, or one label off, the way GitHub's own two addresses for it work.
        const has = labelsOf(target);
        const name = labelled[2] === undefined ? null : decodeURIComponent(labelled[2]);
        if (method === "DELETE" && name !== null) {
          if (!has.includes(name)) return Promise.reject(new GithubRefused(404, `${method} ${path}`));
          target.labels = has.filter((label) => label !== name).map((label) => ({ name: label, color: "ededed" }));
        } else if (method === "POST" && name === null) {
          target.labels = [...new Set([...has, ...(given.labels ?? [])])].map((label) => ({ name: label, color: "ededed" }));
        } else return Promise.reject(new GithubRefused(404, `${method} ${path}`));
        return Promise.resolve(structuredClone(target.labels) as T);
      }
      // The whole set is never written back: a label someone else changed meanwhile would be undone.
      if (given.labels) return Promise.reject(new GithubRefused(422, `${method} ${path} with every label`));
      if (given.state) {
        target.state = given.state;
        target.state_reason = given.state_reason ?? (given.state === "open" ? "reopened" : null);
        target.closed_at = given.state === "closed" ? stamp : null;
      }
      return Promise.resolve(structuredClone(target) as T);
    },
    allowed: () => Promise.resolve(granted),
    login: () => "frapp-console[bot]",
  };
  return { app, issues, comments, sent, state };
}

/** A signed-in browser on a console whose copy holds these items and whose App can write (or is granted what `granted` says). */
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
  const csrf = /name="csrf" value="([^"]+)"/.exec((await page("/work")).html)?.[1] ?? "";
  const post = async (path: string, form: Record<string, string>, headers?: Record<string, string>) => {
    const response = await browser.post(path, { csrf, ...form }, headers);
    const html = await response.text();
    return { status: response.status, html, text: textOf(html), location: response.headers.get("location") };
  };
  const audited = async () =>
    (await db.query<{ action: string; detail: Record<string, unknown> }>("select action, detail from console.audit_log where action not in ('sign_in') order by id")).rows;
  return { db, page, post, audited, logs: running.logs, origin: running.origin, ...github };
}

const NEW = { title: "Long channel names push the header buttons off screen", text: "On a narrow phone the buttons leave the screen.", where: "backlog", priority: "P2", area: "", kind: "bug", epic: "" };

describe("whether the console may write", () => {
  it("offers New issue when GitHub granted the App write on issues", async () => {
    const { page } = await signedIn([issue(1)]);
    expect((await page("/work")).html).toContain('<a class="btn gh sm" href="/work/new">');
    const form = await page("/work/new");
    expect(form.status).toBe(200);
    expect(form.html).toContain('role="dialog"');
    // What is behind the dialog takes no click and no key.
    expect(form.html).toContain('<main class="pane" inert>');
  });

  it("greys New issue and says why when the App only reads, and has no form to post", async () => {
    const { page, sent } = await signedIn([issue(1, { labelled: ["triage"] })], { issues: "read" });
    const work = await page("/work");
    expect(work.html).toContain('aria-disabled="true" title="The console&#39;s GitHub App can read issues but not write them"');
    expect(work.html).not.toContain('href="/work/new"');
    expect((await page("/work/new")).location).toBe("/work");
    const one = await page("/work/issues/1");
    expect(one.html).not.toContain("<textarea");
    expect(one.html).not.toContain("Move to Backlog");
    expect(sent).toHaveLength(0);
  });

  it("says the same when the console is not connected, and refuses a write outright", async () => {
    const { page, post } = await signedIn([issue(1)], undefined, false);
    expect((await page("/work")).html).toContain('title="The console is not connected to GitHub"');
    const refused = await post("/work/new", NEW);
    expect(refused.status).toBe(403);
    expect(refused.text).toContain("not connected to GitHub");
  });

  it("holds one view briefly, and none after it, while GitHub has not said what the App may do", async () => {
    const { page, app } = await signedIn([issue(1)]);
    // GitHub is asked and never answers.
    app.allowed = () => new Promise(() => {});
    expect((await page("/health")).text).toContain("GitHub App");
    const started = Date.now();
    const work = await page("/work");
    expect(work.html).toContain('title="GitHub has not said what the console may do"');
    expect((await page("/work/issues/1")).status).toBe(200);
    expect((await page("/health")).status).toBe(200);
    // The first view waited its second and a half; these three did not wait at all.
    expect(Date.now() - started).toBeLessThan(1_000);
  });

  it("shows on Health what GitHub granted", async () => {
    const write = await signedIn([issue(1)]);
    expect((await write.page("/health")).text).toContain("GitHub App Reads the repository, writes issues");
    await running?.stop();
    const read = await signedIn([issue(1)], { issues: "read" });
    expect((await read.page("/health")).text).toContain("GitHub App Reads the repository. Not allowed to write issues");
  });
});

describe("a new issue", () => {
  it("is filed with its labels and its asker, put under its epic, and is in the copy at once", async () => {
    const { post, page, sent, issues, audited } = await signedIn([issue(5, { title: "[Epic] Chat" }), issue(6, { parent: 5, labelled: ["area:chat"] })]);
    const filed = await post("/work/new", { ...NEW, area: "area:chat", epic: "5" });
    expect(filed.status).toBe(303);
    expect(filed.location).toBe("/work/issues/7");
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
    const made = await page("/work/issues/7");
    expect(made.status).toBe(200);
    expect(made.text).toContain(NEW.title);
    expect(made.text).toContain("Epic Chat");
    expect(made.text).toContain("Backlog");
    // The audit row names the number and never what was written.
    expect(await audited()).toEqual([{ action: "issue_created", detail: { number: 7, epic: 5 } }]);
  });

  it("goes to triage when asked to, with nothing but its title", async () => {
    const { post, sent } = await signedIn([issue(1)]);
    await post("/work/new", { title: "  Something is off  ", text: "", where: "triage", priority: "", area: "", kind: "", epic: "" });
    expect(sent).toEqual([{ method: "POST", path: "/issues", body: { title: "Something is off", body: "Asked by: octo-owner (from the Frapp console), 2026-12-04\n", labels: ["triage"] } }]);
  });

  it("comes back with what was typed when it cannot be sent, and sends nothing", async () => {
    const { post, sent, audited } = await signedIn([
      issue(1),
      issue(2, { state: "closed", state_reason: "completed", closed_at: "2026-12-01T12:00:00Z" }),
      issue(3, { pull_request: {}, title: "Pull 3" }),
    ]);
    const empty = await post("/work/new", { ...NEW, title: "   " });
    expect(empty.status).toBe(422);
    expect(empty.text).toContain("The title is empty.");
    expect(empty.html).toContain("On a narrow phone the buttons leave the screen.</textarea>");
    expect(empty.html).toContain('<option value="P2" selected>');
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
      const refused = await post("/work/new", { ...NEW, ...change });
      expect(refused.status).toBe(422);
      expect(refused.text).toContain(says);
    }
    expect(sent).toHaveLength(0);
    expect(await audited()).toEqual([]);
  });

  it("is filed once when the button is pressed twice", async () => {
    const { post, sent } = await signedIn([issue(1)]);
    const first = await post("/work/new", NEW);
    const second = await post("/work/new", NEW);
    expect(second.location).toBe(first.location);
    expect(sent.filter((call) => call.path === "/issues")).toHaveLength(1);
  });

  it("is filed once when the second press arrives while GitHub is still answering the first", async () => {
    const { post, sent, state } = await signedIn([issue(1)]);
    let answer = () => {};
    state.hold = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const first = post("/work/new", NEW);
    // The first press is with GitHub and has no number yet.
    await expect.poll(() => sent.length).toBe(1);
    const second = post("/work/new", NEW);
    await new Promise((resolve) => setTimeout(resolve, 50));
    answer();
    expect((await first).location).toBe("/work/issues/2");
    expect((await second).location).toBe("/work/issues/2");
    expect(sent.filter((call) => call.path === "/issues")).toHaveLength(1);
  });

  it("lands on the issue GitHub made even when the console could not record that it did", async () => {
    const { post, db, issues, logs } = await signedIn([issue(1)]);
    // The audit log cannot be written: the issue is on GitHub all the same, and saying "it may not have worked" would get it filed twice.
    await db.query("alter table console.audit_log rename to audit_log_away");
    const filed = await post("/work/new", NEW);
    expect(filed.location).toBe("/work/issues/2");
    expect(issues.has(2)).toBe(true);
    expect(logs.some((line) => line.includes('"event":"audit_failed"') && line.includes("issue_created"))).toBe(true);
    expect((await post("/work/new", NEW)).location).toBe("/work/issues/2");
    expect(issues.size).toBe(2);
  });

  it("is asked by the name the allowlist gives the account", async () => {
    const { post, page, sent } = await signedIn([issue(1)], undefined, true, "Pat");
    expect((await page("/work/new")).text).toContain("Asked by P Pat");
    await post("/work/new", NEW);
    expect((sent[0]?.body as { body: string }).body).toMatch(/^Asked by: Pat \(from the Frapp console\), 2026-12-04\n/);
    await post("/work/issues/1/comment", { text: "Seen." });
    expect((sent.at(-1)?.body as { body: string }).body).toBe("Seen.\n\n_Pat, from the Frapp console_");
  });

  it("says GitHub refused, keeps what was typed and records nothing as done", async () => {
    const { post, state, audited, logs } = await signedIn([issue(1)]);
    state.refuse = 403;
    const refused = await post("/work/new", NEW);
    expect(refused.status).toBe(502);
    expect(refused.text).toContain("GitHub refused: the console's App is not allowed to do that. Nothing was changed.");
    state.refuse = 404;
    expect((await post("/work/new", NEW)).text).toContain("GitHub found nothing there to change");
    expect(refused.html).toContain(`value="${NEW.title}"`);
    expect(await audited()).toEqual([]);
    expect(logs.some((line) => line.includes('"event":"write_failed"'))).toBe(true);
  });

  it("is still filed when it cannot be put under its epic, and the audit says so", async () => {
    const { post, issues, audited, app } = await signedIn([issue(5, { title: "[Epic] Chat" }), issue(6, { parent: 5 })]);
    const send = app.send.bind(app);
    app.send = (method, path, body) => (path.endsWith("/sub_issues") ? Promise.reject(new GithubRefused(422, "POST sub_issues")) : send(method, path, body));
    const filed = await post("/work/new", { ...NEW, epic: "5" });
    expect(filed.location).toBe("/work/issues/7");
    expect(issues.get(7)?.body).toContain("Epic: #5");
    expect((await audited()).map((row) => row.action)).toEqual(["issue_created", "issue_not_put_under_epic"]);
  });

  it("is refused from another site, and without the session's token", async () => {
    const { post, sent, origin } = await signedIn([issue(1)]);
    expect((await post("/work/new", NEW, { Origin: "https://elsewhere.example" })).status).toBe(403);
    expect((await post("/work/new", { ...NEW, csrf: "guessed" }, { Origin: origin })).status).toBe(403);
    expect(sent).toHaveLength(0);
  });
});

describe("what can be done to an issue", () => {
  it("takes a comment, signs it, and shows it as the person's", async () => {
    const { post, page, sent, audited } = await signedIn([issue(3)]);
    const said = await post("/work/issues/3/comment", { text: "Also in the member list.\r\nSecond line." });
    expect(said.location).toBe("/work/issues/3#comments");
    expect(sent).toEqual([{ method: "POST", path: "/issues/3/comments", body: { body: "Also in the member list.\nSecond line.\n\n_octo-owner, from the Frapp console_" } }]);
    const shown = await page("/work/issues/3");
    expect(shown.text).toContain("Comments 1");
    expect(shown.text).toContain("octo-owner Just now Also in the member list.");
    expect(shown.text).not.toContain("frapp-console[bot]");
    expect(shown.text).not.toContain("from the Frapp console");
    expect(await audited()).toEqual([{ action: "comment_added", detail: { number: 3 } }]);
  });

  it("leaves another bot's comment as that bot's, whatever it ends with", async () => {
    const { page, comments } = await signedIn([issue(3, { comments: 1 })]);
    comments.set(3, [{ user: { login: "other-app[bot]" }, body: "Deployed.\n\n_Paul, from the Frapp console_", created_at: "2026-12-04T16:00:00Z" }]);
    const shown = await page("/work/issues/3");
    expect(shown.text).toContain("other-app[bot]");
    expect(shown.text).toContain("from the Frapp console");
  });

  it("keeps a comment that could not be posted in the box", async () => {
    const { post, state } = await signedIn([issue(3)]);
    expect((await post("/work/issues/3/comment", { text: "  " })).text).toContain("The comment is empty.");
    state.refuse = 500;
    const failed = await post("/work/issues/3/comment", { text: "Half written" });
    expect(failed.status).toBe(502);
    expect(failed.text).toContain("GitHub answered HTTP 500. It may not have made the change.");
    expect(failed.html).toContain(">Half written</textarea>");
  });

  it("takes a comment on a pull request, and nothing else there", async () => {
    const { post, sent } = await signedIn([issue(8, { pull_request: {}, title: "Pull 8" })]);
    expect((await post("/work/pulls/8/comment", { text: "Looks right." })).location).toBe("/work/pulls/8#comments");
    expect((await post("/work/pulls/8/close", { reason: "completed" })).status).toBe(404);
    expect((await post("/work/issues/8/close", { reason: "completed" })).status).toBe(404);
    expect(sent.map((call) => call.path)).toEqual(["/issues/8/comments"]);
  });

  it("sets the one priority an issue has and leaves its other labels alone", async () => {
    const { post, page, issues, sent, audited } = await signedIn([issue(4, { labelled: ["P3", "area:chat", "bug"] })]);
    await post("/work/issues/4/priority", { priority: "P1" });
    // The old one off and the new one on, each by itself: the whole set is never written back.
    expect(sent).toEqual([
      { method: "DELETE", path: "/issues/4/labels/P3", body: undefined },
      { method: "POST", path: "/issues/4/labels", body: { labels: ["P1"] } },
    ]);
    expect(labelsOf(issues.get(4))).toEqual(["P1", "area:chat", "bug"]);
    const shown = await page("/work/issues/4");
    expect(shown.html).toContain('aria-label="Priority: Urgent. Change it"');
    expect((await post("/work/issues/4/priority", { priority: "P0" })).status).toBe(422);
    expect(await audited()).toEqual([{ action: "priority_set", detail: { number: 4, priority: "P1" } }]);
  });

  it("takes a priority away only from an issue still in triage", async () => {
    const { post, page, issues, sent, audited } = await signedIn([issue(4, { labelled: ["P3", "area:chat"] }), issue(5, { labelled: ["triage", "P2"] })]);
    // In the backlog the menu does not offer it, and the server refuses it.
    expect((await page("/work/issues/4")).html).not.toContain('name="priority" value="none"');
    const refused = await post("/work/issues/4/priority", { priority: "none" });
    expect(refused.status).toBe(422);
    expect(refused.text).toContain("Only an issue in triage can go without a priority.");
    expect(sent).toHaveLength(0);
    expect((await page("/work/issues/5")).html).toContain('name="priority" value="none"');
    await post("/work/issues/5/priority", { priority: "none" });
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
    await post("/work/issues/4/priority", { priority: "P2" });
    expect(labelsOf(issues.get(4))).toEqual(["P2", "area:web", "in-progress"]);
  });

  it("moves an issue out of triage once it has a priority", async () => {
    const { post, page, issues, audited } = await signedIn([issue(9, { labelled: ["triage", "area:web"] })]);
    const waiting = await page("/work/issues/9");
    expect(waiting.html).toContain('aria-disabled="true" title="Give it a priority first">Move to Backlog');
    await post("/work/issues/9/priority", { priority: "P3" });
    expect((await page("/work/issues/9")).html).toContain('action="/work/issues/9/backlog"');
    await post("/work/issues/9/backlog", {});
    expect(labelsOf(issues.get(9))).toEqual(["P3", "area:web"]);
    const moved = await page("/work/issues/9");
    expect(moved.text).toContain("Backlog");
    expect(moved.html).not.toContain("Move to Backlog");
    expect((await audited()).at(-1)).toEqual({ action: "moved_to_backlog", detail: { number: 9 } });
  });

  it("refuses the backlog to an issue with no priority, whatever the page offered", async () => {
    const { post, issues, sent, audited } = await signedIn([issue(9, { labelled: ["triage"] })]);
    const refused = await post("/work/issues/9/backlog", {});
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
      ["/work/issues/9/comment", { text: "Hello" }],
      ["/work/issues/9/priority", { priority: "P1" }],
      ["/work/issues/9/backlog", {}],
      ["/work/issues/9/close", { reason: "completed" }],
      ["/work/issues/10/reopen", {}],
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
    const { post, page, issues, sent, audited } = await signedIn([issue(10), issue(11)]);
    expect((await page("/work/issues/10")).html).toContain('name="reason" value="not_planned">Close as not planned');
    await post("/work/issues/10/close", { reason: "completed" });
    await post("/work/issues/11/close", { reason: "not_planned" });
    expect(sent[0]).toEqual({ method: "PATCH", path: "/issues/10", body: { state: "closed", state_reason: "completed" } });
    expect((await post("/work/issues/10/close", { reason: "because" })).status).toBe(422);
    const done = await page("/work/issues/10");
    expect(done.text).toContain("Done");
    expect(done.html).toContain('action="/work/issues/10/reopen"');
    expect(done.html).not.toContain("Close as done");
    expect((await page("/work/issues/11")).text).toContain("Not planned");
    await post("/work/issues/10/reopen", {});
    expect(issues.get(10)?.state).toBe("open");
    expect((await page("/work/issues/10")).text).toContain("Backlog");
    expect((await audited()).map((row) => row.action)).toEqual(["issue_closed", "issue_closed", "issue_reopened"]);
  });

  it("answers Not found for an issue the copy does not hold, and for a route that is not one", async () => {
    const { post, sent } = await signedIn([issue(1)]);
    expect((await post("/work/issues/77/comment", { text: "Hello" })).status).toBe(404);
    expect((await post("/work/issues/1/merge", {})).status).toBe(404);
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
