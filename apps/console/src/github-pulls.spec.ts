import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import type { WorkData, WorkSection } from "../web/routes.js";
import { GithubRefused, type GithubApp } from "./github-app.js";
import { copyState, createGithubCopy, type GithubIssue } from "./github-copy.js";
import { checksOf, DUE_AT_MOST, queuedIn, reviewOf, stitchFilesOf } from "./github-pulls.js";
import { copyLines as copyLinesData } from "./http/health-lines.js";
import { shown } from "./testing/lines.js";

const copyLines = (...args: Parameters<typeof copyLinesData>) => shown(copyLinesData(...args));
import { pullAnswers, pullFixture, SHA, type PullFixture } from "./testing/fake-github.js";
import { OWNER, READ_ONLY, type Running, start, testDatabase, textOf } from "./testing/harness.js";
import { readinessOf } from "./facts.js";
import { item, pullBoard, type PullFacts } from "./work.js";

const NOON = new Date("2026-12-04T17:00:00Z");
const later = (minutes: number, from = NOON) => new Date(from.getTime() + minutes * 60_000);
const iso = (date: Date) => date.toISOString().replace(".000", "");

const open: Db[] = [];
let running: Running | undefined;
afterEach(async () => {
  await running?.stop();
  running = undefined;
  await Promise.all(open.splice(0).map((db) => db.close()));
});

/** A pull request as GitHub's list of issues has it: open, last changed an hour before noon. */
function pull(number: number, over: Partial<GithubIssue> = {}): GithubIssue {
  return {
    number,
    title: `Pull ${number}`,
    state: "open",
    user: { login: "octo-author" },
    assignees: [],
    labels: [],
    comments: 0,
    body: "",
    pull_request: {},
    created_at: "2026-12-01T12:00:00Z",
    updated_at: iso(later(-60)),
    ...over,
  };
}
const merged = (number: number, at: Date) => pull(number, { state: "closed", closed_at: iso(at), updated_at: iso(at), pull_request: { merged_at: iso(at) } });

/**
 * GitHub with a list of issues and what it says of each pull request, and a
 * console copying it. `asked` is the reads made for details since it was last
 * taken, shortened to what was asked about.
 */
async function copying(
  items: GithubIssue[],
  fixtures: Record<number, PullFixture> = {},
  { detailsEveryMs = 0, changed }: { detailsEveryMs?: number; changed?: (what: { items: boolean; numbers?: readonly number[] }) => void } = {},
) {
  const db = await testDatabase();
  open.push(db);
  const issues = new Map(items.map((one) => [one.number, one]));
  const pulls = new Map(Object.entries(fixtures).map(([number, fixture]) => [Number(number), fixture]));
  const state: {
    queue: number[];
    refuse: Partial<Record<"pull" | "checks" | "reviews" | "queue", number>>;
    spentUntil: Date | null;
    broken: number | null;
    itemsDown: boolean;
  } = {
    queue: [],
    refuse: {},
    spentUntil: null,
    /** One pull request whose own read GitHub fails, the others answering. */
    broken: null,
    /** GitHub fails every read of the issue list and of an issue. */
    itemsDown: false,
  };
  const asked: string[] = [];
  const details = pullAnswers(pulls, state);
  let clock = NOON;
  const app: GithubApp = {
    ...READ_ONLY,
    get<T>(path: string) {
      const reply = (body: unknown) => Promise.resolve({ status: 200, body: body as T, remaining: 4000, resetAt: null });
      if (/^\/(pulls|commits|git)\//.test(path)) {
        asked.push(
          path
            .replace(/\?.*$/, "")
            .replace(/^\/commits\/(.)[0-9a-f]+\/check-runs$/, "checks $1")
            .replace(/^\/pulls\/(\d+)\/reviews$/, "reviews $1")
            .replace(/^\/pulls\/(\d+)\/files$/, "files $1")
            .replace(/^\/pulls\/(\d+)$/, "pull $1")
            .replace(/^\/git\/.*$/, "queue"),
        );
        try {
          if (state.spentUntil) throw new GithubRefused(403, `GET ${path}`, state.spentUntil);
          if (path === `/pulls/${state.broken}`) throw new GithubRefused(502, `GET ${path}`);
          return reply(details(path));
        } catch (error) {
          return Promise.reject(error as Error);
        }
      }
      if (state.itemsDown) return Promise.reject(new GithubRefused(502, `GET ${path}`));
      const one = /^\/issues\/(\d+)$/.exec(path);
      if (one) {
        const found = issues.get(Number(one[1]));
        return found ? reply(found) : Promise.reject(new GithubRefused(404, `GET ${path}`));
      }
      const since = new URL(`https://x${path}`).searchParams.get("since");
      return reply([...issues.values()].filter((one) => !since || new Date(one.updated_at) >= new Date(since)).sort((a, b) => a.updated_at.localeCompare(b.updated_at)));
    },
  };
  const logs: string[] = [];
  const copy = createGithubCopy({ db, app, now: () => clock, log: (line) => logs.push(line), detailsEveryMs, ...(changed ? { changed } : {}) });
  const facts = async (number: number): Promise<PullFacts | null> => (await item(db, number))?.facts ?? null;
  return {
    db,
    app,
    copy,
    issues,
    pulls,
    state,
    logs,
    facts,
    ready: async (number: number) => (await item(db, number))?.ready ?? null,
    taken: () => asked.splice(0),
    at: (moment: Date) => {
      clock = moment;
    },
    now: () => clock,
    /** The pull request changed on GitHub at this moment, the way a push or a comment moves its `updated_at`. */
    touch: (number: number, moment: Date) => issues.set(number, { ...(issues.get(number) as GithubIssue), updated_at: iso(moment) }),
    deliver: async (event: string, payload: unknown) => {
      const { settled } = await copy.deliver({ id: `d-${Math.random()}`, event, payload });
      await settled;
    },
  };
}

const facts = (over: Partial<PullFacts> = {}): PullFacts => ({
  headRef: "claude/branch",
  baseRef: "main",
  additions: 10,
  deletions: 2,
  files: 3,
  mergeable: true,
  mergeableState: "clean",
  autoMerge: false,
  checks: { total: 30, passed: 30, failed: 0, running: 0, failedNames: [] },
  review: "none",
  inQueue: false,
  readAt: NOON,
  ...over,
});

describe("a commit's checks, counted", () => {
  it("leaves skipped runs out, and counts anything finished that did not pass as failed", () => {
    const run = (name: string, status: string, conclusion: string | null = null) => ({ name, status, conclusion });
    expect(
      checksOf([
        run("lint", "completed", "success"),
        run("docs", "completed", "neutral"),
        run("mobile", "completed", "skipped"),
        run("web-tests", "completed", "failure"),
        run("api-tests", "completed", "timed_out"),
        run("package", "completed", "cancelled"),
        run("deploy", "in_progress"),
        run("e2e", "queued"),
        null,
      ]),
    ).toEqual({ total: 7, passed: 2, failed: 3, running: 2, failedNames: ["web-tests", "api-tests", "package"] });
    expect(checksOf([])).toEqual({ total: 0, passed: 0, failed: 0, running: 0, failedNames: [] });
  });

  it("names ten failed checks at most, each once, and one without a name in words", () => {
    const many = Array.from({ length: 14 }, (_, index) => ({ name: `job ${index % 12}`, status: "completed", conclusion: "failure" }));
    const counted = checksOf([...many, { status: "completed", conclusion: "failure" }]);
    expect(counted.failed).toBe(15);
    expect(counted.failedNames).toHaveLength(10);
    expect(new Set(counted.failedNames).size).toBe(10);
    expect(checksOf([{ name: " ", status: "completed", conclusion: "failure" }]).failedNames).toEqual(["A check without a name"]);
  });

  describe("each check by its newest run (#7777)", () => {
    const run = (name: string, id: number, conclusion: string | null, started: string, completed: string | null = started) => ({
      id,
      name,
      status: conclusion ? "completed" : "in_progress",
      conclusion,
      started_at: `2026-12-12T${started}Z`,
      completed_at: completed ? `2026-12-12T${completed}Z` : null,
      app: { id: 15368 },
    });
    const green = Array.from({ length: 5 }, (_, index) => run(`job ${index}`, 100 + index, "success", "00:03:00", "00:06:00"));
    // #7770's head: pr-base-guard.yml ran again on an `edited` event and cancelled its first run.
    const cancelled = run("base-branch", 1, "cancelled", "00:04:10", "00:04:19");
    const replaced = run("base-branch", 2, "success", "00:04:50", "00:05:00");

    it("passes a check whose cancelled run a newer green one replaced, in either order", () => {
      const passing = { total: 6, passed: 6, failed: 0, running: 0, failedNames: [] };
      expect(checksOf([...green, cancelled, replaced])).toEqual(passing);
      expect(checksOf([replaced, ...green, cancelled])).toEqual(passing);
    });

    it("still fails a cancelled run that nothing replaced", () => {
      expect(checksOf([...green, cancelled])).toEqual({ total: 6, passed: 5, failed: 1, running: 0, failedNames: ["base-branch"] });
    });

    it("reads a green check re-run and still going as running, and a failure re-run green as passed", () => {
      expect(checksOf([run("e2e", 3, "success", "00:01:00"), run("e2e", 4, null, "00:02:00", null)])).toEqual({ total: 1, passed: 0, failed: 0, running: 1, failedNames: [] });
      expect(checksOf([run("e2e", 4, "success", "00:02:00"), run("e2e", 3, "failure", "00:01:00")])).toMatchObject({ passed: 1, failed: 0 });
      // A green check whose re-run failed reads as failed, whichever order GitHub lists them in.
      expect(checksOf([run("e2e", 3, "success", "00:01:00"), run("e2e", 4, "failure", "00:02:00")])).toMatchObject({ passed: 0, failed: 1 });
      expect(checksOf([run("e2e", 4, "failure", "00:02:00"), run("e2e", 3, "success", "00:01:00")])).toMatchObject({ passed: 0, failed: 1 });
      // Same start: the one still going is the newer, even listed second and with the lower id.
      expect(checksOf([run("e2e", 4, "failure", "00:01:00"), run("e2e", 3, null, "00:01:00", null)])).toMatchObject({ running: 1, failed: 0 });
      // Same start, both finished: the later finish is the newer, even with the lower id.
      expect(checksOf([run("e2e", 4, "failure", "00:01:00", "00:01:30"), run("e2e", 3, "success", "00:01:00", "00:02:00")])).toMatchObject({ passed: 1, failed: 0 });
      // No times at all: the higher id is the re-run, even listed second.
      expect(checksOf([{ id: 8, name: "e2e", status: "completed", conclusion: "failure" }, { id: 9, name: "e2e", status: "completed", conclusion: "success" }])).toMatchObject({ passed: 1, failed: 0 });
    });

    it("keeps two apps' checks of one name apart, and never folds runs without a name", () => {
      expect(checksOf([cancelled, { ...replaced, app: { id: 1 } }])).toMatchObject({ total: 2, failed: 1 });
      expect(checksOf([{ ...cancelled, name: null }, { ...replaced, name: " " }])).toMatchObject({ total: 2, failed: 1, passed: 1 });
    });
  });
});

describe("a pull request's reviews, taken together", () => {
  const review = (login: string, state: string) => ({ user: { login }, state });

  it("is each reviewer's newest verdict, and one asking for changes outweighs any approving", () => {
    expect(reviewOf([])).toBe("none");
    expect(reviewOf([review("a", "COMMENTED"), review("b", "PENDING")])).toBe("none");
    expect(reviewOf([review("a", "APPROVED")])).toBe("approved");
    expect(reviewOf([review("a", "APPROVED"), review("b", "CHANGES_REQUESTED")])).toBe("changes_requested");
    // The same reviewer, later: the later verdict stands, and a comment after it changes nothing.
    expect(reviewOf([review("a", "CHANGES_REQUESTED"), review("a", "APPROVED"), review("a", "COMMENTED")])).toBe("approved");
    expect(reviewOf([review("a", "APPROVED"), review("a", "CHANGES_REQUESTED")])).toBe("changes_requested");
  });

  it("forgets a dismissed review, and one with no reviewer", () => {
    expect(reviewOf([review("a", "CHANGES_REQUESTED"), review("a", "DISMISSED")])).toBe("none");
    expect(reviewOf([{ user: null, state: "APPROVED" }, null])).toBe("none");
  });
});

describe("the merge queue's branches", () => {
  it("name the pull requests in it", () => {
    expect([
      ...queuedIn([
        `refs/heads/gh-readonly-queue/main/pr-6826-${SHA("e")}`,
        `refs/heads/gh-readonly-queue/release/1.x/pr-12-${SHA("a")}`,
        "refs/heads/gh-readonly-queue/main/something-else",
        "refs/heads/main",
        undefined,
        6826,
      ]),
    ]).toEqual([6826, 12]);
  });
});

describe("whether a pull request can merge", () => {
  it("is ready when GitHub would merge it and nothing the copy holds says otherwise", () => {
    expect(readinessOf(facts())).toEqual({ state: "ready", reasons: [], stopped: false });
    expect(readinessOf(facts({ review: "approved" })).state).toBe("ready");
  });

  it("is never ready while it is stacked on another branch, whose merge would not reach main", () => {
    expect(readinessOf(facts({ baseRef: "claude/below" }))).toEqual({
      state: "not_ready",
      reasons: ["Stacked on claude/below: waits until it targets main"],
      stopped: false,
    });
  });

  it("is in the queue once GitHub has a queue branch for it, whatever else is true", () => {
    expect(readinessOf(facts({ inQueue: true, mergeableState: "blocked" }))).toEqual({ state: "queued", reasons: [], stopped: false });
  });

  it("says what stops it before what it waits for", () => {
    const why = (over: Partial<PullFacts>) => readinessOf(facts(over));
    expect(why({ mergeable: false, mergeableState: "dirty" })).toEqual({ state: "not_ready", reasons: ["Conflicts with main"], stopped: true });
    expect(why({ mergeableState: "blocked", checks: { total: 30, passed: 28, failed: 2, running: 0, failedNames: ["a", "b"] } })).toEqual({
      state: "not_ready",
      reasons: ["2 of 30 checks failed"],
      stopped: true,
    });
    expect(why({ mergeableState: "blocked", review: "changes_requested" })).toEqual({ state: "not_ready", reasons: ["Changes asked for"], stopped: true });
    expect(why({ mergeableState: "blocked", checks: { total: 30, passed: 21, failed: 0, running: 9, failedNames: [] } })).toEqual({
      state: "not_ready",
      reasons: ["Checks running, 21 of 30 passed"],
      stopped: false,
    });
    expect(why({ mergeableState: "behind" })).toEqual({ state: "not_ready", reasons: ["Behind main"], stopped: false });
    expect(
      why({ mergeable: false, mergeableState: "dirty", baseRef: "release", review: "changes_requested", checks: { total: 30, passed: 20, failed: 0, running: 10, failedNames: [] } }),
    ).toEqual({ state: "not_ready", reasons: ["Conflicts with release", "Changes asked for", "Stacked on release: waits until it targets main", "Checks running, 20 of 30 passed"], stopped: true });
  });

  it("is not ready while its checks have not started", () => {
    expect(readinessOf(facts({ mergeableState: "blocked", checks: { total: 0, passed: 0, failed: 0, running: 0, failedNames: [] } }))).toEqual({
      state: "not_ready",
      reasons: ["Checks have not started"],
      stopped: false,
    });
  });

  it("holds back a pull request GitHub would merge while a check that is not required fails or runs", () => {
    expect(readinessOf(facts({ mergeableState: "unstable", checks: { total: 30, passed: 29, failed: 1, running: 0, failedNames: ["optional"] } })).state).toBe("not_ready");
    expect(readinessOf(facts({ mergeableState: "clean", checks: { total: 30, passed: 29, failed: 0, running: 1, failedNames: [] } })).state).toBe("not_ready");
  });

  it("takes GitHub's word when the copy holds no reason of its own", () => {
    // Green, no conflict, and GitHub still will not: a rule on the branch the console cannot read.
    expect(readinessOf(facts({ mergeableState: "blocked" })).reasons).toEqual(["Held by a rule on main"]);
    expect(readinessOf(facts({ mergeable: null, mergeableState: "unknown" })).reasons).toEqual(["GitHub has not said whether it can merge"]);
    // What the console could not read is never taken as passed: GitHub calls a failed check it does not require "unstable", and would merge.
    expect(readinessOf(facts({ checks: null })).reasons).toEqual(["Checks were not read"]);
    expect(readinessOf(facts({ checks: null, mergeableState: "unstable" })).state).toBe("not_ready");
    expect(readinessOf(facts({ review: null })).reasons).toEqual(["Its review was not read"]);
    expect(readinessOf(null)).toEqual({ state: "not_ready", reasons: ["Not read from GitHub yet"], stopped: false });
  });
});

describe("a Stitch pull request's files (#7758)", () => {
  it("are read once per head, only for Stitch, and kept with the lane they put it in", async () => {
    const stitch = { user: { login: "google-labs-stitch[bot]" } };
    const github = await copying([pull(50, stitch), pull(51)], {
      50: pullFixture("a", { files: [{ filename: "packages/chat-core/src/cache.ts" }, { filename: "packages/chat-core/src/cache.spec.ts" }] }),
      51: pullFixture("b", { files: [{ filename: `docs/a.md` }] }),
    });
    await github.copy.refresh();
    expect(github.taken()).toEqual(["pull 50", "checks a", "reviews 50", "files 50", "pull 51", "checks b", "reviews 51", "queue"]);
    const { rows } = await github.db.query<{ number: number; lane: string; paths: string[]; deciding: string[]; groups: string[] }>("select number, lane, paths, deciding, groups from console.stitch_pulls");
    expect(rows).toEqual([{ number: 50, lane: "core", paths: ["packages/chat-core/src/cache.ts", "packages/chat-core/src/cache.spec.ts"], deciding: ["packages/chat-core/src/cache.ts"], groups: ["packages"] }]);
    // The same head is not read again; a new head is.
    github.at(later(60 * 25));
    await github.copy.refresh();
    expect(github.taken().filter((one) => one.startsWith("files"))).toEqual([]);
    github.pulls.set(50, pullFixture("c", { files: [{ filename: "apps/web/components/x.tsx" }] }));
    github.touch(50, later(60 * 25));
    github.at(later(60 * 26));
    await github.copy.refresh();
    expect(github.taken().filter((one) => one.startsWith("files"))).toEqual(["files 50"]);
    expect((await github.db.query<{ lane: string }>("select lane from console.stitch_pulls where number = 50")).rows[0]?.lane).toBe("hold");
  });

  it("count a renamed file's old path, so moving a held file out of its folder is still held", () => {
    expect(stitchFilesOf([{ filename: "apps/api/src/util/chapter-check.ts", previous_filename: "apps/api/src/interface/guards/chapter.guard.ts" }], false)).toMatchObject({ lane: "hold", groups: ["access"] });
  });

  it("are never Fast when GitHub listed more than the console reads", () => {
    expect(stitchFilesOf([{ filename: `docs/a.md` }], false).lane).toBe("fast");
    expect(stitchFilesOf([{ filename: `docs/a.md` }], true).lane).toBe("core");
    expect(stitchFilesOf([{ filename: ".github/workflows/ci.yml", patch: "@@ -1 +1 @@\n-      - uses: a/b@v1\n+      - uses: a/b@v2" }], false)).toMatchObject({ lane: "fast", pinOnly: [".github/workflows/ci.yml"] });
  });
});

describe("pull request details in the copy", () => {
  it("are read after the items: three requests for each open pull request, and one for the whole merge queue", async () => {
    const running = [{ name: "lint", status: "completed", conclusion: "success" }, { name: "web-tests", status: "in_progress" }];
    const github = await copying([pull(40), pull(41, { draft: true }), merged(42, later(-600)), { ...pull(11), pull_request: null }], {
      40: pullFixture("a", { reviews: [{ user: { login: "octo-owner" }, state: "APPROVED" }] }),
      41: pullFixture("b", { mergeable_state: "draft", runs: running, auto_merge: { merge_method: "squash" } }),
      42: pullFixture("c"),
    });
    github.state.queue = [40];
    expect(await github.copy.refresh()).toBe("full");
    // The merged one and the issue are not asked about.
    expect(github.taken()).toEqual(["pull 40", "checks a", "reviews 40", "pull 41", "checks b", "reviews 41", "queue"]);
    expect(await github.facts(40)).toEqual({
      headRef: "claude/branch-a",
      baseRef: "main",
      additions: 212,
      deletions: 38,
      files: 9,
      mergeable: true,
      mergeableState: "clean",
      autoMerge: false,
      checks: { total: 1, passed: 1, failed: 0, running: 0, failedNames: [] },
      review: "approved",
      inQueue: true,
      readAt: NOON,
    });
    expect(await github.facts(41)).toMatchObject({ autoMerge: true, checks: { total: 2, passed: 1, running: 1 }, inQueue: false, mergeableState: "draft" });
    expect(await github.facts(42)).toBeNull();
    expect(await copyState(github.db)).toMatchObject({ pullsReadAt: NOON, pullsError: null, pullsErrorAt: null });
    const board = await pullBoard(github.db, NOON);
    expect(board.open.map((row) => [row.number, row.ready?.state])).toEqual([[40, "queued"]]);
    // A draft has its facts and no verdict; neither has a merged one, nor an issue.
    expect(board.drafts[0]).toMatchObject({ number: 41, ready: null, facts: { autoMerge: true } });
    expect((await item(github.db, 42))?.ready).toBeNull();
    expect(await item(github.db, 11)).toMatchObject({ facts: null, ready: null });
  });

  it("cost one request a pass once settled, and three again when the pull request changes", async () => {
    const github = await copying([pull(40)], { 40: pullFixture("a") });
    // When the copy first held the head: what a fix's status reads as "Pushed at" (#7182).
    const headSeen = async () => (await github.db.query<{ head_seen_at: Date | null }>("select head_seen_at from console.github_pulls where number = 40")).rows[0]?.head_seen_at ?? null;
    await github.copy.refresh();
    const first = await headSeen();
    expect(first).not.toBeNull();
    github.taken();
    github.at(later(5));
    expect(await github.copy.refresh()).toBe("caught_up");
    expect(github.taken()).toEqual(["queue"]);

    // A push: the item's own clock moves, and its new head has new checks.
    github.touch(40, later(6));
    github.pulls.set(40, pullFixture("b", { mergeable_state: "blocked", runs: [{ name: "lint", status: "queued" }] }));
    github.at(later(10));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["pull 40", "checks b", "reviews 40", "queue"]);
    expect(await github.ready(40)).toEqual({ state: "not_ready", reasons: ["Checks running, 0 of 1 passed"], stopped: false });
    // The new head moved it; reading the same head again does not.
    const pushed = await headSeen();
    expect(pushed?.getTime()).toBeGreaterThan(first?.getTime() ?? Infinity);
    github.touch(40, later(12));
    github.pulls.set(40, pullFixture("b", { mergeable_state: "clean" }));
    github.at(later(15));
    await github.copy.refresh();
    expect((await headSeen())?.getTime()).toBe(pushed?.getTime());
  });

  it("read running checks again every pass at first, and hourly once the pull request has sat for half a day", async () => {
    const github = await copying([pull(40, { updated_at: iso(later(-10)) })], {
      40: pullFixture("a", { mergeable_state: "blocked", runs: [{ name: "lint", status: "in_progress" }] }),
    });
    await github.copy.refresh();
    github.taken();
    github.at(later(5));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["pull 40", "checks a", "reviews 40", "queue"]);

    // Thirteen hours on and still running: not five minutes after a read, and again an hour after it.
    const muchLater = later(13 * 60);
    github.at(muchLater);
    await github.copy.refresh();
    github.taken();
    github.at(later(5, muchLater));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["queue"]);
    github.at(later(61, muchLater));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["pull 40", "checks a", "reviews 40", "queue"]);

    // The check finishes: read once more, and then it is settled.
    github.pulls.set(40, pullFixture("a"));
    github.at(later(122, muchLater));
    await github.copy.refresh();
    expect(await github.ready(40)).toMatchObject({ state: "ready" });
    github.taken();
    github.at(later(190, muchLater));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["queue"]);
  });

  it("ask about checks that never started for six hours, and then leave them to the daily read", async () => {
    const github = await copying([pull(40, { updated_at: iso(later(-10)) })], { 40: pullFixture("a", { mergeable_state: "blocked", runs: [] }) });
    await github.copy.refresh();
    expect(await github.ready(40)).toEqual({ state: "not_ready", reasons: ["Checks have not started"], stopped: false });
    github.taken();
    github.at(later(5));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["pull 40", "checks a", "reviews 40", "queue"]);
    github.at(later(7 * 60));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["queue"]);
    // A day after it was last read, everything open is read again whatever it held.
    github.at(later(24 * 60 + 6));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["pull 40", "checks a", "reviews 40", "queue"]);
  });

  it("ask every open pull request whether it still merges cleanly after a merge, in one request each, and keep its checks", async () => {
    const failing = [{ name: "web-tests", status: "completed", conclusion: "failure" }];
    const github = await copying([pull(40), pull(41)], { 40: pullFixture("a"), 41: pullFixture("b", { mergeable_state: "blocked", runs: failing }) });
    await github.copy.refresh();
    github.taken();

    // Another pull request merges, and main moves under these two. One of them now conflicts.
    github.issues.set(50, merged(50, later(2)));
    github.pulls.set(40, pullFixture("a", { mergeable: false, mergeable_state: "dirty" }));
    github.at(later(5));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["pull 40", "pull 41", "queue"]);
    expect(await github.ready(40)).toEqual({ state: "not_ready", reasons: ["Conflicts with main"], stopped: true });
    expect(await github.facts(40)).toMatchObject({ mergeable: false, checks: { total: 1, passed: 1 }, review: "none" });
    expect(await github.facts(41)).toMatchObject({ checks: { failed: 1, failedNames: ["web-tests"] } });
    // Once is enough: nothing merged since.
    github.at(later(10));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["queue"]);
  });

  it("keep GitHub's last answer while it works out a new one, and ask until it has", async () => {
    const github = await copying([pull(40)], { 40: pullFixture("a") });
    await github.copy.refresh();
    github.issues.set(50, merged(50, later(2)));
    github.pulls.set(40, pullFixture("a", { mergeable: null, mergeable_state: "unknown" }));
    github.taken();
    github.at(later(5));
    await github.copy.refresh();
    // Asked, and asked once more before the pass ended: asking is what starts GitHub working it out.
    expect(github.taken()).toEqual(["pull 40", "pull 40", "queue"]);
    expect(await github.facts(40)).toMatchObject({ mergeable: true, mergeableState: "clean" });
    expect(await github.ready(40)).toMatchObject({ state: "ready" });

    github.pulls.set(40, pullFixture("a", { mergeable: false, mergeable_state: "dirty" }));
    github.at(later(10));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["pull 40", "queue"]);
    expect(await github.ready(40)).toMatchObject({ reasons: ["Conflicts with main"] });
    github.at(later(15));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["queue"]);
  });

  it("do not keep asking whether a pull request in the merge queue merges cleanly, and ask again once it has left", async () => {
    // GitHub answers "not worked out" for as long as the queue is merging it.
    const github = await copying([pull(40)], { 40: pullFixture("a", { mergeable: null, mergeable_state: "unknown" }) });
    github.state.queue = [40];
    await github.copy.refresh();
    expect(github.taken()).toEqual(["pull 40", "checks a", "reviews 40", "pull 40", "queue"]);
    expect(await github.ready(40)).toEqual({ state: "queued", reasons: [], stopped: false });

    github.at(later(5));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["queue"]);

    // Taken out of the queue, and no delivery said so: the queue's own read notices, and the pass after asks.
    github.state.queue = [];
    github.at(later(10));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["queue"]);
    github.at(later(15));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["pull 40", "pull 40", "queue"]);
  });

  it("hold no answer for a new head GitHub has not worked out, and read its checks whatever was asked", async () => {
    const github = await copying([pull(40)], { 40: pullFixture("a") });
    await github.copy.refresh();
    github.issues.set(50, merged(50, later(2)));
    // Pushed since, though the copy's list has not caught the push yet: the answer for the old head says nothing of this one.
    github.pulls.set(40, pullFixture("b", { mergeable: null, mergeable_state: "unknown", runs: [{ name: "lint", status: "queued" }] }));
    github.taken();
    github.at(later(5));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["pull 40", "checks b", "reviews 40", "pull 40", "queue"]);
    expect(await github.facts(40)).toMatchObject({ headRef: "claude/branch-b", mergeable: null, mergeableState: "unknown", checks: { running: 1 } });
    expect((await github.ready(40))?.reasons).toEqual(["Checks running, 0 of 1 passed"]);
  });

  it("read the longest unread first, forty a pass", async () => {
    const many = Array.from({ length: DUE_AT_MOST + 3 }, (_, index) => 100 + index);
    const github = await copying(
      many.map((number) => pull(number)),
      Object.fromEntries(many.map((number) => [number, pullFixture("a")])),
    );
    await github.copy.refresh();
    expect(github.taken().filter((read) => read.startsWith("pull "))).toHaveLength(DUE_AT_MOST);
    github.at(later(5));
    await github.copy.refresh();
    expect(github.taken().filter((read) => read.startsWith("pull "))).toEqual(["pull 140", "pull 141", "pull 142"]);
  });

  it("read a commit's checks a hundred at a time", async () => {
    const runs = Array.from({ length: 130 }, (_, index) => ({ name: `job ${index}`, status: "completed", conclusion: index === 129 ? "failure" : "success" }));
    const github = await copying([pull(40)], { 40: pullFixture("a", { mergeable_state: "blocked", runs }) });
    await github.copy.refresh();
    expect(github.taken()).toEqual(["pull 40", "checks a", "checks a", "reviews 40", "queue"]);
    expect(await github.facts(40)).toMatchObject({ checks: { total: 130, passed: 129, failed: 1, failedNames: ["job 129"] } });
  });

  it("leave a pull request GitHub no longer has without a row, and drop the row with its item", async () => {
    const github = await copying([pull(40), pull(41)], { 40: pullFixture("a") });
    await github.copy.refresh();
    expect(await github.facts(41)).toBeNull();
    expect(await github.ready(41)).toEqual({ state: "not_ready", reasons: ["Not read from GitHub yet"], stopped: false });
    expect((await copyState(github.db)).pullsError).toBeNull();
    await github.db.query("delete from console.github_items where number = 40");
    expect((await github.db.query("select 1 from console.github_pulls")).rows).toEqual([]);
  });
});

describe("a delivery about a pull request's checks, review or place in the queue", () => {
  it("reads the pull requests a finished check names, by number or by the commit, at once, and not the queue", async () => {
    const github = await copying([pull(40), pull(41)], {
      40: pullFixture("a", { mergeable_state: "blocked", runs: [{ name: "lint", status: "in_progress" }] }),
      41: pullFixture("b", { mergeable_state: "blocked", runs: [{ name: "lint", status: "in_progress" }] }),
    });
    await github.copy.refresh();
    github.taken();
    github.pulls.set(40, pullFixture("a"));
    github.pulls.set(41, pullFixture("b"));
    await github.deliver("check_suite", { action: "completed", check_suite: { head_sha: SHA("a"), pull_requests: [] } });
    expect(github.taken()).toEqual(["pull 40", "checks a", "reviews 40"]);
    expect(await github.ready(40)).toMatchObject({ state: "ready" });
    await github.deliver("check_suite", { action: "completed", check_suite: { head_sha: SHA("f"), pull_requests: [{ number: 41 }] } });
    expect(github.taken()).toEqual(["pull 41", "checks b", "reviews 41"]);
    // A suite only just asked for reads nothing.
    await github.deliver("check_suite", { action: "requested", check_suite: { head_sha: SHA("a"), pull_requests: [{ number: 40 }] } });
    expect(github.taken()).toEqual([]);
  });

  it("reads a check cancelled and then re-run green as passing, on its row and in list_pulls's facts (#7777)", async () => {
    const at = (time: string) => `2026-12-04T${time}Z`;
    const lint = { id: 10, name: "lint-and-typecheck", status: "completed", conclusion: "success", started_at: at("16:50:00"), completed_at: at("16:55:00") };
    const cancelled = { id: 11, name: "base-branch", status: "completed", conclusion: "cancelled", started_at: at("16:54:10"), completed_at: at("16:54:19") };
    const github = await copying([pull(40)], { 40: pullFixture("a", { mergeable_state: "blocked", runs: [lint, cancelled] }) });
    await github.copy.refresh();
    expect(await github.ready(40)).toMatchObject({ state: "not_ready", reasons: ["1 of 2 checks failed"] });
    github.pulls.set(40, pullFixture("a", { runs: [lint, cancelled, { ...cancelled, id: 12, conclusion: "success", started_at: at("16:54:50"), completed_at: at("16:55:00") }] }));
    await github.deliver("check_suite", { action: "completed", check_suite: { head_sha: SHA("a"), pull_requests: [{ number: 40 }] } });
    expect(await github.facts(40)).toMatchObject({ checks: { total: 2, passed: 2, failed: 0, running: 0, failedNames: [] } });
    expect(await github.ready(40)).toMatchObject({ state: "ready" });
    const row = (await pullBoard(github.db, NOON)).open.find((one) => one.number === 40);
    expect(row?.ready?.state).toBe("ready");
  });

  it("reads a reviewed pull request's item and then its details", async () => {
    const github = await copying([pull(40)], { 40: pullFixture("a") });
    await github.copy.refresh();
    github.taken();
    github.pulls.set(40, pullFixture("a", { mergeable_state: "blocked", reviews: [{ user: { login: "octo-owner" }, state: "CHANGES_REQUESTED" }] }));
    await github.deliver("pull_request_review", { action: "submitted", pull_request: { number: 40 } });
    expect(github.taken()).toEqual(["pull 40", "checks a", "reviews 40"]);
    expect(await github.ready(40)).toEqual({ state: "not_ready", reasons: ["Changes asked for"], stopped: true });
  });

  it("reads the queue alone when a merge group changes, and a closed pull request's details not at all", async () => {
    const github = await copying([pull(40), pull(41)], { 40: pullFixture("a"), 41: pullFixture("b") });
    await github.copy.refresh();
    github.taken();
    github.state.queue = [40];
    await github.deliver("merge_group", { action: "checks_requested", merge_group: { head_ref: "refs/heads/gh-readonly-queue/main/pr-40-x" } });
    expect(github.taken()).toEqual(["queue"]);
    expect((await pullBoard(github.db, NOON)).open.map((row) => [row.number, row.ready?.state])).toEqual([
      [40, "queued"],
      [41, "ready"],
    ]);

    // It merges: its item is read again, the queue no longer names it, and its details stay as last read.
    github.issues.set(40, merged(40, later(1)));
    github.state.queue = [];
    await github.deliver("pull_request", { action: "closed", pull_request: { number: 40 } });
    expect(github.taken()).toEqual(["queue"]);
    expect(await item(github.db, 40)).toMatchObject({ state: "merged", ready: null, facts: { inQueue: false, additions: 212 } });
  });

  it("owes a read that failed to the next pass, and reads the rest it names", async () => {
    const github = await copying([pull(40)], { 40: pullFixture("a") });
    await github.copy.refresh();
    github.taken();
    github.state.refuse.pull = 502;
    await github.deliver("check_suite", { action: "completed", check_suite: { head_sha: SHA("a") } });
    expect((await copyState(github.db)).pullsError).toBe("Pull request #40 was not read: GitHub answered HTTP 502 for GET /repos/frapplive/Frapp/pulls/40.");
    github.state.refuse = {};
    github.taken();
    github.at(later(5));
    await github.copy.refresh();
    // Nothing else made it due.
    expect(github.taken()).toEqual(["pull 40", "checks a", "reviews 40", "queue"]);
    expect((await copyState(github.db)).pullsError).toBeNull();
  });
});

describe("when GitHub refuses part of a pull request's details", () => {
  it("holds what it could read, says on Health what it could not, and calls nothing ready whose checks it could not read", async () => {
    const github = await copying([pull(40), pull(41)], { 40: pullFixture("a"), 41: pullFixture("b", { mergeable_state: "blocked" }) });
    github.state.refuse.checks = 403;
    await github.copy.refresh();
    expect(await github.facts(40)).toMatchObject({ checks: null, review: "none", additions: 212, inQueue: false });
    expect(await github.ready(40)).toEqual({ state: "not_ready", reasons: ["Checks were not read"], stopped: false });
    expect(await github.ready(41)).toEqual({ state: "not_ready", reasons: ["Checks were not read"], stopped: false });
    const state = await copyState(github.db);
    expect(state.pullsError).toBe(`Checks were not read: GitHub answered HTTP 403 for GET /repos/frapplive/Frapp/commits/${SHA("b")}/check-runs.`);
    expect(state.pullsReadAt).toEqual(NOON);
    // The copy of issues is current all the same.
    expect(state.lastError).toBeNull();
    expect(copyLines(state, later(2))).toContain(
      `Failing|Pull request details|Failing: Checks were not read: GitHub answered HTTP 403 for GET /repos/frapplive/Frapp/commits/${SHA("b")}/check-runs. Last read 2m ago`,
    );

    // Granted since: the next whole read has them, and Health says so.
    github.state.refuse = {};
    github.touch(40, later(3));
    github.touch(41, later(3));
    github.at(later(5));
    await github.copy.refresh();
    expect(await github.facts(41)).toMatchObject({ checks: { total: 1, passed: 1 } });
    expect(copyLines(await copyState(github.db), later(6))).toContain(
      'Current|Pull request details|Checks, reviews and the merge queue, read 1m ago',
    );
  });

  it("does not know the queue when its branches cannot be read, and keeps the review it held for the same commit", async () => {
    const github = await copying([pull(40)], { 40: pullFixture("a") });
    github.state.queue = [40];
    await github.copy.refresh();
    expect(await github.ready(40)).toMatchObject({ state: "queued" });
    github.state.refuse = { queue: 403, reviews: 403 };
    github.touch(40, later(1));
    github.at(later(5));
    await github.copy.refresh();
    expect(await github.facts(40)).toMatchObject({ inQueue: null, review: "none", checks: { passed: 1 } });
    expect((await copyState(github.db)).pullsError).toBe("The merge queue was not read: GitHub answered HTTP 403 for GET /repos/frapplive/Frapp/git/matching-refs/heads/gh-readonly-queue.");
  });

  it("keeps the copy of issues going when no pull request can be read, with the reason on its own line", async () => {
    const github = await copying([pull(40)], { 40: pullFixture("a") });
    github.state.refuse.pull = 403;
    expect(await github.copy.refresh()).toBe("full");
    const state = await copyState(github.db);
    expect(state).toMatchObject({ items: 1, lastError: null });
    expect(state.pullsError).toBe("Pull request #40 was not read: GitHub answered HTTP 403 for GET /repos/frapplive/Frapp/pulls/40.");
    expect(copyLines(state, NOON)).toContain("Failing: Pull request #40 was not read: GitHub answered HTTP 403 for GET /repos/frapplive/Frapp/pulls/40.");
    expect(copyLines(state, NOON)).toContain('Current|GitHub copy|');
    expect(github.logs.some((line) => line.includes('"event":"github_pull_not_read"'))).toBe(true);
    expect(copyLines({ ...state, pullsError: null, pullsReadAt: null }, NOON)).toContain(
      'Not read yet|Pull request details|Not read yet',
    );
    // Read, then no pass for longer than three would take: behind, not current.
    expect(copyLines({ ...state, pullsError: null, pullsReadAt: NOON }, later(25))).toContain('Behind|Pull request details|');
  });

  it("reads the others and the queue when one pull request fails, and asks about the failed one again", async () => {
    const github = await copying([pull(40), pull(41)], { 40: pullFixture("a"), 41: pullFixture("b") });
    github.state.queue = [41];
    github.state.broken = 40;
    await github.copy.refresh();
    expect(await github.facts(40)).toBeNull();
    expect(await github.ready(41)).toMatchObject({ state: "queued" });
    expect((await copyState(github.db)).pullsError).toBe("Pull request #40 was not read: GitHub answered HTTP 502 for GET /pulls/40.");
    github.state.broken = null;
    github.taken();
    github.at(later(5));
    await github.copy.refresh();
    expect(github.taken()).toEqual(["pull 40", "checks a", "reviews 40", "queue"]);
    expect(await github.ready(40)).toMatchObject({ state: "ready" });
  });

  it("still reads checks and reviews when the catch-up read of issues fails", async () => {
    const github = await copying([pull(40)], { 40: pullFixture("a", { mergeable_state: "blocked", runs: [{ name: "lint", status: "in_progress" }] }) });
    await github.copy.refresh();
    github.pulls.set(40, pullFixture("a"));
    github.state.itemsDown = true;
    github.taken();
    // Running checks on a pull request that has sat a while are asked about hourly.
    github.at(later(61));
    await expect(github.copy.refresh()).rejects.toThrow("HTTP 502");
    expect(github.taken()).toEqual(["pull 40", "checks a", "reviews 40", "queue"]);
    expect(await github.ready(40)).toMatchObject({ state: "ready" });
  });

  it("keeps the failed checks it held when a read of them fails, so a hiccup never shows one ready", async () => {
    const failed = [{ name: "duplication", status: "completed", conclusion: "failure" }, { name: "lint", status: "completed", conclusion: "success" }];
    const github = await copying([pull(40)], { 40: pullFixture("a", { mergeable_state: "unstable", runs: failed }) });
    await github.copy.refresh();
    expect(await github.ready(40)).toMatchObject({ state: "not_ready", stopped: true });
    github.state.refuse.checks = 502;
    await github.deliver("check_suite", { action: "completed", check_suite: { head_sha: SHA("a"), pull_requests: [{ number: 40 }] } });
    expect(await github.facts(40)).toMatchObject({ checks: { failed: 1, failedNames: ["duplication"] } });
    expect(await github.ready(40)).toMatchObject({ state: "not_ready", reasons: ["1 of 2 checks failed"] });
  });

  it("reads every page of a pull request's reviews, so the newest verdict counts", async () => {
    const comments = Array.from({ length: 120 }, () => ({ user: { login: "bot" }, state: "COMMENTED" }));
    const reviews = [{ user: { login: "octo-owner" }, state: "CHANGES_REQUESTED" }, ...comments, { user: { login: "octo-owner" }, state: "APPROVED" }];
    const github = await copying([pull(40)], { 40: pullFixture("a", { reviews }) });
    await github.copy.refresh();
    expect(await github.facts(40)).toMatchObject({ review: "approved" });
  });

  it("waits for GitHub's hourly allowance when reading details spends it", async () => {
    const github = await copying([pull(40)], { 40: pullFixture("a") });
    github.state.spentUntil = later(30);
    expect(await github.copy.refresh()).toBe("full");
    github.at(later(5));
    expect(await github.copy.refresh()).toBe("waiting");
    github.state.spentUntil = null;
    github.at(later(31));
    expect(await github.copy.refresh()).toBe("caught_up");
    expect(await github.ready(40)).toMatchObject({ state: "ready" });
  });
});

describe("the Pull requests tab and a pull request's page", () => {
  async function pages(github: Awaited<ReturnType<typeof copying>>) {
    running = await start({ db: github.db, now: github.now });
    const browser = running.browser();
    await browser.signIn(OWNER);
    return async (path: string) => {
      const html = await (await browser.get(path)).text();
      return { html, text: textOf(html) };
    };
  }

  it("sort open pull requests into ready, in the queue and not ready, each with its checks, review and size", async () => {
    const runs = (failed: number, running: number) => [
      ...Array.from({ length: 30 - failed - running }, (_, index) => ({ name: `job ${index}`, status: "completed", conclusion: "success" })),
      ...Array.from({ length: failed }, (_, index) => ({ name: `failed ${index}`, status: "completed", conclusion: "failure" })),
      ...Array.from({ length: running }, (_, index) => ({ name: `running ${index}`, status: "in_progress" })),
    ];
    const github = await copying(
      [
        pull(40, { title: "Hide deleted messages", body: "Requested by **Paul**\n\nFixes #11" }),
        pull(41, { title: "Dependency audit" }),
        pull(42, { title: "Calendar week view" }),
        pull(43, { title: "Onboarding, the welcome" }),
        pull(44, { title: "Agent gateway" }),
        pull(45, { title: "Just opened" }),
        pull(46, { title: "A draft", draft: true }),
        merged(47, later(-120)),
      ],
      {
        40: pullFixture("a", { runs: runs(0, 0), reviews: [{ user: { login: "octo-owner" }, state: "APPROVED" }] }),
        41: pullFixture("b", { runs: runs(0, 0) }),
        42: pullFixture("c", { mergeable_state: "blocked", runs: runs(1, 0), additions: 1074, deletions: 30 }),
        43: pullFixture("d", { mergeable: false, mergeable_state: "dirty", runs: runs(0, 0) }),
        44: pullFixture("e", { mergeable_state: "blocked", runs: runs(0, 9), auto_merge: { merge_method: "squash" } }),
        46: pullFixture("f", { mergeable_state: "draft", runs: [] }),
      },
    );
    github.state.queue = [41];
    await github.copy.refresh();
    const page = await pages(github);
    const data = JSON.parse((await page("/work.json")).html) as WorkData;
    const numbers = (key: WorkSection) => (data.sections.find((one) => one.key === key)?.rows ?? []).map((one) => one.number).sort();
    const row = (number: number) => data.sections.flatMap((one) => one.rows).find((one) => one.number === number);
    const stop = (number: number, name: string) => row(number)?.track.find((one) => one.name === name)?.state;

    // One home for every open pull request (#7420): the one ready to merge waits on a person; the rest move on their own
    // (nobody here has a Claude connection, so no row offers a Fix).
    expect(numbers("needs_you")).toEqual([40]);
    expect(numbers("running")).toEqual([41, 42, 43, 44, 45, 46]);
    expect(row(40)).toMatchObject({ title: "Hide deleted messages", href: "/pulls/40", symbol: "pr_open", word: "Ready to merge", button: { kind: "merge", href: "https://github.com/frapplive/Frapp/pull/40" } });
    expect(row(40)?.pull).toEqual({ number: 40, href: "/pulls/40", githubHref: "https://github.com/frapplive/Frapp/pull/40" });
    expect(row(40)?.detail).toContain("checks passing · Approved · +212");
    expect(stop(40, "Merged")).toBe("yours");
    expect(row(41)).toMatchObject({ symbol: "pr_queue", word: "Merge queue", button: null });
    expect(stop(41, "Merged")).toBe("now");
    // The symbol says which, and for one that needs a fix, why; a failure reads differently from a wait.
    expect(row(42)).toMatchObject({ symbol: "pr_bad", word: "Needs a fix: 1 of 30 checks failed" });
    expect(row(42)?.detail).toContain("+1,074 \u221230");
    expect(stop(42, "Checks")).toBe("broken");
    expect(row(43)).toMatchObject({ symbol: "pr_bad", word: "Needs a fix: Conflicts with main" });
    expect(row(44)).toMatchObject({ symbol: "pr_open", word: "Open: Checks running, 21 of 30 passed" });
    expect(stop(44, "Checks")).toBe("now");
    expect(row(45)).toMatchObject({ word: "Open: Not read from GitHub yet" });
    expect(row(46)).toMatchObject({ symbol: "pr_draft", word: "Draft" });
    expect(stop(46, "PR")).toBe("now");
    expect([...numbers("needs_you"), ...numbers("running"), ...numbers("up_next")]).not.toContain(47);
    // The sidebar's count on Work is Needs you's, from the same test (facts.ts `isReadyToMerge`).
    expect((JSON.parse((await page("/shell.json")).html) as { work: number }).work).toBe(numbers("needs_you").length);
  });

  it("say so when nothing is open, and draw no Needs you while nothing needs you", async () => {
    const github = await copying([pull(40), { ...pull(11), pull_request: null }], { 40: pullFixture("a", { mergeable_state: "blocked", runs: [] }) });
    await github.copy.refresh();
    const page = await pages(github);
    const read = async () => JSON.parse((await page("/work.json")).html) as WorkData;
    const first = await read();
    expect(first.sections.map((one) => [one.key, one.rows.length, one.empty])).toEqual([
      ["running", 1, "Nothing is running."],
      ["up_next", 0, "Nothing is in line."],
      ["done", 0, "Nothing merged or answered today."],
    ]);
    await github.db.query("delete from console.github_items where number = 40");
    const second = await read();
    expect(second.sections.every((one) => one.rows.length === 0)).toBe(true);
  });

  it("show a pull request's checks, review, base and queue on its page, with the failed checks by name", async () => {
    const failed = [
      { name: "web-tests", status: "completed", conclusion: "failure" },
      { name: "api-tests", status: "completed", conclusion: "timed_out" },
      { name: "lint", status: "completed", conclusion: "success" },
    ];
    const github = await copying([pull(40, { title: "Calendar week view" }), pull(41), pull(42), merged(43, later(-120))], {
      40: pullFixture("a", { mergeable_state: "blocked", runs: failed, auto_merge: { merge_method: "squash" }, changed_files: 1 }),
      41: pullFixture("b", { reviews: [{ user: { login: "octo-owner" }, state: "APPROVED" }] }),
      43: pullFixture("c"),
    });
    github.state.queue = [41];
    await github.copy.refresh();
    github.at(later(3));
    const page = await pages(github);

    const notReady = await page("/pulls/40");
    expect(notReady.text).toMatch(
      /Not ready Checks 2 of 3 failed: web-tests, api-tests Review None yet Into main No conflict Merge queue GitHub merges it once it may Read from GitHub 3m ago/,
    );
    expect(notReady.text).toMatch(/Branch claude\/branch-a Changes \+212 −38 in 1 file Opened/);
    expect(notReady.html).toContain('<span class="s bad" role="img" aria-label="Failed" title="Failed"></span>');
    expect(notReady.html).not.toMatch(/<button[^>]*>[^<]*[Mm]erge/);

    const queued = await page("/pulls/41");
    expect(queued.text).toMatch(/In the merge queue Checks 1 of 1 passed Review Approved Into main No conflict Merge queue In the queue Read from GitHub/);
    expect(queued.text).toMatch(/in 9 files/);

    // Not read yet, and one that is no longer open: no verdict on either.
    expect((await page("/pulls/42")).text).toMatch(/Merging Not read from GitHub yet/);
    const done = await page("/pulls/43");
    expect(done.text).not.toContain("Merge queue");
    expect(done.text).not.toContain("Not read from GitHub yet");
  });

  it("say a conflict, a pull request behind its base, and what could not be read", async () => {
    const github = await copying([pull(40), pull(41), pull(42)], {
      40: pullFixture("a", { mergeable: false, mergeable_state: "dirty" }),
      41: pullFixture("b", { mergeable_state: "behind", runs: [{ name: "lint", status: "in_progress" }] }),
      42: pullFixture("c", { mergeable: null, mergeable_state: "unknown" }),
    });
    github.state.refuse = { queue: 403 };
    await github.copy.refresh();
    const page = await pages(github);
    expect((await page("/pulls/40")).text).toMatch(/Not ready Checks 1 of 1 passed Review None yet Into main Conflicts with main Merge queue Not read/);
    expect((await page("/pulls/41")).text).toMatch(/Checks 0 of 1 passed, the rest running Review None yet Into main No conflict, behind main/);
    expect((await page("/pulls/42")).text).toMatch(/Into main GitHub has not said whether it conflicts/);
  });
});

describe("a burst of check deliveries (#7776)", () => {
  it("reads a pull request once at the burst's start and once at its end, and tells the pages only what changed", async () => {
    const told: { items: boolean; numbers?: readonly number[] }[] = [];
    const github = await copying([pull(40)], { 40: pullFixture("a") }, { detailsEveryMs: 200, changed: (what) => told.push(what) });
    await github.copy.refresh();
    github.taken();
    told.length = 0;

    // Nothing changed on GitHub: a check finishing again names #40's commit, its read finds what is stored, and nobody is told.
    await github.deliver("check_run", { action: "completed", check_run: { head_sha: SHA("a") } });
    expect(github.taken()).toEqual(["pull 40", "checks a", "reviews 40"]);
    expect(told).toEqual([]);

    // A check fails, and CI sends thirty deliveries for the push within the window: one read at the start (the one above
    // already started the window), then one when it ends, for all of them.
    github.pulls.set(40, pullFixture("a", { runs: [{ name: "lint-and-typecheck", status: "completed", conclusion: "failure" }] }));
    const deliveries = await Promise.all(
      Array.from({ length: 30 }, (_, index) => github.copy.deliver({ id: `burst-${index}`, event: "check_run", payload: { action: "completed", check_run: { head_sha: SHA("a") } } })),
    );
    await Promise.all(deliveries.map((one) => one.settled));
    expect(github.taken().filter((path) => path === "pull 40")).toHaveLength(1);
    expect(told).toEqual([{ items: false, numbers: [40] }]);
    expect((await github.facts(40))?.checks?.failed).toBe(1);
  });

  it("reads the first delivery after a quiet window at once", async () => {
    const github = await copying([pull(40)], { 40: pullFixture("a") }, { detailsEveryMs: 60_000 });
    await github.copy.refresh();
    github.taken();
    const started = performance.now();
    await github.deliver("check_suite", { action: "completed", check_suite: { head_sha: SHA("a"), pull_requests: [{ number: 40 }] } });
    expect(performance.now() - started).toBeLessThan(5_000);
    expect(github.taken()).toContain("pull 40");
  });

  it("reads the first delivery of a later burst at once, once the window before it has passed", async () => {
    const github = await copying([pull(40)], { 40: pullFixture("a") }, { detailsEveryMs: 300 });
    await github.copy.refresh();
    await github.deliver("check_run", { action: "completed", check_run: { head_sha: SHA("a") } });
    github.taken();
    await new Promise((resolve) => setTimeout(resolve, 400));
    const started = performance.now();
    await github.deliver("check_run", { action: "completed", check_run: { head_sha: SHA("a") } });
    expect(performance.now() - started).toBeLessThan(250);
    expect(github.taken()).toContain("pull 40");
  });
});
