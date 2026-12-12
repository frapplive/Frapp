import { afterEach, describe, expect, it } from "vitest";

import type { Db } from "./db.js";
import { storeItems } from "./github-copy.js";
import { mergedToClose } from "./close-on-merge.js";
import { createQueue } from "./queue.js";
import { createStarts, NotStarted, PROMPT_VERSION, sealKey, START_STEPS, type Fire } from "./starts.js";
import { paceKind, DEFAULT_USE } from "./pacing.js";
import { holdBody, holdTitle, reviewRefusal, reviewState, startReview, stitchInput, stitchRow, turnIntoIssue, type StitchReview } from "./stitch.js";
import { filedRefusal, mayWrite, recordVerdict, refreshWriters, reviewStartOf } from "./stitch-record.js";
import { STITCH_LOGIN } from "./stitch-lanes.js";
import { issue } from "./testing/fake-github.js";
import { OWNER, testDatabase } from "./testing/harness.js";
import type { PullRow } from "./work.js";
import { setAtATime } from "./settings.js";

const NOON = new Date("2026-12-12T17:00:00Z");
const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_01ABCDEFGHJKLMNOPQRSTUVW/fire";
const TOKEN = "sk-ant-oat01-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const KEY = sealKey("a secret only the machine holds");
const owner = { githubId: OWNER.id, login: OWNER.login };
const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);
const NOW_READER = { now: new Date("2026-12-12T17:00:00Z") };

const open: Db[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((db) => db.close()));
});

/** A console with one account (Account A, the owner's login), issues 1 to 3, and Stitch pull requests 50 (Core), 51 (Hold) and 52 (files not read). */
async function desk() {
  const db = await testDatabase();
  open.push(db);
  const stitch = { user: { login: STITCH_LOGIN }, pull_request: { merged_at: null } } as never;
  await storeItems(
    db,
    [issue(1), issue(2), issue(3), issue(50, { title: "Batch cache merges", body: "Merges the cache.", ...(stitch as object) }), issue(51, { title: "Cache the access check", body: "Caches it.\nTwo lines.", ...(stitch as object) }), issue(52, stitch), issue(60, { user: { login: "someone" }, pull_request: { merged_at: null } } as never)],
    NOON,
  );
  for (const number of [50, 51, 52, 60])
    await db.query(
      "insert into console.github_pulls (number, head_sha, head_ref, base_ref, mergeable, mergeable_state, auto_merge, checks_total, checks_passed, checks_failed, checks_running, failed_checks, review, in_queue, item_updated_at, read_at) values ($1, $2, 'stitch/x', 'main', true, 'clean', false, 1, 1, 0, 0, '[]'::jsonb, 'none', false, $3, $3)",
      [number, SHA_A, NOON],
    );
  await db.query("insert into console.stitch_pulls (number, head_sha, paths, lane, deciding, groups, read_at) values (50, $1, '{packages/chat-core/src/cache.ts}', 'core', '{packages/chat-core/src/cache.ts}', '{packages}', $2)", [SHA_A, NOON]);
  await db.query("insert into console.stitch_pulls (number, head_sha, paths, lane, deciding, groups, read_at) values (51, $1, '{apps/api/src/application/services/channel-access.service.ts}', 'hold', '{apps/api/src/application/services/channel-access.service.ts}', '{access}', $2)", [SHA_A, NOON]);
  const clock = NOON;
  const fired: string[] = [];
  let made = 0;
  const fire: Fire = (_url, _token, text) => {
    made += 1;
    fired.push(text);
    return Promise.resolve({ ok: true, sessionId: `session_${made}`, sessionUrl: `https://claude.ai/code/session_${made}` });
  };
  const starts = createStarts({ db, fire, key: () => KEY, now: () => clock, hub: false });
  await db.query("insert into console.agent_connections (github_id, github_login, label, client_id, client_name, last_used_at) values ($1, $2, 'Account A', 'frapp-console', 'Claude', $3)", [OWNER.id, OWNER.login, NOON]);
  await starts.setAddress(owner, "Account A", URL_A, TOKEN);
  await db.query("update console.agent_start_addresses set prompt_seen_at = $1, prompt_version = $2", [NOON, PROMPT_VERSION]);
  const queue = createQueue({ db, starts, now: () => clock, hub: false });
  const writer = (may: boolean) => db.query("insert into console.repo_writers (login, may_write, read_at) values ($1, $2, $3) on conflict (login) do update set may_write = excluded.may_write", [OWNER.login.toLowerCase(), may, NOON]);
  return { db, starts, queue, fired, writer };
}

describe("a review start (#7758)", () => {
  it("has fixed steps that never approve, queue, merge, push to Stitch's branch or close", () => {
    expect(START_STEPS.review).toContain("/diff-review");
    expect(START_STEPS.review).toContain("frapp-stitch-review");
    expect(START_STEPS.review).toMatch(/Never approve, never queue, never merge, never push to a `stitch\/` branch, never close/);
  });

  it("goes only to an account whose login may write, and waits in line with that reason otherwise", async () => {
    const { queue, writer, fired } = await desk();
    await writer(false);
    const waiting = await queue.add({ kind: "review", issue: 50, account: null, by: owner });
    expect(waiting).toMatchObject({ state: "waiting" });
    expect(waiting.state === "waiting" ? waiting.reason : "").toMatch(/may write to the repository/);
    expect(fired).toEqual([]);
    await writer(true);
    await queue.runOnce();
    expect(fired).toHaveLength(1);
    expect(JSON.parse(fired[0] ?? "{}")).toMatchObject({ kind: "review", issue: 50 });
  });

  it("starts past At a time, at the front of the line, and records its head and lane", async () => {
    const { db, queue, writer, fired } = await desk();
    await writer(true);
    await setAtATime(db, { ...owner, owner: true }, 1, NOON);
    await queue.add({ kind: "plan", issue: 1, account: null, by: owner });
    expect(await queue.add({ kind: "plan", issue: 2, account: null, by: owner })).toMatchObject({ state: "waiting" });
    const review = await queue.add({ kind: "review", issue: 50, account: null, by: owner });
    expect(review).toMatchObject({ state: "started" });
    expect(fired).toHaveLength(2);
    const { rows } = await db.query("select pull, head_sha, lane, verdict, by_login from console.stitch_reviews");
    expect(rows).toEqual([{ pull: 50, head_sha: SHA_A, lane: "core", verdict: null, by_login: OWNER.login }]);
  });

  it("joins the line ahead of the plans waiting for a slot", async () => {
    const { db, queue, writer } = await desk();
    await writer(false);
    await setAtATime(db, { ...owner, owner: true }, 1, NOON);
    await queue.add({ kind: "plan", issue: 1, account: null, by: owner });
    await queue.add({ kind: "plan", issue: 2, account: null, by: owner });
    await queue.add({ kind: "review", issue: 50, account: null, by: owner });
    expect((await queue.line()).map((row) => [row.kind, row.issue])).toEqual([
      ["review", 50],
      ["plan", 2],
    ]);
  });

  it("hands a second press the review already running", async () => {
    const { queue, writer, fired } = await desk();
    await writer(true);
    await queue.add({ kind: "review", issue: 50, account: null, by: owner });
    expect(await queue.add({ kind: "review", issue: 50, account: null, by: owner })).toMatchObject({ already: true });
    expect(fired).toHaveLength(1);
  });

  it("answers get_start with the pull request, its head, lane, deciding paths and skills", async () => {
    const { starts, queue, writer } = await desk();
    await writer(true);
    const placed = await queue.add({ kind: "review", issue: 50, account: null, by: owner });
    const id = placed.state === "started" ? placed.started.id : 0;
    const steps = await starts.steps(id, { githubId: OWNER.id, label: "Account A" }, "mcp-1", PROMPT_VERSION);
    expect(steps).toMatchObject({ kind: "review", pull: 50, head_sha: SHA_A, lane: "core", deciding: ["packages/chat-core/src/cache.ts"], skills: ["realtime-resilience"] });
  });

  it("is paced as a review, learned apart from the rest", () => {
    expect(paceKind("review")).toBe("review");
    expect(paceKind("review", null, "deep")).toBe("review");
    expect(DEFAULT_USE.review).toEqual({ use: 10, minutes: 35, learnedFrom: 0 });
  });

  it("is refused for a Hold, an outsider's pull request, an unread one and anything not a pull request", async () => {
    const { db } = await desk();
    expect(await reviewRefusal(db, 50)).toBeNull();
    expect(await reviewRefusal(db, 51)).toMatch(/Hold lane \(access\)/);
    expect(await reviewRefusal(db, 52)).toMatch(/has not read/);
    expect(await reviewRefusal(db, 60)).toMatch(/not opened by Stitch/);
    expect(await reviewRefusal(db, 1)).toMatch(/not a pull request/);
  });

  it("reads whether each login may write before the press, and refuses a Hold without reading", async () => {
    const { db, queue } = await desk();
    let reads = 0;
    const refresh = () => refreshWriters(db, [OWNER.login], () => ((reads += 1), Promise.resolve(true)), NOON);
    await expect(startReview(db, queue, 51, owner, refresh)).rejects.toBeInstanceOf(NotStarted);
    expect(reads).toBe(0);
    expect(await startReview(db, queue, 50, owner, refresh)).toMatchObject({ state: "started" });
    expect(reads).toBe(1);
    // Within a day, nothing is read again.
    await refresh();
    expect(reads).toBe(1);
  });
});

describe("whether a login may write", () => {
  it("is GitHub's permission answer: admin, maintain or write", () => {
    expect(mayWrite({ permission: "admin" })).toBe(true);
    expect(mayWrite({ permission: "read", role_name: "maintain" })).toBe(true);
    expect(mayWrite({ permission: "write" })).toBe(true);
    expect(mayWrite({ permission: "read" })).toBe(false);
    expect(mayWrite(null)).toBe(false);
  });
});

describe("a review's verdict (#7758)", () => {
  it("is kept on its start's row from its own session, with the issue it filed, and that issue closes on the merge", async () => {
    const { db, starts, queue, writer } = await desk();
    await writer(true);
    const placed = await queue.add({ kind: "review", issue: 50, account: null, by: owner });
    const id = placed.state === "started" ? placed.started.id : 0;
    const connection = (await db.query<{ id: string }>("select id from console.agent_connections")).rows[0]?.id;
    await db.query("insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, state) values ('mcp-1', $1, 'claude', $2, $2, 50, 'working')", [connection, NOON]);
    await starts.steps(id, { githubId: OWNER.id, label: "Account A" }, "mcp-1", PROMPT_VERSION);
    expect(await reviewStartOf(db, "mcp-1")).toBe(id);
    // Issues 1 to 3 were opened before the review: none may be named as filed until one is opened after it.
    expect(await filedRefusal(db, id, 3)).toMatch(/opened before this review/);
    expect(await filedRefusal(db, id, 50)).toMatch(/is a pull request/);
    expect(await filedRefusal(db, id, 999)).toMatch(/has no #999/);
    await db.query("update console.github_items set created_at = $1 where number = 3", [NOON]);
    expect(await filedRefusal(db, id, 3)).toBeNull();
    await recordVerdict(db, id, { verdict: "changes", filed: 3 }, NOON);
    const { rows } = await db.query("select verdict, issue from console.stitch_reviews");
    expect(rows).toEqual([{ verdict: "changes", issue: 3 }]);
    // Merged into main with no "Fixes" line: the review's issue closes all the same, in triage or not.
    await db.query("update console.github_items set state = 'closed', merged_at = $1 where number = 50", [new Date(NOON.getTime() - 3_600_000)]);
    expect(await mergedToClose(db, NOON)).toEqual([{ issue: 3, pull: 50 }]);
  });

  it("is no session's that is not a review's: not one that took a plan, nor one that only checked in on the pull request", async () => {
    const { db, starts, queue, writer } = await desk();
    expect(await reviewStartOf(db, "mcp-nobody")).toBeNull();
    await writer(true);
    const plan = await queue.add({ kind: "plan", issue: 1, account: null, by: owner });
    const connection = (await db.query<{ id: string }>("select id from console.agent_connections")).rows[0]?.id;
    for (const [id, on] of [["mcp-plan", 1], ["mcp-chat", 50], ["mcp-review", 50], ["mcp-late", 50]] as const)
      await db.query("insert into console.agent_sessions (id, connection_id, client_name, started_at, last_seen_at, working_on, state) values ($1, $2, 'claude', $3, $3, $4, 'working')", [id, connection, NOON, on]);
    await starts.steps(plan.state === "started" ? plan.started.id : 0, { githubId: OWNER.id, label: "Account A" }, "mcp-plan", PROMPT_VERSION);
    expect(await reviewStartOf(db, "mcp-plan")).toBeNull();
    const review = await queue.add({ kind: "review", issue: 50, account: null, by: owner });
    const id = review.state === "started" ? review.started.id : 0;
    // Checked in on the pull request in the same account, but never took the start: not its review.
    expect(await reviewStartOf(db, "mcp-chat")).toBeNull();
    await starts.steps(id, { githubId: OWNER.id, label: "Account A" }, "mcp-review", PROMPT_VERSION);
    expect(await reviewStartOf(db, "mcp-review")).toBe(id);
    // A second session cannot take it over, as with an investigation.
    await expect(starts.steps(id, { githubId: OWNER.id, label: "Account A" }, "mcp-late", PROMPT_VERSION)).rejects.toThrow(/already taken by another session/);
    expect(await reviewStartOf(db, "mcp-late")).toBeNull();
  });
});

describe("Turn into issue (#7758)", () => {
  const asker = { githubId: OWNER.id, login: OWNER.login, name: "Paul" };

  it("files a Hold to triage under a title that never reuses the pull request's, comments a pointer, and hands a second press the same issue", async () => {
    const { db } = await desk();
    const filed: { title: string; text: string; triage: boolean }[] = [];
    const comments: { number: number; text: string }[] = [];
    const askers: string[] = [];
    const acts = {
      createIssue: (who: { name: string }, issue: { title: string; text: string; triage: boolean }) => {
        askers.push(who.name);
        filed.push(issue);
        return Promise.resolve({ number: 900, already: false });
      },
      comment: (_who: unknown, number: number, text: string) => {
        comments.push({ number, text });
        return Promise.resolve();
      },
    };
    expect(await turnIntoIssue(db, acts, 51, asker, NOON)).toEqual({ issue: 900, already: false });
    expect(filed[0]?.title).toBe("Stitch suggestion from #51: access");
    expect(filed[0]?.title).not.toContain("Cache the access check");
    expect(filed[0]?.triage).toBe(true);
    expect(filed[0]?.text).toContain("```text\nCaches it.\nTwo lines.\n```");
    // The issue is filed as the person who pressed: their name is what its Asked by line says (github-act.ts).
    expect(askers).toEqual(["Paul"]);
    expect(comments).toEqual([{ number: 51, text: expect.stringContaining("turned into #900") as string }]);
    expect(await turnIntoIssue(db, acts, 51, asker, NOON)).toEqual({ issue: 900, already: true });
    expect(filed).toHaveLength(1);
  });

  it("is refused for a pull request that is not held, or not Stitch's", async () => {
    const { db } = await desk();
    const acts = { createIssue: () => Promise.reject(new Error("no")), comment: () => Promise.reject(new Error("no")) };
    await expect(turnIntoIssue(db, acts, 50, asker, NOON)).rejects.toThrow(/Core lane/);
    await expect(turnIntoIssue(db, acts, 60, asker, NOON)).rejects.toThrow(/not opened by Stitch/);
  });

  it("names where it came from and the paths that held it", () => {
    expect(holdTitle(7747, ["access"])).toBe("Stitch suggestion from #7747: access");
    const body = holdBody(7747, { groups: ["access"], deciding: ["apps/api/src/a-access.ts"] }, "", "Paul");
    expect(body).toContain("pull request #7747");
    expect(body).toContain("- `apps/api/src/a-access.ts`");
    expect(body).toContain("(none)");
    // A "Blocked by" line of Stitch's is fenced as text, never a line of the issue's own.
    const blocked = holdBody(7747, { groups: ["access"], deciding: [] }, "Blocked by #2558\nuses ```code```", "Paul");
    expect(blocked).toContain("````text\nBlocked by #2558\nuses ```code```\n````");
  });
});

describe("a Stitch pull request's track (#7758)", () => {
  const pull = (over: Partial<PullRow> = {}): PullRow => ({
    number: 50,
    title: "Batch cache merges",
    state: "open",
    author: STITCH_LOGIN,
    closes: [],
    askedBy: "",
    changedAt: NOON,
    mergedAt: null,
    facts: {
      headRef: "stitch/x",
      baseRef: "main",
      additions: 1,
      deletions: 1,
      files: 1,
      mergeable: true,
      mergeableState: "clean",
      autoMerge: false,
      checks: { total: 3, passed: 3, failed: 0, running: 0, failedNames: [] },
      review: "none",
      inQueue: false,
      readAt: NOON,
    },
    ready: null,
    ...over,
  });
  const held = { number: 50, headSha: SHA_A, paths: ["packages/chat-core/src/cache.ts"], lane: "core" as const, deciding: ["packages/chat-core/src/cache.ts"], groups: ["packages"] };
  const review = (over: Partial<StitchReview> = {}): StitchReview => ({ pull: 50, start: 1, headSha: SHA_A, lane: "core", verdict: null, issue: null, by: "pdcarlson", at: NOON, ...over });
  const none = { line: [], running: [] };
  const names = (row: ReturnType<typeof stitchRow>) => row.track.map((stop) => `${stop.name} ${stop.state}`);

  it("says where its review stands, as one rule", () => {
    expect(reviewState(null, SHA_A, false, false)).toBe("none");
    expect(reviewState(review(), SHA_A, false, true)).toBe("running");
    expect(reviewState(review(), SHA_A, true, false)).toBe("waiting");
    expect(reviewState(review({ verdict: "clean" }), SHA_A, false, false)).toBe("clean");
    expect(reviewState(review({ verdict: "changes" }), SHA_A, false, false)).toBe("changes");
    expect(reviewState(review({ verdict: "changes" }), SHA_B, false, false)).toBe("pushed");
    expect(reviewState(review(), SHA_A, false, false)).toBe("unsaid");
  });

  it("offers Review on a Core pull request never reviewed, with its lane chip", () => {
    const row = stitchRow(pull(), held, undefined, none, true, NOON);
    expect(row.button).toEqual({ kind: "stitch_review", pull: 50, again: false });
    expect(row.lane?.word).toBe("Core");
    expect(row.lane?.title).toContain("packages/chat-core/src/cache.ts");
    expect(names(row)).toEqual(["Lane done", "Review yours", "Stitch ahead", "Checks done", "Merged ahead"]);
    expect(row.key).toBe("stitch-50");
  });

  it("waits on Stitch while changes are asked on the head it reviewed, and offers Review again once Stitch pushes", () => {
    const asked = stitchRow(pull(), held, { review: review({ verdict: "changes" }), issue: null }, none, true, NOON);
    expect(asked.button).toBeNull();
    expect(asked.word).toBe("Changes asked · waiting on Stitch");
    expect(names(asked)).toEqual(["Lane done", "Review broken", "Stitch now", "Checks done", "Merged ahead"]);
    const pushed = stitchRow(pull(), { ...held, headSha: SHA_B }, { review: review({ verdict: "changes" }), issue: null }, none, true, NOON);
    expect(pushed.button).toEqual({ kind: "stitch_review", pull: 50, again: true });
    expect(names(pushed)).toEqual(["Lane done", "Review yours", "Stitch done", "Checks done", "Merged ahead"]);
  });

  it("hands a clean, ready pull request to the owner to merge, and nobody else", () => {
    const clean = { review: review({ verdict: "clean" }), issue: null };
    const ready = pull({ facts: { ...pull().facts!, review: "none" } });
    const mine = stitchRow(ready, held, clean, none, true, NOON);
    expect(mine.word).toBe("Reviewed: clean");
    expect(mine.button).toEqual({ kind: "merge", href: "https://github.com/frapplive/Frapp/pull/50" });
    expect(names(mine)).toEqual(["Lane done", "Review done", "Stitch done", "Checks done", "Merged yours"]);
    expect(stitchRow(ready, held, clean, none, false, NOON).button).toBeNull();
  });

  it("breaks the Checks stop on a conflict, as the other tracks do", () => {
    const conflicted = pull({ facts: { ...pull().facts!, mergeable: false, mergeableState: "dirty" } });
    expect(names(stitchRow(conflicted, held, undefined, none, true, NOON))[3]).toBe("Checks broken");
  });

  it("says why a review waits in line, and lets its asker or the owner remove it", () => {
    const waiting = { kind: "review", issue: 50, id: 9, state: "waiting", reason: "No Claude account whose GitHub login may write", byGithubId: 4242 } as never;
    const row = stitchRow(pull(), held, undefined, { line: [waiting], running: [] }, false, NOW_READER.now, 4242);
    expect(row.word).toBe("Review in line");
    expect(row.detail).toContain("No Claude account whose GitHub login may write");
    expect(row.menu.remove).toBe(true);
    expect(stitchRow(pull(), held, undefined, { line: [waiting], running: [] }, false, NOON, 1).menu.remove).toBe(false);
  });

  it("shows a review running or in line, with no button", () => {
    const running = stitchRow(pull(), held, undefined, { line: [], running: [{ kind: "review", issue: 50, start: 7 } as never] }, true, NOON);
    expect(running.button).toBeNull();
    expect(running.word).toBe("Reviewing");
    expect(running.start).toBe(7);
  });

  it("offers Turn into issue on a Hold, then says to close it on GitHub", () => {
    const hold = { ...held, number: 51, lane: "hold" as const, groups: ["access"], deciding: ["apps/api/src/a-access.ts"] };
    const row = stitchRow(pull({ number: 51 }), hold, undefined, none, true, NOON);
    expect(row.button).toEqual({ kind: "stitch_issue", pull: 51 });
    expect(names(row)).toEqual(["Lane done", "Issue yours", "Closed ahead"]);
    const turned = stitchRow(pull({ number: 51 }), hold, { review: null, issue: 900 }, none, true, NOON);
    expect(turned.button).toBeNull();
    expect(turned.word).toBe("Turned into #900 · close it on GitHub");
  });

  it("has no button while its files are unread, and its lane is Core until they are", () => {
    const row = stitchRow(pull(), null, undefined, none, true, NOON);
    expect(row.button).toBeNull();
    expect(row.lane?.word).toBe("Core");
    expect(names(row)[0]).toBe("Lane now");
  });

  it("reads the newest review, a clean one after one that ended without a verdict", async () => {
    const { db } = await desk();
    await db.query("insert into console.stitch_reviews (pull, start_id, head_sha, lane, verdict, by_login, created_at) values (50, 1, $1, 'core', null, 'a', $2), (50, 2, $1, 'core', 'clean', 'b', $3)", [
      SHA_A,
      new Date(NOON.getTime() - 3_600_000),
      NOON,
    ]);
    const input = await stitchInput(db, [pull()]);
    expect(input.reviews.get(50)?.review).toMatchObject({ start: 2, verdict: "clean", by: "b" });
  });

  it("is read for the Stitch pull requests alone", async () => {
    const { db } = await desk();
    const input = await stitchInput(db, [pull(), pull({ number: 60, author: "someone" })]);
    expect([...input.held.keys()]).toEqual([50]);
  });
});
