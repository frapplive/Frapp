import { afterEach, describe, expect, it } from "vitest";

import { closeIncluded, mergesToSweep, SWEEP_WITHIN_HOURS } from "./close-included.js";
import type { Db } from "./db.js";
import { createActs } from "./github-act.js";
import { storeItems } from "./github-copy.js";
import { fakeGithub, issue, SHA, type Stored } from "./testing/fake-github.js";
import { testDatabase } from "./testing/harness.js";

/**
 * A merge closes the pull requests it already included (#6923 step 1): a
 * chain's links once its top merged, and nothing a single commit ahead.
 */

const NOON = new Date("2026-12-05T17:00:00Z");
const hoursAgo = (hours: number) => new Date(NOON.getTime() - hours * 3_600_000).toISOString();

const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});

const pull = (number: number, over: Parameters<typeof issue>[1] = {}) => issue(number, { title: `Pull ${number}`, pull_request: { merged_at: null }, ...over });
const merged = (number: number, body: string, hours = 1) => pull(number, { body, state: "closed", closed_at: hoursAgo(hours), pull_request: { merged_at: hoursAgo(hours) } });

/**
 * #30 merged, its head `f`. On main: #26 and #27 are links it holds, #28 is
 * one commit ahead of it, #25 is on another base though the copy has not
 * read it yet, and #29 is on another base the copy knows. #1 is the issue #30
 * fixes, still in review: this pass never closes an issue.
 */
async function chain() {
  const items: Stored[] = [
    issue(1, { labelled: ["in-review"] }),
    pull(25),
    pull(26, { body: "Stacked on #24" }),
    pull(27, { body: "Stacked on #26" }),
    pull(28),
    pull(29),
    merged(30, "Fixes #1\n\nStacked on #27"),
  ];
  const db = await testDatabase();
  open.push(db);
  await storeItems(db, items, NOON);
  const known = (number: number, sha: string, base: string) =>
    db.query("insert into console.github_pulls (number, head_sha, head_ref, base_ref, mergeable_state, item_updated_at, read_at) values ($1, $2, $3, $4, 'dirty', $5, $5)", [
      number,
      sha,
      `claude/${number}`,
      base,
      NOON,
    ]);
  for (const [number, letter] of [
    [26, "a"],
    [27, "b"],
    [28, "c"],
  ] as const)
    await known(number, SHA(letter), "main");
  await known(29, SHA("e"), "claude/below");
  const github = fakeGithub(items);
  github.pulls.set(25, { head: SHA("d"), base: "claude/below" });
  github.pulls.set(26, { head: SHA("a"), base: "main" });
  github.pulls.set(27, { head: SHA("b"), base: "main" });
  github.pulls.set(28, { head: SHA("c"), base: "main" });
  github.pulls.set(29, { head: SHA("e"), base: "claude/below" });
  github.pulls.set(30, { head: SHA("f"), base: "main" });
  github.compares.set(`${SHA("a")}...${SHA("f")}`, { status: "ahead", ahead_by: 2, behind_by: 0 });
  github.compares.set(`${SHA("b")}...${SHA("f")}`, { status: "ahead", ahead_by: 1, behind_by: 0 });
  github.compares.set(`${SHA("c")}...${SHA("f")}`, { status: "diverged", ahead_by: 3, behind_by: 1 });
  // What #26 and #27 have of their own beyond main.
  github.compares.set(`main...${SHA("a")}`, { status: "ahead", ahead_by: 3, behind_by: 0 });
  github.compares.set(`main...${SHA("b")}`, { status: "ahead", ahead_by: 5, behind_by: 0 });
  const acts = createActs({ db, app: github.app, now: () => NOON });
  const lines: string[] = [];
  const pass = () => closeIncluded({ db, app: github.app, acts, now: NOON, log: (line) => lines.push(line) });
  const swept = async () => (await db.query<{ pull: number; closed: number[] }>("select pull, closed from console.included_sweeps order by pull")).rows;
  return { db, github, acts, pass, swept, lines };
}

describe("closing what a merge included", () => {
  it("closes each open pull request the merged head holds, once, with one comment naming the merge", async () => {
    const { github, pass, swept } = await chain();
    expect(await pass()).toEqual([{ merged: 30, closed: [27, 26] }]);
    for (const number of [26, 27]) {
      expect([github.issues.get(number)?.state, github.issues.get(number)?.state_reason]).toEqual(["closed", null]);
      expect(github.comments.get(number)?.map((comment) => comment.body)).toEqual([
        "Included in #30, which merged into `main`: its head held every commit here, so this pull request is closed.\n\n_The Frapp console, by itself_",
      ]);
    }
    expect(await swept()).toEqual([{ pull: 30, closed: [27, 26] }]);
  });

  it("leaves open one a commit ahead, and never compares one on another base", async () => {
    const { github, pass } = await chain();
    await pass();
    expect(github.issues.get(28)?.state).toBe("open");
    expect(github.comments.get(28)).toBeUndefined();
    // #29 is known to be elsewhere and never read; #25 is read, found elsewhere, and never compared.
    expect(github.read.filter((path) => path.startsWith("/pulls/29"))).toEqual([]);
    expect(github.read.filter((path) => path.startsWith("/compare/"))).toEqual([
      `/compare/${SHA("c")}...${SHA("f")}?per_page=1`,
      `/compare/${SHA("b")}...${SHA("f")}?per_page=1`,
      `/compare/main...${SHA("b")}?per_page=1`,
      `/compare/${SHA("a")}...${SHA("f")}?per_page=1`,
      `/compare/main...${SHA("a")}?per_page=1`,
    ]);
    for (const number of [25, 29]) expect(github.issues.get(number)?.state).toBe("open");
  });

  it("closes first and says it after, deletes no branch, and closes no issue", async () => {
    const { github, pass } = await chain();
    await pass();
    expect(github.sent.map((write) => `${write.method} ${write.path}`)).toEqual(["PATCH /issues/27", "POST /issues/27/comments", "PATCH /issues/26", "POST /issues/26/comments"]);
    expect(github.issues.get(1)?.state).toBe("open");
  });

  it("does nothing on a second delivery or pass", async () => {
    const { github, acts, pass } = await chain();
    await pass();
    const writes = github.sent.length;
    expect(await pass()).toEqual([]);
    expect(await acts.closeIncluded(26, 30, SHA("a"), "main")).toBe(false);
    expect(github.sent).toHaveLength(writes);
    expect(github.comments.get(26)).toHaveLength(1);
  });

  it("leaves open one whose head moved between the compare and the close", async () => {
    const { github, acts } = await chain();
    github.pulls.set(26, { head: SHA("9"), base: "main" });
    expect(await acts.closeIncluded(26, 30, SHA("a"), "main")).toBe(false);
    expect(github.issues.get(26)?.state).toBe("open");
    expect(github.sent).toEqual([]);
  });

  it("finishes a sweep GitHub did not answer on the next pass, and records none until then", async () => {
    const { github, pass, swept, lines } = await chain();
    github.state.refuseCompare = 502;
    expect(await pass()).toEqual([]);
    expect(await swept()).toEqual([]);
    expect(lines.map((line) => (JSON.parse(line) as { event: string }).event)).toEqual(["close_included_failed"]);
    github.state.refuseCompare = null;
    expect(await pass()).toEqual([{ merged: 30, closed: [27, 26] }]);
    expect(await swept()).toEqual([{ pull: 30, closed: [27, 26] }]);
  });

  it("records the sweep when GitHub refuses the close for good, and asks no more for that merge", async () => {
    const { github, pass, swept, lines } = await chain();
    github.state.refuse = 403;
    expect(await pass()).toEqual([]);
    expect(await swept()).toEqual([{ pull: 30, closed: [] }]);
    expect(lines.map((line) => (JSON.parse(line) as { event: string }).event)).toEqual(["close_included_refused"]);
    expect(github.issues.get(26)?.state).toBe("open");
  });

  it("passes over a pull request GitHub cannot compare, and still closes the rest and records the sweep", async () => {
    const { github, pass, swept, lines } = await chain();
    github.compares.delete(`${SHA("b")}...${SHA("f")}`);
    expect(await pass()).toEqual([{ merged: 30, closed: [26] }]);
    expect(await swept()).toEqual([{ pull: 30, closed: [26] }]);
    expect(lines.map((line) => (JSON.parse(line) as { event: string; pull: number }).pull)).toEqual([27]);
    expect(github.issues.get(27)?.state).toBe("open");
  });

  it("reads the base of one the copy has not read yet, and closes it when the merge holds it", async () => {
    const { github, pass } = await chain();
    github.pulls.set(25, { head: SHA("d"), base: "main" });
    github.compares.set(`${SHA("d")}...${SHA("f")}`, { status: "ahead", ahead_by: 4, behind_by: 0 });
    github.compares.set(`main...${SHA("d")}`, { status: "ahead", ahead_by: 1, behind_by: 0 });
    expect(await pass()).toEqual([{ merged: 30, closed: [27, 26, 25] }]);
    expect(github.issues.get(25)?.state).toBe("closed");
  });

  it("leaves open one with no commit of its own beyond its base: the merge included nothing of it", async () => {
    const { github, pass } = await chain();
    github.compares.set(`main...${SHA("a")}`, { status: "identical", ahead_by: 0, behind_by: 0 });
    expect(await pass()).toEqual([{ merged: 30, closed: [27] }]);
    expect(github.issues.get(26)?.state).toBe("open");
  });

  it("keeps a close GitHub made when the comment after it is refused, and audits it as uncommented", async () => {
    const { db, github, acts } = await chain();
    const send = github.app.send.bind(github.app);
    github.app.send = (method, path, body) => (path.endsWith("/comments") ? Promise.reject(new Error("GitHub said no")) : send(method, path, body));
    expect(await acts.closeIncluded(26, 30, SHA("a"), "main")).toBe(true);
    expect(github.issues.get(26)?.state).toBe("closed");
    const { rows } = await db.query<{ action: string; detail: unknown }>("select action, detail from console.audit_log where action = 'pull_closed_included'");
    expect(rows.map((row) => row.detail)).toEqual([{ number: 26, merged: 30, commented: false }]);
  });

  it("sweeps only merges of the last day", async () => {
    const { db } = await chain();
    await storeItems(db, [merged(40, "", SWEEP_WITHIN_HOURS + 1)], NOON);
    expect(await mergesToSweep(db, NOON)).toEqual([30]);
  });
});
