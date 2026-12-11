import { describe, expect, it } from "vitest";

import type { Note } from "../agent-talk.js";
import { readinessOf, type PullAt, type PullFacts } from "../facts.js";
import type { NowLine } from "../issue-now.js";
import type { Stall } from "../stalls.js";
import type { Account, Plan } from "../starts.js";
import type { Item } from "../work.js";
import type { ItemDetail, ItemRow } from "../../web/routes.js";
import { agentsSection, commentsData, itemData, newIssueData, type IssueAgents, type ItemFacts } from "./item-data.js";
import { ago as agoWords, agoInline } from "./pages.js";

/**
 * The words an issue's or a pull request's page is drawn with (#7400), made by the server: each case is one the server
 * page drew before it moved to React, and now holds in the read.
 */

const NOON = new Date("2026-12-10T12:00:00Z");
const HOUR = 3_600_000;
const ago = (hours: number) => new Date(NOON.getTime() - hours * HOUR);
/** How the console says that long ago, inside a sentence and alone. */
const said = (hours: number) => agoInline(ago(hours), NOON);
const alone = (hours: number) => agoWords(ago(hours), NOON);

const issue = (over: Partial<Item> = {}): Item => ({
  number: 11,
  isPull: false,
  title: "Sign-in page",
  state: "triage",
  body: "What it is.",
  author: "pdcarlson",
  askedBy: "pdcarlson",
  askedByAuthor: true,
  assignees: [],
  claimedBy: null,
  labels: [],
  priority: null,
  byHand: false,
  comments: 0,
  createdAt: ago(48),
  changedAt: ago(2),
  closedAt: null,
  epic: null,
  children: [],
  linked: [],
  pulls: [],
  facts: null,
  ready: null,
  blockedBy: [],
  ...over,
});

const facts = (over: Partial<PullFacts> = {}): PullFacts => ({
  headRef: "claude/sign-in",
  baseRef: "main",
  additions: 1200,
  deletions: 40,
  files: 12,
  mergeable: true,
  mergeableState: "clean",
  autoMerge: false,
  checks: { total: 10, passed: 10, failed: 0, running: 0, failedNames: [] },
  review: "none",
  inQueue: false,
  readAt: ago(0.1),
  ...over,
});

const pullItem = (over: Partial<PullFacts> | null = {}, state: Item["state"] = "open"): Item => {
  const read = over === null ? null : facts(over);
  return issue({ number: 40, isPull: true, title: "The sign-in page", state, facts: read, ready: state === "open" ? readinessOf(read) : null, linked: [{ number: 11, title: "Sign-in page", isPull: false, state: "in_review" }] });
};

const pullAt = (over: Partial<PullAt> = {}): PullAt => ({ number: 40, title: "The sign-in page", state: "open", closes: [11], mergedAt: null, headRef: "claude/sign-in", facts: facts(), ...over });

const writing = { can: true, why: "" };
const facing = (over: Partial<ItemFacts> = {}): ItemFacts => ({ write: writing, stall: null, fixes: new Map(), now: null, agents: null, notes: [], notesWithIssue: false, ...over });

const titles = (rows: readonly ItemRow[] | undefined) => (rows ?? []).map((row) => row.title);
const detail = (details: readonly ItemDetail[], label: string) => details.find((one) => one.label === label);

describe("an issue's page (#7400)", () => {
  it("greys Move to Backlog until a triaged issue has a priority, and offers None only while it is in triage", () => {
    const bare = itemData(issue(), facing(), NOON);
    expect(bare.kind).toBe("Issue");
    expect(bare.state[0]).toMatchObject({ mark: { symbol: "dr", word: "Triage" }, title: `On the board: Triage, changed ${said(2)}`, presses: [{ kind: "backlog", can: false, why: "Give it a priority first" }] });
    expect(bare.priority).toMatchObject({ word: "None", label: "Priority: none. Change it" });
    expect(bare.priority?.choices.map((choice) => choice.value)).toEqual(["P1", "P2", "P3", "P4", "none"]);

    const given = itemData(issue({ priority: "P2", labels: ["P2", "area:console", "triage"] }), facing(), NOON);
    expect(given.state[0]?.presses).toEqual([{ kind: "backlog", can: true, why: "" }]);
    expect(given.priority?.choices.find((choice) => choice.on)).toMatchObject({ value: "P2", word: "High" });
    // The state labels are said by the symbol: only the others are chips.
    expect(detail(given.details, "Labels")).toEqual({ label: "Labels", kind: "chips", values: ["P2", "area:console"] });

    const backlog = itemData(issue({ state: "backlog", priority: "P3" }), facing(), NOON);
    expect(backlog.state[0]?.presses).toEqual([]);
    expect(backlog.priority?.choices.map((choice) => choice.value)).toEqual(["P1", "P2", "P3", "P4"]);
  });

  it("changes nothing for a reader who cannot write, and says the priority as a fact", () => {
    const read = itemData(issue({ priority: "P1" }), facing({ write: { can: false, why: "The console's GitHub App can read issues but not write them" } }), NOON);
    expect(read.priority).toBeNull();
    expect(read.state[0]?.presses).toEqual([]);
    expect(read.ending).toEqual({ close: false, reopen: false });
    expect(detail(read.details, "Priority")).toMatchObject({ kind: "text", value: "Urgent" });
    expect(read.write).toEqual({ can: false, why: "The console's GitHub App can read issues but not write them" });
  });

  it("closes an open issue from its menu, and opens a closed one again", () => {
    expect(itemData(issue({ state: "in_progress" }), facing(), NOON).ending).toEqual({ close: true, reopen: false });
    const closed = itemData(issue({ state: "done", closedAt: ago(1) }), facing(), NOON);
    expect(closed.ending).toEqual({ close: false, reopen: true });
    expect(closed.byline.words).toBe(`opened this, ${said(48)}, closed ${said(1)}`);
    expect(detail(closed.details, "Closed")).toMatchObject({ kind: "text" });
  });

  it("puts its pull requests on top: open, draft, merged, and a merged one that left the issue open, with Close issue", () => {
    const open = itemData(issue({ state: "in_review", pulls: [pullAt()] }), facing(), NOON);
    expect(open.pulls).toMatchObject({ title: "Pull request", count: null });
    expect(open.pulls?.rows[0]).toMatchObject({ title: "#40 · open · checks passing · ready to merge", href: "https://github.com/frapplive/Frapp/pull/40" });

    const two = itemData(issue({ state: "in_review", pulls: [pullAt({ number: 41, state: "draft" }), pullAt({ state: "closed" })] }), facing(), NOON);
    expect(two.pulls).toMatchObject({ title: "Pull requests", count: 2 });
    expect(titles(two.pulls?.rows)).toEqual(["#41 · draft · checks passing", "#40 · closed without merging"]);

    const merged = itemData(issue({ state: "in_review", pulls: [pullAt({ state: "merged", mergedAt: ago(1) })] }), facing(), NOON);
    expect(merged.pulls?.rows[0]).toMatchObject({ mark: { symbol: "wt", word: "Merged, issue still open" }, title: "#40 merged, issue still open", presses: [{ kind: "close", label: "Close issue" }] });

    // Without one, in review is a warning and in progress says there is none yet; anything else draws no strip.
    expect(itemData(issue({ state: "in_review" }), facing(), NOON).pulls?.rows[0]).toMatchObject({ mark: { symbol: "wt" }, title: "In review, no pull request linked" });
    expect(itemData(issue({ state: "in_progress" }), facing(), NOON).pulls?.rows[0]).toMatchObject({ mark: { symbol: "idle" }, title: "No pull request yet" });
    expect(itemData(issue({ state: "backlog" }), facing(), NOON).pulls).toBeNull();
  });

  it("puts an epic's unfinished issues first, and folds the finished ones under what they add up to", () => {
    const epic = itemData(
      issue({
        number: 10,
        title: "The console",
        children: [
          { number: 12, title: "Sign-in", isPull: false, state: "in_progress" },
          { number: 13, title: "Done one", isPull: false, state: "done" },
          { number: 14, title: "Dropped one", isPull: false, state: "dropped" },
        ],
      }),
      facing(),
      NOON,
    );
    expect(epic.kind).toBe("Epic");
    expect(epic.children).toMatchObject({ title: "Issues under it", count: "1 of 2 done", finished: { words: "1 done, 1 not planned" } });
    expect(epic.children?.open.map((row) => [row.title, row.number, row.href])).toEqual([["Sign-in", 12, "/issues/12"]]);
    expect(titles(epic.children?.finished?.rows)).toEqual(["Done one", "Dropped one"]);
  });

  it("leads a stalled claim's state with Stuck, with Release it unless the Now line carries it", () => {
    const stall: Stall = { number: 11, title: "Sign-in page", flaggedAt: ago(1), stalledSince: ago(1), releaseAt: new Date(NOON.getTime() + 20 * HOUR), releasedAt: null, lastActivityAt: ago(4), lastBy: "Account A", lastGithubId: 1, branch: null } as Stall;
    const stalled = itemData(issue({ state: "in_progress", claimedBy: "Account A" }), facing({ stall }), NOON);
    expect(stalled.state[0]).toMatchObject({ mark: { symbol: "wt", word: "Stuck" }, title: `Stuck since ${said(1)}`, presses: [{ kind: "release", issue: 11 }] });
    expect(stalled.state[0]?.detail).toBe(`No activity since ${said(4)}, last was Account A. Releases itself in 20 hours.`);
    // The board's label is a quiet fact under it.
    expect(stalled.state[1]).toMatchObject({ mark: null, title: `On the board: In progress, changed ${said(2)}` });
    expect(detail(stalled.details, "On it")).toEqual({ label: "On it", kind: "people", people: [{ name: "Account A", agent: true }], none: "No one yet" });

    const line: NowLine = { symbol: "wt", words: "Stuck: no activity for 4 hours", who: "person", action: { kind: "stall" } };
    const led = itemData(issue({ state: "in_progress" }), facing({ stall, now: line }), NOON);
    expect(led.state[0]?.presses).toEqual([]);
    expect(led.now).toMatchObject({ words: "Stuck: no activity for 4 hours", who: "A person acts next", presses: [{ kind: "release", issue: 11 }, { kind: "link", label: "Start another agent", href: "#agents" }] });

    const released = itemData(issue({ state: "backlog" }), facing({ stall: { ...stall, releasedAt: ago(3) } }), NOON);
    expect(released.state[1]).toMatchObject({ mark: { symbol: "idle", word: "Released" }, title: `Released ${said(3)}` });
  });

  it("answers a plan waiting for a yes on the Now line, where its card is", () => {
    const line: NowLine = { symbol: "wt", words: "Plan 12 waits for a yes", who: "owner", action: { kind: "card", plan: 12, card: 5, href: "/work#issue-11" } };
    const page = itemData(issue({ state: "backlog", priority: "P2" }), facing({ now: line }), NOON);
    expect(page.now).toMatchObject({ who: "The owner acts next", presses: [{ kind: "link", label: "Answer plan 12", href: "/work#issue-11" }] });
    // An incident's line is Investigate; a pull request has none.
    expect(itemData(issue(), facing({ now: { ...line, action: { kind: "investigate" } } }), NOON).now?.presses).toEqual([{ kind: "investigate", issue: 11 }]);
    expect(itemData(pullItem(), facing({ now: line }), NOON).now).toBeNull();
  });

  it("hands notes over with their words as the console's own HTML, oldest first, each naming its issue on an epic", () => {
    const note = (id: number, text: string, at: Date): Note => ({ id, at, issue: 12, kind: "finding", text, login: "pdcarlson", label: "Account A", sessionId: null });
    const page = itemData(issue(), facing({ notes: [note(2, "Second <b>", ago(1)), note(1, "First", ago(2))], notesWithIssue: true }), NOON);
    expect(page.notes.map((one) => one.key)).toEqual(["1", "2"]);
    expect(page.notes[1]).toMatchObject({ by: "Account A", agent: true, chip: "Finding", issue: { number: 12, href: "/issues/12" }, when: alone(1) });
    expect(page.notes[1]?.html).toContain("Second &lt;b&gt;");
    expect(itemData(issue(), facing({ notes: [note(1, "Only", ago(2))] }), NOON).notes[0]?.issue).toBeNull();
  });

  it("hands a title, a body and a name over as text, for the page to draw as text", () => {
    const page = itemData(issue({ title: "<script>x</script>", body: "", author: "<b>me</b>", askedBy: "Shawn", askedByAuthor: false }), facing(), NOON);
    expect(page.title).toBe("<script>x</script>");
    expect(page.byline).toEqual({ author: "<b>me</b>", words: `opened this for Shawn, ${said(48)}` });
    expect(page.description).toEqual({ title: "Description", html: null, empty: "Nothing was written." });
  });
});

describe("a pull request's page (#7400)", () => {
  it("says its checks, review, base and queue, with the failed checks by name", () => {
    const page = itemData(pullItem({ checks: { total: 10, passed: 8, failed: 2, running: 0, failedNames: ["lint", "test"] }, mergeableState: "unstable", review: "approved", inQueue: false, autoMerge: true }), facing(), NOON);
    expect(page.kind).toBe("Pull request");
    expect(page.home).toBe("/work");
    expect(page.merge?.title).toBe("Not ready");
    expect(page.merge?.rows.map((row) => [row.title, row.detail, row.mark?.word])).toEqual([
      ["Checks", "2 of 10 failed: lint, test", "Failed"],
      ["Review", "Approved", "Approved"],
      ["Into main", "No conflict", "No conflict"],
      ["Merge queue", "GitHub merges it once it may", "Not in the queue"],
    ]);
    expect(page.merge?.read).toBe(`Read from GitHub ${said(0.1)}`);
    expect(page.linked).toMatchObject({ title: "Closes", rows: [{ title: "Sign-in page", number: 11, href: "/issues/11" }] });
    expect(detail(page.details, "Changes")).toEqual({ label: "Changes", kind: "changes", added: "+1,200", removed: "−40", files: "in 12 files" });
    expect(detail(page.details, "Branch")).toEqual({ label: "Branch", kind: "mono", value: "claude/sign-in" });
    expect(detail(page.details, "On it")).toBeUndefined();
    // Only a comment is made on a pull request.
    expect(page.ending).toEqual({ close: false, reopen: false });
    expect(page.priority).toBeNull();
  });

  it("says a conflict with Fix conflicts on its row, and the press's chip once pressed", () => {
    const conflicted = pullItem({ mergeable: false, mergeableState: "dirty" });
    const fixing = itemData(conflicted, facing({ fixes: new Map([[40, { kind: "fix", job: "fix_conflicts" }]]) }), NOON);
    expect(fixing.merge?.rows[2]).toMatchObject({ title: "Into main", detail: "Conflicts with main", mark: { symbol: "bad", word: "Conflict" }, presses: [{ kind: "fix", fix: { pull: 40, label: "Fix conflicts", job: "fix_conflicts" } }] });
    expect(fixing.merge?.rows[0]?.presses).toEqual([]);

    const pressed = itemData(
      conflicted,
      facing({ fixes: new Map([[40, { kind: "pressed", job: "fix_conflicts", again: false, press: { state: "working", words: "Fixing conflicts in Account A", symbol: "run", href: "/work#row-3", open: true } }]]) }),
      NOON,
    );
    expect(pressed.merge?.rows[2]).toMatchObject({ mark: { symbol: "run", word: "Fixing conflicts in Account A" }, presses: [{ kind: "chip", chip: { words: "Fixing conflicts in Account A", href: "/work#row-3" }, again: null }] });
  });

  it("says a draft as a draft, one behind its base, one never read, and what GitHub has not said", () => {
    expect(itemData(pullItem({}, "draft"), facing(), NOON).merge?.title).toBe("Draft");
    expect(itemData(pullItem({ mergeableState: "behind" }), facing(), NOON).merge?.rows[2]).toMatchObject({ mark: { symbol: "wt" }, detail: "No conflict, behind main" });
    expect(itemData(pullItem({ mergeable: null, mergeableState: "unknown" }), facing(), NOON).merge?.rows[2]?.detail).toBe("GitHub has not said whether it conflicts");
    expect(itemData(pullItem({ checks: { total: 10, passed: 6, failed: 0, running: 4, failedNames: [] } }), facing(), NOON).merge?.rows[0]).toMatchObject({ mark: { symbol: "run" }, detail: "6 of 10 passed, the rest running" });
    expect(itemData(pullItem(null), facing(), NOON).merge).toEqual({
      title: "Merging",
      rows: [expect.objectContaining({ title: "Not read from GitHub yet", detail: "Its checks and review are read within a few minutes of a change." })],
      read: null,
    });
    expect(itemData(pullItem({}, "merged"), facing(), NOON).merge).toBeNull();
  });
});

describe("an issue's Agents section (#7400)", () => {
  const account = (label: string, over: Partial<Account> = {}): Account =>
    ({ githubId: 1, login: "pdcarlson", label, ready: true, planRoom: 3, room: 3, limitUntil: null, silentSince: null, working: [], signedIn: true, ...over }) as Account;
  const agents = (over: Partial<IssueAgents> = {}): IssueAgents => ({
    reader: { githubId: 1, login: "pdcarlson", owner: true },
    refusal: null,
    blockedBy: [],
    accounts: [account("Account A")],
    starts: [],
    plan: null,
    agents: [],
    warnings: [],
    live: null,
    answered: new Map(),
    queued: [],
    ...over,
  });

  it("plans first, then builds the plan once one waits, and says a live agent makes a start ask first", () => {
    const plan = agentsSection(agents(), NOON);
    expect(plan?.control).toEqual({
      kind: "menu",
      label: "Start an agent",
      choices: [
        { label: "Plan it, any free account", fields: { kind: "plan", account: "" }, disabled: false },
        { label: "Plan it in Account A", fields: { kind: "plan", account: "1:Account A" }, disabled: false },
      ],
    });
    expect(plan).toMatchObject({ count: 0, rows: [], empty: "None started." });

    const waiting = { id: 12, standing: { kind: "waiting" }, byLabel: "Account A", postedAt: ago(1) } as unknown as Plan;
    const build = agentsSection(agents({ plan: waiting, live: "Account B is on it." }), NOON);
    expect(build?.control).toMatchObject({ kind: "menu", label: "Build the plan" });
    expect(build?.control?.kind === "menu" ? build.control.choices.map((choice) => [choice.label, choice.fields]) : []).toEqual([
      ["Build the plan, any free account (asks first)", { kind: "build", account: "", plan: "12" }],
      ["Build the plan in Account A (asks first)", { kind: "build", account: "1:Account A", plan: "12" }],
      ["Plan it again (asks first)", { kind: "plan", account: "" }],
    ]);
  });

  it("waits in line when no account has room, and greys the full ones", () => {
    const full = agentsSection(agents({ accounts: [account("Account A", { planRoom: 0 })] }), NOON);
    expect(full?.control?.kind === "menu" ? full.control.choices : []).toEqual([
      { label: "Plan it, any free account (waits in line)", fields: { kind: "plan", account: "" }, disabled: false },
      { label: "Plan it in Account A", fields: { kind: "plan", account: "1:Account A" }, disabled: true },
    ]);
  });

  it("says Blocked by in place of the start, leads to Starting agents without an account, and is not drawn when nothing can be or was started", () => {
    expect(agentsSection(agents({ refusal: "Blocked by #12.", blockedBy: [12, 13, 14] }), NOON)?.control).toEqual({
      kind: "blocked",
      lead: "Blocked by",
      first: { number: 12, href: "/issues/12" },
      rest: " and 2 more",
      all: "Blocked by #12, #13, #14",
    });
    expect(agentsSection(agents({ accounts: [] }), NOON)?.control).toEqual({ kind: "setup", label: "Start an agent", href: "/settings/accounts", why: "No Claude account can be started yet" });
    expect(agentsSection(agents({ refusal: "It is closed." }), NOON)).toBeNull();
  });

  it("says before a press what the accounts lack, each warning leading to Starting agents", () => {
    const warned = agentsSection(agents({ warnings: [{ connector: "Mobbin", reported: [], unlisted: [{ githubId: 1, label: "Account A" }] }] }), NOON);
    expect(warned?.warnings).toEqual([{ words: "Needs the Mobbin connector, by its words. Account A did not list it.", href: "/settings/accounts#account-1-Account-A" }]);
  });
});

describe("an item's comments and New issue (#7400)", () => {
  it("hands comments over as the console's own HTML, says when later ones are left out, and why none are shown", () => {
    const read = commentsData({ comments: [{ author: "Shawn", body: "Looks <i>good</i>", at: ago(1) }], more: true }, NOON);
    expect(read.rows[0]).toMatchObject({ author: "Shawn", when: alone(1) });
    expect(read.rows[0]?.html).toContain("Looks &lt;i&gt;good&lt;/i&gt;");
    expect(read.more).toBe("Later comments are not shown here.");
    expect(commentsData(null, NOON).problem).toBe("The console is not connected to GitHub, so comments are not shown.");
    expect(commentsData({ problem: "GitHub did not answer." }, NOON).problem).toBe("Comments could not be read just now: GitHub did not answer.");
  });

  it("offers the epics, areas, priorities and kinds an issue can be filed with, and why it cannot be", () => {
    const data = newIssueData({ areas: ["area:console"], epics: [{ number: 10, title: "The console" }] }, "Paul", { can: false, why: "The console is not connected to GitHub" });
    expect(data).toMatchObject({ can: false, why: "The console is not connected to GitHub", asker: "Paul", home: "/roadmap?tab=issues" });
    expect(data.where.map((one) => one.value)).toEqual(["triage", "backlog"]);
    expect(data.epics).toEqual([
      { value: "", word: "No epic" },
      { value: "10", word: "The console" },
    ]);
    expect(data.areas[1]).toEqual({ value: "area:console", word: "console" });
    expect(data.priorities.map((one) => one.word)).toEqual(["No priority", "Urgent", "High", "Normal", "Low"]);
    expect(data.kinds.map((one) => one.word)).toEqual(["No kind", "Bug", "Enhancement"]);
  });
});
