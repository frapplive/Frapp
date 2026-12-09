import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { layersOf, placed, NODE_MIN } from "../kit/work-graph.js";
import type { InboxCard, ShellData, WorkData, WorkRow, WorkStop } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";
import { reordered } from "./work.js";

const SHELL: ShellData = { login: "octo-owner", inbox: 0, work: 3, incident: false, agents: [], moreAgents: 0 };

const track = (...states: WorkStop["state"][]): WorkStop[] => (["Plan", "Yes", "Build", "PR", "Checks", "Merged"] as const).map((name, index) => ({ name, state: states[index] ?? "ahead" }));

const CARD: InboxCard = {
  id: 7,
  issue: 1,
  title: "Issue 1",
  issueHref: "/issues/1",
  headline: "A thin scroll bar",
  question: "Build the plan for #1?",
  by: "Account A",
  askedAt: "2026-12-09T16:00:00Z",
  reason: "Small.",
  returned: null,
  carryOn: null,
  pull: null,
  changes: [],
  youWillSee: [],
  size: [],
  options: [
    { value: 1, label: "Build it as written", effect: "Starts the build.", recommended: true, builds: true, leads: "Lines up its build on Work" },
    { value: 2, label: "Hold", effect: "Starts nothing.", recommended: false, builds: false, leads: "Starts nothing" },
  ],
  planHtml: "<p>The plan.</p>",
  answeredBy: null,
};

const row = (key: string, over: Partial<WorkRow> = {}): WorkRow => ({
  key,
  number: Number(key.split("-")[1]),
  title: `Title ${key}`,
  href: `/issues/${key.split("-")[1]}`,
  symbol: "plan",
  word: "Plan",
  detail: "Plan · Account A",
  track: track("now"),
  trackWords: "Plan now, Yes ahead, Build ahead, PR ahead, Checks ahead, Merged ahead",
  button: null,
  chip: null,
  place: null,
  row: null,
  start: null,
  pull: null,
  agentHref: null,
  menu: { move: false, startNow: false, confirm: null, remove: false, release: false },
  parent: null,
  chips: [],
  ...over,
});

const DATA: WorkData = {
  atATime: 3,
  running: 1,
  owner: true,
  synced: "Copied from GitHub 1m ago",
  sections: [
    {
      key: "needs_you",
      title: "Needs you",
      empty: "Nothing needs you.",
      folded: false,
      rows: [
        row("issue-1", { button: { kind: "review", card: CARD }, track: track("done", "yours"), row: 11 }),
        row("pull-40", { symbol: "pr_bad", word: "Needs a fix: Conflicts with main", button: { kind: "fix", pull: 40, press: { label: "Fix conflicts", job: "fix_conflicts" } }, pull: { number: 40, href: "/pulls/40", githubHref: "https://github.com/frapplive/Frapp/pull/40" } }),
        row("pull-41", { symbol: "pr_open", word: "Ready to merge", button: { kind: "merge", href: "https://github.com/frapplive/Frapp/pull/41" }, track: track("done", "done", "done", "done", "done", "yours"), pull: { number: 41, href: "/pulls/41", githubHref: "https://github.com/frapplive/Frapp/pull/41" } }),
      ],
    },
    {
      key: "running",
      title: "Running",
      empty: "Nothing is running.",
      folded: false,
      rows: [row("issue-4", { symbol: "agent", word: "Working · last call 1m ago", start: 90, row: 14, menu: { move: false, startNow: false, confirm: null, remove: false, release: true } })],
    },
    {
      key: "up_next",
      title: "Up next",
      empty: "Nothing is in line.",
      folded: false,
      rows: [
        row("issue-2", { place: 1, row: 12, menu: { move: true, startNow: true, confirm: null, remove: true, release: false } }),
        row("issue-3", { place: 2, row: 13, parent: "issue-2", chips: [{ number: 9, title: "Blocker nine", href: "/issues/9" }], menu: { move: true, startNow: true, confirm: "#3 waits for #2, which is still open. Start anyway?", remove: true, release: false } }),
      ],
    },
    { key: "done", title: "Done today", empty: "Nothing merged today.", folded: true, rows: [row("pull-43", { symbol: "pr_merged", word: "Merged" })] },
  ],
  graph: {
    nodes: [
      { key: "issue-2", number: 2, title: "Title issue-2", symbol: "plan", word: "Plan" },
      { key: "issue-3", number: 3, title: "Title issue-3", symbol: "plan", word: "Plan" },
      { key: "pull-43", number: 43, title: "Merged base", symbol: "pr_merged", word: "Merged" },
    ],
    edges: [
      { from: "issue-2", to: "issue-3", solid: false },
      { from: "pull-43", to: "issue-3", solid: true },
    ],
  },
};

/** Work at an address, with a console that answers presses with `said`. */
async function opened(at = "/work", said: (path: string) => { status: number; body: unknown } = () => ({ status: 200, body: { ok: true, notice: "Done" } }), data: WorkData = DATA) {
  const reads: Record<string, unknown> = { "/shell.json": SHELL, "/work.json": data };
  const asked = answer(reads, 200, (path) => said(path));
  liveStream();
  const drawn = drawApp(at);
  await screen.findByRole("heading", { level: 1, name: "Work" });
  return { asked, reads, ...drawn };
}

const posts = (asked: readonly string[]) => asked.filter((one) => one.startsWith("POST ")).map((one) => one.replace(/&?csrf=.*$/, "").replace(/&?once=[^&]*/, "").trim());
const rowEl = (key: string) => document.getElementById(key) as HTMLElement;

describe("the Work page (#7420)", () => {
  it("draws its sections in order, the slot dots, each row's track in words, and Done today folded", async () => {
    await opened();
    expect(screen.getAllByRole("heading", { level: 2 }).map((one) => one.textContent)).toEqual(["Needs you 3", "Running 1", "Up next 2"]);
    expect(document.querySelector("details.wfold summary")?.textContent).toBe("Done today 1");
    expect((document.querySelector("details.wfold") as HTMLDetailsElement).open).toBe(false);
    expect(screen.getByRole("img", { name: "1 of 3 at a time running" }).querySelectorAll(".slot.on")).toHaveLength(1);
    expect(within(rowEl("issue-1")).getByRole("img", { name: /^Plan done, Yes waits on you|Plan now/ })).toBeTruthy();
    expect(within(rowEl("issue-4")).getByRole("img", { name: "Working · last call 1m ago" })).toBeTruthy();
    // Up next is numbered in line order; a row that waits on the one above hangs under it, and the rest is a chip.
    expect(within(rowEl("issue-2")).getByLabelText("Place 1")).toBeTruthy();
    expect(rowEl("issue-3").classList.contains("tied")).toBe(true);
    const chip = within(rowEl("issue-3")).getByRole("link", { name: "Waits on #9 Blocker nine" });
    expect([chip.getAttribute("href"), chip.getAttribute("title")]).toEqual(["/issues/9", "Waits on #9 Blocker nine"]);
    expect(document.body.textContent).not.toMatch(/waits on #/i);
    expect(screen.getByText("Copied from GitHub 1m ago")).toBeTruthy();
  });

  it("opens the plan's card inside its row on Review, and an answer says where the build went there, never moving the page", async () => {
    const { asked, router } = await opened("/work", (path) => (path.endsWith("/answer") ? { status: 200, body: { href: "/work#row-11", notice: "#1 added · 2nd up next" } } : { status: 200, body: {} }));
    fireEvent.click(within(rowEl("issue-1")).getByRole("button", { name: "Review the plan: #1 Title issue-1" }));
    const card = screen.getByRole("article", { name: "A thin scroll bar" });
    expect(card.closest(".wrv")).not.toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: /Build it as written/ }));
    expect((await within(rowEl("issue-1")).findByRole("status")).textContent).toBe("#1 added · 2nd up next");
    expect(router.state.location.pathname).toBe("/work");
    expect(posts(asked)).toEqual(["POST /inbox/7/answer option=1"]);
  });

  it("starts a fix at once and draws its chip in the button's place; Merge opens GitHub in a new tab", async () => {
    const chip = { words: "Starting in Account A", symbol: "run" as const, href: "/work#row-50", open: true };
    // The next read says what the press's answer said: the chip, and no button while the fix is open.
    const after: WorkData = { ...DATA, sections: DATA.sections.map((section) => ({ ...section, rows: section.rows.map((one) => (one.key === "pull-40" ? { ...one, chip, button: null } : one)) })) };
    let reads: Record<string, unknown> = {};
    const drawn = await opened("/work", (path) => {
      if (path !== "/pulls/40/fix") return { status: 200, body: {} };
      reads["/work.json"] = after;
      return { status: 200, body: { press: chip, already: false, href: "/work#row-50" } };
    });
    reads = drawn.reads;
    const { asked, router } = drawn;
    fireEvent.click(within(rowEl("pull-40")).getByRole("button", { name: "Fix conflicts: #40 Title pull-40" }));
    expect(await within(rowEl("pull-40")).findByText("Starting in Account A")).toBeTruthy();
    expect(within(rowEl("pull-40")).queryByRole("button", { name: /Fix conflicts/ })).toBeNull();
    expect(posts(asked)).toEqual(["POST /pulls/40/fix back=%2Fpulls%2F40"]);
    const merge = within(rowEl("pull-41")).getByRole("link", { name: "Merge #41 on GitHub (new tab)" });
    expect([merge.getAttribute("href"), merge.getAttribute("target")]).toEqual(["https://github.com/frapplive/Frapp/pull/41", "_blank"]);
    expect(router.state.location.pathname).toBe("/work");
  });

  it("reorders Up next with the arrow keys on a grip, drawn at once and sent, and puts it back when refused", async () => {
    const { asked } = await opened("/work", (path) => (path === "/queue/13/move" ? { status: 403, body: { problem: "Only the owner reorders the line." } } : { status: 200, body: { ok: true } }));
    const grip = within(rowEl("issue-3")).getByRole("button", { name: /Reorder #3/ });
    fireEvent.keyDown(grip, { key: "ArrowUp" });
    expect((await screen.findByRole("alert")).textContent).toBe("Not moved. Only the owner reorders the line.");
    expect(posts(asked)).toEqual(["POST /queue/13/move to=before&before=12"]);
    await waitFor(() => expect([...document.querySelectorAll("#up_next .wr")].map((one) => one.id)).toEqual(["issue-2", "issue-3"]));
  });

  it("keeps Start now, Release and Remove in the ⋮ menu; Start now asks first on a row that waits on an open issue", async () => {
    const { asked } = await opened();
    fireEvent.click(within(rowEl("issue-3")).getByRole("button", { name: "More for #3 Title issue-3" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Start now" }));
    const question = screen.getByRole("group", { name: "Start #3 Title issue-3 now?" });
    expect(within(question).getByText("#3 waits for #2, which is still open. Start anyway?")).toBeTruthy();
    fireEvent.click(within(question).getByRole("button", { name: "Start anyway: #3 Title issue-3" }));
    expect(await within(rowEl("issue-3")).findByText("Done")).toBeTruthy();
    fireEvent.click(within(rowEl("issue-4")).getByRole("button", { name: "More for #4 Title issue-4" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Release its slot" }));
    await waitFor(() => expect(posts(asked)).toEqual(["POST /queue/13/start-now again=1", "POST /queue/start/90/release"]));
  });

  it("lands on a row from `#row-N` or `#issue-N`, and opens Done today when a link names a row in it", async () => {
    await opened("/work#row-12");
    expect(rowEl("issue-2").classList.contains("hit")).toBe(true);
    expect((document.querySelector("details.wfold") as HTMLDetailsElement).open).toBe(false);
  });

  it("opens Done today when the link names a row in it", async () => {
    await opened("/work#pull-43");
    expect((document.querySelector("details.wfold") as HTMLDetailsElement).open).toBe(true);
    expect(rowEl("pull-43").classList.contains("hit")).toBe(true);
  });

  it("moves a row down with ArrowDown and by a drop on another row, drawn at once and sent", async () => {
    const { asked } = await opened();
    fireEvent.keyDown(within(rowEl("issue-2")).getByRole("button", { name: /Reorder #2/ }), { key: "ArrowDown" });
    await waitFor(() => expect(posts(asked)).toEqual(["POST /queue/12/move to=end"]));
    // A drop on the upper half of a row puts the dragged one right above it (jsdom has no layout, so every drop is on the upper half).
    const target = rowEl("issue-2");
    fireEvent.dragStart(rowEl("issue-3"), { dataTransfer: { effectAllowed: "", setData: () => undefined } });
    fireEvent.dragOver(target, { clientY: 0 });
    fireEvent.drop(target);
    await waitFor(() => expect(posts(asked)).toEqual(["POST /queue/12/move to=end", "POST /queue/13/move to=before&before=12"]));
  });

  it("draws the graph view at real pixel size, solid once merged and dashed while open, each node leading to its row", async () => {
    await opened("/work?view=graph");
    const nodes = screen.getByRole("list", { name: "Work and what it waits on" });
    expect(within(nodes).getByRole("link", { name: "Title issue-3, waits on #2, #43" }).getAttribute("href")).toBe("/work#issue-3");
    expect(document.querySelectorAll(".wge path.solid")).toHaveLength(1);
    expect(document.querySelectorAll(".wge path.open")).toHaveLength(1);
    const svg = document.querySelector(".wge") as SVGSVGElement;
    expect(svg.getAttribute("viewBox")).toBeNull();
    expect(Number(svg.getAttribute("width"))).toBeGreaterThan(0);
  });
});

describe("the graph's layout", () => {
  it("puts each node right of everything it waits on, and never draws a node narrower than its minimum", () => {
    expect(Object.fromEntries(layersOf(DATA.graph))).toEqual({ "issue-2": 0, "issue-3": 1, "pull-43": 0 });
    const drawn = placed(DATA.graph, 200);
    expect(drawn.node).toBe(NODE_MIN);
    expect(drawn.at.get("issue-3")?.x).toBeGreaterThan((drawn.at.get("issue-2")?.x ?? 0) + NODE_MIN);
  });
});

describe("a reorder drawn before the server answers", () => {
  it("moves one row to the top, the end, or right above another", () => {
    const line = [{ row: 1 }, { row: 2 }, { row: 3 }];
    expect(reordered(line, 3, { to: "top" }).map((one) => one.row)).toEqual([3, 1, 2]);
    expect(reordered(line, 1, { to: "end" }).map((one) => one.row)).toEqual([2, 3, 1]);
    expect(reordered(line, 3, { to: "before", before: 2 }).map((one) => one.row)).toEqual([1, 3, 2]);
    expect(reordered(line, 9, { to: "top" }).map((one) => one.row)).toEqual([1, 2, 3]);
  });
});
