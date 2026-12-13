import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { resetWords } from "../kit/meter.js";

import { WORK_SECTIONS } from "../routes.js";
import type { DecisionCard, ShellData, WorkData, WorkRow, WorkStop } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";
import { reordered } from "./work.js";

const SHELL: ShellData = { login: "octo-owner", work: 3, incident: false, agents: [], moreAgents: 0 };

const track = (...states: WorkStop["state"][]): WorkStop[] => (["Plan", "Yes", "Build", "PR", "Checks", "Merged"] as const).map((name, index) => ({ name, state: states[index] ?? "ahead" }));

const CARD: DecisionCard = {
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
  claims: [],
  claimsMissing: null,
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
  mark: null,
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
  run: null,
  go: null,
  ...over,
});

const DATA: WorkData = {
  atATime: 3,
  running: 1,
  owner: true,
  startAll: null,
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
      rows: [
        row("issue-4", {
          symbol: "agent",
          word: "Working · last call 1m ago",
          start: 90,
          row: 14,
          menu: { move: false, startNow: false, confirm: null, remove: false, release: true },
          pull: { number: 44, href: "/pulls/44", githubHref: "https://github.com/frapplive/Frapp/pull/44" },
          run: { mark: "build", word: "Building", step: { at: 3, of: 6, name: "Write the tests" }, where: "Account A · 1 h 10 min", continuesAt: null, checks: { passed: 26, total: 27, running: 1, failed: 0 } },
        }),
      ],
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
    // The fixture is in the server's order (`WORK_SECTIONS`, #7778: Needs you first), so the page and the constant can't drift apart.
    expect(DATA.sections.map((one) => one.key)).toEqual(WORK_SECTIONS.filter((key) => DATA.sections.some((one) => one.key === key)));
    expect(screen.getAllByRole("heading", { level: 2 }).map((one) => one.textContent)).toEqual(["Needs you 3", "Running 1", "Up next 2"]);
    expect(document.querySelector("details.wfold summary")?.textContent).toBe("Done today 1");
    expect((document.querySelector("details.wfold") as HTMLDetailsElement).open).toBe(false);
    expect(screen.getByRole("img", { name: "1 of 3 at a time running" }).querySelectorAll(".slot.on")).toHaveLength(1);
    expect(within(rowEl("issue-1")).getByRole("img", { name: /^Plan done, Yes waits on you|Plan now/ })).toBeTruthy();
    expect(within(rowEl("issue-4")).getByRole("img", { name: "Building" })).toBeTruthy();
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
    expect(posts(asked)).toEqual(["POST /cards/7/answer option=1"]);
  });

  /** Work with the plan's card on #1 recommending a deep build (#7010), Deep off with this reason when given. */
  const deepData = (deepOff: string | null): WorkData => JSON.parse(JSON.stringify(DATA).replace('"id":7,', `"depth":${JSON.stringify({ recommended: "deep", deepOff })},"id":7,`)) as WorkData;

  it("starts a plan's build at the depth it recommends, which the reader may switch on its card (#7010)", async () => {
    const { asked } = await opened("/work", (path) => (path.endsWith("/answer") ? { status: 200, body: { href: "/work#row-11", notice: "#1 added" } } : { status: 200, body: {} }), deepData(null));
    fireEvent.click(within(rowEl("issue-1")).getByRole("button", { name: "Review the plan: #1 Title issue-1" }));
    const card = screen.getByRole("article", { name: "A thin scroll bar" });
    const depths = within(card).getByRole("group", { name: "Build depth" });
    expect(within(depths).getByRole("button", { name: /Deep/ }).getAttribute("aria-pressed")).toBe("true");
    expect(within(card).getByRole("button", { name: /Build it as written \(deep\)/ })).toBeTruthy();
    fireEvent.click(within(depths).getByRole("button", { name: "Standard" }));
    fireEvent.click(within(card).getByRole("button", { name: /^Build it as written/ }));
    await waitFor(() => expect(posts(asked)).toEqual(["POST /cards/7/answer option=1&depth=standard"]));
  });

  it("holds Deep off on a card, saying why, while no account has a deep task", async () => {
    await opened("/work", undefined, deepData("No Claude account has a deep task yet. Add one in Settings, Starting agents."));
    fireEvent.click(within(rowEl("issue-1")).getByRole("button", { name: "Review the plan: #1 Title issue-1" }));
    const depths = within(screen.getByRole("article", { name: "A thin scroll bar" })).getByRole("group", { name: "Build depth" });
    const deep = within(depths).getByRole("button", { name: /Deep/ }) as HTMLButtonElement;
    expect([deep.disabled, deep.title]).toEqual([true, "No Claude account has a deep task yet. Add one in Settings, Starting agents."]);
    expect(within(depths).getByRole("button", { name: "Standard" }).getAttribute("aria-pressed")).toBe("true");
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
    const toasts = screen.getByRole("log", { name: "Presses" });
    expect(await within(toasts).findByText("Only the owner reorders the line.")).toBeTruthy();
    expect(within(toasts).getByText("Not sent: Move #3 Title issue-3")).toBeTruthy();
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

  it("offers Move to another account only on a paused build, picks Any with room first, and sends the account picked (#7732)", async () => {
    const paused = row("issue-5", {
      symbol: "agent",
      start: 95,
      menu: { move: false, startNow: false, confirm: null, remove: false, release: false, moveAccount: { account: "Burner Account", person: "octo-owner" } },
      run: { mark: "paused", word: "Paused at Burner Account's limit", step: null, where: "Burner Account · 20 min", continuesAt: "2026-12-15T17:59:00Z", checks: null },
    });
    const data: WorkData = { ...DATA, sections: DATA.sections.map((section) => (section.key === "running" ? { ...section, rows: [...section.rows, paused] } : section)) };
    const account = (label: string, person: string, ready: boolean) => ({ anchor: label, label, person, symbol: "ok", word: ready ? "Ready" : "Needs setup", lines: [], days: null, daysWords: "", own: false, ready, stale: false, overwrites: null, presses: [], lastTest: null, deep: { ready: false, stale: false, lastTest: null } });
    const { asked, reads } = await opened("/work", undefined, data);
    reads["/settings/accounts.json"] = { accounts: [account("Burner Account", "octo-owner", true), account("Burner Account", "shawn", true), account("Shawn", "shawn", true), account("Spare", "octo-owner", false)] };
    // The running build that is not paused has no such item.
    fireEvent.click(within(rowEl("issue-4")).getByRole("button", { name: "More for #4 Title issue-4" }));
    expect(screen.queryByRole("menuitem", { name: "Move to another account…" })).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(within(rowEl("issue-5")).getByRole("button", { name: "More for #5 Title issue-5" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Move to another account…" }));
    const dialog = screen.getByRole("dialog", { name: "Move #5 Title issue-5 to another account" });
    const select = within(dialog).getByRole("combobox", { name: "Account to move it to" }) as HTMLSelectElement;
    await waitFor(() => expect([...select.options].map((one) => one.textContent)).toEqual(["Any with room", "Burner Account (shawn) · Ready", "Shawn (shawn) · Ready"]));
    expect(select.value).toBe("");
    fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));
    await waitFor(() => expect(posts(asked)).toEqual(["POST /queue/start/95/move"]));
    fireEvent.click(within(rowEl("issue-5")).getByRole("button", { name: "More for #5 Title issue-5" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Move to another account…" }));
    const again = screen.getByRole("dialog", { name: "Move #5 Title issue-5 to another account" });
    const picker = within(again).getByRole("combobox", { name: "Account to move it to" });
    await waitFor(() => expect((picker as HTMLSelectElement).options).toHaveLength(3));
    fireEvent.change(picker, { target: { value: "shawn/Shawn" } });
    fireEvent.click(within(again).getByRole("button", { name: "Move" }));
    await waitFor(() => expect(posts(asked)).toEqual(["POST /queue/start/95/move", "POST /queue/start/95/move account=Shawn&person=shawn"]));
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

  it("draws a running row as drawn (#7467): its moving mark, its plan's steps, its pull request on GitHub, its checks, where it runs", async () => {
    await opened();
    const running = rowEl("issue-4");
    expect(running.querySelector(".rmk.build")).not.toBeNull();
    expect(within(running).getByText("Building")).toBeTruthy();
    const steps = within(running).getByRole("img", { name: "step 3 of 6 · Write the tests" });
    expect([...steps.querySelectorAll("i")].map((one) => one.className)).toEqual(["d", "d", "n", "", "", ""]);
    expect(within(running).getByRole("link", { name: "Pull request #44 on GitHub (new tab)" }).getAttribute("href")).toBe("https://github.com/frapplive/Frapp/pull/44");
    expect(within(running).getByText("26/27 checks")).toBeTruthy();
    expect(within(running).getByText("Account A · 1 h 10 min")).toBeTruthy();
    // No track and no second "Build" on a running row: its state is said once.
    expect(running.querySelector(".trk")).toBeNull();
    expect(screen.queryByRole("link", { name: "Graph" })).toBeNull();
  });

  it("says when a paused start carries on, in place of its moving mark", async () => {
    const paused = { ...DATA, sections: DATA.sections.map((section) => (section.key === "running" ? { ...section, rows: section.rows.map((one) => ({ ...one, run: { mark: "paused" as const, word: "Paused at Account A's limit", step: null, where: "Account A · 2 h", continuesAt: "2026-12-10T04:20:00Z", checks: null } })) } : section)) };
    await opened("/work", undefined, paused);
    const running = rowEl("issue-4");
    expect(within(running).getByRole("img", { name: "Paused at Account A's limit" }).className).toBe("rmk paused");
    // In the reader's own time, as the bar's meters say their resets.
    expect(within(running).getByText(`Continues at ${resetWords("2026-12-10T04:20:00Z", Date.now())}`)).toBeTruthy();
  });
});

describe("fewer plan approvals on Work (#7017)", () => {
  it("offers Start all over Needs you, sends the cards it counted, and says what came of it in its toast once Needs you is gone", async () => {
    const offered: WorkData = { ...DATA, startAll: { count: 2, cards: [7, 8], label: "Start 2 builds", note: "Also gives #6 a go for its steps' plans" } };
    const after: WorkData = { ...DATA, sections: DATA.sections.filter((section) => section.key !== "needs_you") };
    let reads: Record<string, unknown> = {};
    const drawn = await opened(
      "/work",
      (path) => {
        if (path !== "/queue/build-all") return { status: 200, body: {} };
        reads["/work.json"] = after;
        return { status: 200, body: { ok: true, notice: "Started 1, 1 waits in line." } };
      },
      offered,
    );
    reads = drawn.reads;
    const needs = document.getElementById("needs_you") as HTMLElement;
    // A yes it gives that is an epic's go is said before the press.
    expect(within(needs).getByText("Also gives #6 a go for its steps' plans")).toBeTruthy();
    fireEvent.click(within(needs).getByRole("button", { name: "Start 2 builds: answer each plan with its recommended option. Also gives #6 a go for its steps' plans" }));
    expect(await within(screen.getByRole("log", { name: "Presses" })).findByText("Started 1, 1 waits in line.")).toBeTruthy();
    expect(posts(drawn.asked)).toEqual(["POST /queue/build-all cards=7%2C8"]);
    await waitFor(() => expect(document.getElementById("needs_you")).toBeNull());
  });

  it("draws no Start all when it is not offered", async () => {
    await opened();
    expect(screen.queryByRole("button", { name: /^Start \d+ builds?/ })).toBeNull();
  });

  it("says a step started on a go, with Hold for whoever may hold it", async () => {
    const onGo: WorkData = {
      ...DATA,
      sections: DATA.sections.map((section) => ({ ...section, rows: section.rows.map((one) => (one.key === "issue-4" ? { ...one, go: { words: "Started on octo-owner's go of #6", card: 31, hold: true } } : one)) })),
    };
    const { asked } = await opened("/work", undefined, onGo);
    const running = rowEl("issue-4");
    expect(within(running).getByText("Started on octo-owner's go of #6")).toBeTruthy();
    fireEvent.click(within(running).getByRole("button", { name: "Hold: #4 Title issue-4" }));
    await waitFor(() => expect(posts(asked)).toEqual(["POST /goes/card/31/hold"]));
    // Without the right to hold it, the line shows and the button does not.
    const quiet = { ...onGo, sections: onGo.sections.map((section) => ({ ...section, rows: section.rows.map((one) => (one.go ? { ...one, go: { ...one.go, hold: false } } : one)) })) };
    document.body.innerHTML = "";
    await opened("/work", undefined, quiet);
    expect(within(rowEl("issue-4")).queryByRole("button", { name: /^Hold/ })).toBeNull();
  });
});

describe("what was the Inbox's, on Work's Needs you (#7600)", () => {
  const QUESTION: DecisionCard = { ...CARD, id: 2, issue: 20, title: "Issue 20", issueHref: "/issues/20", headline: "Which name?", question: "Which name?", planHtml: null, options: [{ value: 1, label: "Short", effect: "Uses the short name.", recommended: true, builds: false, leads: "Hands the answer to the agent" }] };
  const waitRow = (key: string, over: Partial<WorkRow>): WorkRow => row(key, { track: [], trackWords: "", ...over });
  const WAITS: WorkData = {
    ...DATA,
    sections: [
      {
        key: "needs_you",
        title: "Needs you",
        empty: "Nothing needs you.",
        folded: false,
        rows: [
          waitRow("card-2", { number: 20, title: "Which name?", href: "/issues/20", mark: { symbol: "wt", word: "Question waits for an answer" }, button: { kind: "answer", card: QUESTION } }),
          waitRow("gaps-permission-comment-on-pull-requests", { number: 11, title: "Cannot reach Comment on pull requests", href: "/issues/11", mark: { symbol: "bad", word: "Stopped an agent" }, detail: "3 accounts hit it · permission", button: { kind: "grant", gaps: [3, 2, 1] } }),
          waitRow("stall-30", { number: 30, title: "Issue 30", href: "/issues/30", mark: { symbol: "bad", word: "Stuck" }, detail: "#30 · Account A · No activity for 5 hours", button: { kind: "restart", issue: 30 } }),
          waitRow("stall-32", { number: 32, title: "Issue 32", href: "/issues/32", mark: { symbol: "bad", word: "Stuck" }, detail: "#32 · Account A · No activity for 9 hours", button: { kind: "give_back", issue: 32 } }),
          // A piece of work that is stuck (#7646): its red mark in place of its symbol, its track still drawn, its own Fix.
          row("pull-41", { number: 41, title: "Pull 41", href: "/pulls/41", mark: { symbol: "bad", word: "Stuck" }, word: "Stuck · Conflicts with main", button: { kind: "fix", pull: 41, press: { label: "Fix conflicts", job: "fix_conflicts" } } }),
          waitRow("agent-s2", { number: 31, title: "Issue 31", href: "/agents/s2", mark: { symbol: "hand", word: "Blocked" }, button: { kind: "open", label: "Open agent", href: "/agents/s2" } }),
        ],
      },
      { key: "done", title: "Done today", empty: "Nothing merged or answered today.", folded: true, rows: [waitRow("answered-5", { number: 60, title: "Question 5?", href: "/issues/60", mark: { symbol: "ok", word: "Answered" }, detail: "Short · octo-owner" })] },
    ],
  };

  it("draws each row with its status mark and word, no track and no empty ⋮", async () => {
    await opened("/work", undefined, WAITS);
    for (const [key, word] of [
      ["card-2", "Question waits for an answer"],
      ["gaps-permission-comment-on-pull-requests", "Stopped an agent"],
      ["stall-30", "Stuck"],
    ]) {
      const one = rowEl(key as string);
      expect(within(one).getByRole("img", { name: word as string })).toBeTruthy();
      expect(one.querySelector(".trk")).toBeNull();
      expect(within(one).queryByRole("button", { name: /^More for/ })).toBeNull();
    }
    expect(rowEl("answered-5").textContent).toContain("Short · octo-owner");
    // A stuck piece of work is marked red on its own row, and keeps its track (#7646).
    expect(within(rowEl("pull-41")).getByRole("img", { name: "Stuck" })).toBeTruthy();
    expect(rowEl("pull-41").querySelector(".trk")).not.toBeNull();
  });

  it("draws what the person said under a go passed on from a chat: a link to their message, or their words (#7019)", async () => {
    const done = (rows: WorkRow[]): WorkData => ({ ...WAITS, sections: [{ key: "done", title: "Done today", empty: "Nothing merged or answered today.", folded: false, rows }] });
    await opened(
      "/work",
      undefined,
      done([
        waitRow("answered-6", { number: 61, title: "Build the plan for #61?", href: "/issues/61", mark: { symbol: "ok", word: "Answered" }, detail: "Picked in chat: Build it, relayed by Paul Personal", said: { href: "https://claude.ai/chat/abc" } }),
        waitRow("answered-7", { number: 62, title: "Build the plan for #62?", href: "/issues/62", mark: { symbol: "ok", word: "Answered" }, detail: "Picked in chat: Build it, relayed by Paul Personal", said: { words: "Go ahead" } }),
      ]),
    );
    const linked = within(rowEl("answered-6")).getByRole("link", { name: "their message" });
    expect(linked.getAttribute("href")).toBe("https://claude.ai/chat/abc");
    expect(rowEl("answered-6").textContent).toContain("Picked in chat: Build it, relayed by Paul Personal");
    expect(rowEl("answered-7").textContent).toContain("Said: “Go ahead”");
  });

  it("draws the Stitch section's lane chips and presses Review and Turn into issue, each saying what came of it on its row (#7758)", async () => {
    const stitchTrack = (states: WorkStop["state"][], names: readonly WorkStop["name"][]): WorkStop[] => names.map((name, index) => ({ name, state: states[index] ?? "ahead" }));
    const data: WorkData = {
      ...DATA,
      sections: [
        ...DATA.sections.filter((section) => section.key !== "done"),
        {
          key: "stitch",
          title: "Stitch",
          empty: "No pull request from Stitch is open.",
          folded: false,
          rows: [
            row("stitch-70", { number: 70, title: "Batch cache merges", symbol: "pr_open", word: "Not reviewed", button: { kind: "stitch_review", pull: 70, again: false }, lane: { word: "Core", title: "A full /diff-review. Decided by: packages/chat-core/src/cache.ts" }, track: stitchTrack(["done", "yours"], ["Lane", "Review", "Stitch", "Checks", "Merged"]) }),
            row("stitch-71", { number: 71, title: "Cache the access check", symbol: "pr_open", word: "Held · turn it into an issue", button: { kind: "stitch_issue", pull: 71 }, lane: { word: "Hold", title: "Never merged from Stitch." }, track: stitchTrack(["done", "yours"], ["Lane", "Issue", "Closed"]) }),
          ],
        },
      ],
    };
    const { asked } = await opened(
      "/work",
      (path) => {
        if (path === "/pulls/70/stitch-review") return { status: 200, body: { notice: "Review of #70 started in Account A." } };
        if (path === "/pulls/71/stitch-issue") return { status: 200, body: { notice: "Filed #900 from #71, in triage." } };
        return { status: 404, body: { problem: "No such press." } };
      },
      data,
    );
    expect(screen.getByRole("region", { name: "Stitch" })).toBeTruthy();
    expect(within(rowEl("stitch-70")).getByText("Core").getAttribute("title")).toContain("packages/chat-core/src/cache.ts");
    expect(within(rowEl("stitch-71")).getByText("Hold")).toBeTruthy();
    fireEvent.click(within(rowEl("stitch-70")).getByRole("button", { name: "Review: #70 Batch cache merges" }));
    expect(await within(rowEl("stitch-70")).findByText("Review of #70 started in Account A.")).toBeTruthy();
    fireEvent.click(within(rowEl("stitch-71")).getByRole("button", { name: "Turn into issue: #71 Cache the access check" }));
    expect(await within(rowEl("stitch-71")).findByText("Filed #900 from #71, in triage.")).toBeTruthy();
    expect(posts(asked)).toEqual(["POST /pulls/70/stitch-review", "POST /pulls/71/stitch-issue"]);
  });

  it("presses every button it added, each landing or posting where its label says", async () => {
    const { asked, router } = await opened(
      "/work",
      (path) => {
        if (path === "/cards/2/answer") return { status: 200, body: { notice: "Answer sent" } };
        if (path === "/gaps/granted") return { status: 200, body: { notice: "Marked granted" } };
        if (path === "/stalls/30/restart") return { status: 200, body: { notice: "#30 added · 1st up next", href: "/work#row-80" } };
        if (path === "/stalls/32/release") return { status: 200, body: { notice: "Released #32" } };
        return { status: 404, body: { problem: "No such press." } };
      },
      WAITS,
    );
    // Answer opens the question inside its row; an option answers it, and its toast says what came of it.
    fireEvent.click(within(rowEl("card-2")).getByRole("button", { name: "Answer the question: Which name?" }));
    const card = screen.getByRole("article", { name: "Which name?" });
    expect(card.closest(".wrv")).not.toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: /Short/ }));
    expect(await within(screen.getByRole("log", { name: "Presses" })).findByText("Answer sent")).toBeTruthy();
    // Granted marks every gap of the one row.
    fireEvent.click(within(rowEl("gaps-permission-comment-on-pull-requests")).getByRole("button", { name: "Granted: Cannot reach Comment on pull requests" }));
    await screen.findByText("Marked granted");
    // Restart gives the claim back with a fresh plan; Give back gives it back to the board (#7646).
    fireEvent.click(within(rowEl("stall-30")).getByRole("button", { name: /^Restart #30/ }));
    await screen.findByText("#30 added · 1st up next");
    fireEvent.click(within(rowEl("stall-32")).getByRole("button", { name: /^Give back #32/ }));
    await screen.findByText("Released #32");
    expect(posts(asked)).toEqual(["POST /cards/2/answer option=1", "POST /gaps/granted ids=3%2C2%2C1", "POST /stalls/30/restart", "POST /stalls/32/release"]);
    // Open leads where its label says, inside the app.
    expect(within(rowEl("agent-s2")).getByRole("link", { name: "Open agent" }).getAttribute("href")).toBe("/agents/s2");
    fireEvent.click(within(rowEl("agent-s2")).getByRole("link", { name: "Open agent" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/agents/s2"));
  });

  it("opens a question a link lands on (`/work#card-2`, where every link to a card now leads: #7385)", async () => {
    await opened("/work#card-2", undefined, WAITS);
    expect(await screen.findByRole("article", { name: "Which name?" })).toBeTruthy();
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

describe("presses that run side by side (#7647)", () => {
  /** Needs you with three plans to build again: Build on each is its own press. */
  const BUILDS: WorkData = { ...DATA, sections: [{ key: "needs_you", title: "Needs you", empty: "Nothing needs you.", folded: false, rows: [5, 6, 7].map((number) => row(`issue-${number}`, { button: { kind: "build", row: 20 + number }, row: 20 + number, menu: { move: false, startNow: false, confirm: null, remove: true, release: false } })) }] };

  /** Work whose presses wait until the spec answers them, one by one. */
  async function held(data: WorkData) {
    const reads: Record<string, unknown> = { "/shell.json": SHELL, "/work.json": data };
    const waiting = new Map<string, (response: Response) => void>();
    const asked: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (init?.method !== "POST") {
          asked.push(url);
          const body = reads[url];
          return new Response(JSON.stringify(body ?? {}), { status: body === undefined ? 404 : 200 });
        }
        asked.push(`POST ${url} ${String(init.body)}`);
        return new Promise<Response>((resolve) => waiting.set(url, resolve));
      }),
    );
    liveStream();
    drawApp("/work");
    await screen.findByRole("heading", { level: 1, name: "Work" });
    const give = (path: string, status: number, body: unknown) =>
      act(async () => {
        waiting.get(path)?.(new Response(JSON.stringify(body), { status }));
        await Promise.resolve();
      });
    return { asked, give, waiting };
  }

  const tray = () => screen.getByRole("log", { name: "Presses" });

  it("sends Build on three plans at once, draws each in line, keeps every button live, and each toast resolves", async () => {
    const { asked, give } = await held(BUILDS);
    for (const number of [5, 6, 7]) fireEvent.click(within(rowEl(`issue-${number}`)).getByRole("button", { name: `Build: #${number} Title issue-${number}` }));
    // All three are sent before any answer comes back.
    await waitFor(() => expect(posts(asked)).toEqual(["POST /queue/25/build", "POST /queue/26/build", "POST /queue/27/build"]));
    for (const number of [5, 6, 7]) {
      expect(within(tray()).getByText(`Sent: Build #${number} Title issue-${number}`)).toBeTruthy();
      expect(within(rowEl(`issue-${number}`)).getByText("In line")).toBeTruthy();
    }
    expect([...document.querySelectorAll("button")].filter((one) => one.disabled)).toEqual([]);
    // The rest of the page answers while they are on their way: a menu opens and Remove is sent too.
    fireEvent.click(within(rowEl("issue-5")).getByRole("button", { name: "More for #5 Title issue-5" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove" }));
    await waitFor(() => expect(posts(asked)).toContain("POST /queue/25/cancel"));
    await give("/queue/26/build", 200, { notice: "#6 added · 1st up next" });
    // #6's answer reads the page again, which has not changed yet: #5 and #7, still on their way, stay drawn in line.
    await waitFor(() => expect(asked.filter((one) => one === "/work.json").length).toBeGreaterThan(1));
    for (const number of [5, 7]) expect(within(rowEl(`issue-${number}`)).getByText("In line")).toBeTruthy();
    await give("/queue/25/build", 200, { notice: "#5 added · 2nd up next" });
    await give("/queue/27/build", 200, { notice: "#7 added · 3rd up next" });
    for (const number of [5, 6, 7]) expect(await within(tray()).findByText(`Sent: Build #${number} Title issue-${number}`)).toBeTruthy();
    expect(within(tray()).getByText("#6 added · 1st up next")).toBeTruthy();
  });

  it("keeps a Build whose post dropped but which landed: no Not sent, settled by its one-time value (#7787)", async () => {
    const reads: Record<string, unknown> = { "/shell.json": SHELL, "/work.json": BUILDS };
    const looked: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (init?.method === "POST") throw new TypeError("Failed to fetch");
        if (url.startsWith("/once.json")) {
          looked.push(url);
          return new Response(JSON.stringify({ state: "done" }), { status: 200 });
        }
        const body = reads[url];
        return new Response(JSON.stringify(body ?? {}), { status: body === undefined ? 404 : 200 });
      }),
    );
    liveStream();
    drawApp("/work");
    await screen.findByRole("heading", { level: 1, name: "Work" });
    fireEvent.click(within(rowEl("issue-6")).getByRole("button", { name: "Build: #6 Title issue-6" }));
    await waitFor(() => expect(looked.length).toBeGreaterThan(0));
    await waitFor(() => expect(within(rowEl("issue-6")).getByRole("button", { name: "Build: #6 Title issue-6" }).getAttribute("aria-busy")).toBeNull());
    expect(within(tray()).queryByText(/Not sent/)).toBeNull();
  });

  it("puts a refused Build's row back as it was, and its toast says why with Retry", async () => {
    const { give } = await held(BUILDS);
    fireEvent.click(within(rowEl("issue-6")).getByRole("button", { name: "Build: #6 Title issue-6" }));
    fireEvent.click(within(rowEl("issue-7")).getByRole("button", { name: "Build: #7 Title issue-7" }));
    expect(await within(rowEl("issue-6")).findByText("In line")).toBeTruthy();
    await give("/queue/26/build", 403, { problem: "Only the owner builds." });
    expect(await within(tray()).findByText("Not sent: Build #6 Title issue-6")).toBeTruthy();
    expect(within(tray()).getByText("Only the owner builds.")).toBeTruthy();
    expect(within(tray()).getByRole("button", { name: "Retry: Build #6 Title issue-6" })).toBeTruthy();
    // Only the refused row is put back; the other press, still on its way, stays drawn.
    expect(within(rowEl("issue-6")).getByRole("button", { name: "Build: #6 Title issue-6" })).toBeTruthy();
    expect(within(rowEl("issue-6")).queryByText("In line")).toBeNull();
    expect(within(rowEl("issue-7")).getByText("In line")).toBeTruthy();
    expect(within(tray()).getByText("Sent: Build #7 Title issue-7")).toBeTruthy();
  });

  it("takes a Granted row out of Needs you at once, and puts it back where it was when refused", async () => {
    const data: WorkData = { ...BUILDS, sections: [{ ...BUILDS.sections[0]!, rows: [row("gaps-a", { button: { kind: "grant", gaps: [3] } }), ...BUILDS.sections[0]!.rows] }] };
    const { give } = await held(data);
    fireEvent.click(within(rowEl("gaps-a")).getByRole("button", { name: "Granted: Title gaps-a" }));
    await waitFor(() => expect(rowEl("gaps-a")).toBeNull());
    await give("/gaps/granted", 403, { problem: "Only the owner marks it." });
    expect(await within(tray()).findByText("Not sent: Granted: Title gaps-a")).toBeTruthy();
    await waitFor(() => expect([...document.querySelectorAll("#needs_you .wr")].map((one) => one.id)).toEqual(["gaps-a", "issue-5", "issue-6", "issue-7"]));
  });

  it("offers no Retry when Start now is answered with a question, which is asked on its row", async () => {
    const data: WorkData = { ...BUILDS, sections: [{ ...BUILDS.sections[0]!, rows: [row("issue-5", { row: 25, menu: { move: false, startNow: true, confirm: null, remove: false, release: false } })] }] };
    const { give } = await held(data);
    fireEvent.click(within(rowEl("issue-5")).getByRole("button", { name: "More for #5 Title issue-5" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Start now" }));
    await give("/queue/25/start-now", 409, { confirm: true, problem: "#5 waits for #2, which is still open. Start anyway?" });
    expect(await screen.findByRole("group", { name: "Start #5 Title issue-5 now?" })).toBeTruthy();
    expect(within(tray()).getByText("Not sent: Start now #5 Title issue-5")).toBeTruthy();
    expect(within(tray()).queryByRole("button", { name: /^Retry/ })).toBeNull();
  });

  it("answers a plan's card while another row's press is still on its way", async () => {
    const data: WorkData = { ...DATA, sections: [{ ...BUILDS.sections[0]!, rows: [...BUILDS.sections[0]!.rows, ...DATA.sections[0]!.rows.slice(0, 1)] }] };
    const { asked, give } = await held(data);
    fireEvent.click(within(rowEl("issue-5")).getByRole("button", { name: "Build: #5 Title issue-5" }));
    fireEvent.click(within(rowEl("issue-1")).getByRole("button", { name: "Review the plan: #1 Title issue-1" }));
    fireEvent.click(within(screen.getByRole("article", { name: "A thin scroll bar" })).getByRole("button", { name: /Build it as written/ }));
    await waitFor(() => expect(posts(asked).sort()).toEqual(["POST /cards/7/answer option=1", "POST /queue/25/build"]));
    // The card closes at once; a refusal opens it again, saying why on it.
    expect(screen.queryByRole("article", { name: "A thin scroll bar" })).toBeNull();
    await give("/cards/7/answer", 409, { problem: "A newer plan was posted on #1." });
    const card = await screen.findByRole("article", { name: "A thin scroll bar" });
    expect(within(card).getByText("Not done. A newer plan was posted on #1.")).toBeTruthy();
  });

  it("opens a refused card again with what the reader typed still there", async () => {
    const { give } = await held(DATA);
    fireEvent.click(within(rowEl("issue-1")).getByRole("button", { name: "Review the plan: #1 Title issue-1" }));
    const card = screen.getByRole("article", { name: "A thin scroll bar" });
    fireEvent.change(within(card).getByRole("textbox", { name: "Your own answer to: A thin scroll bar" }), { target: { value: "Make it thinner" } });
    fireEvent.click(within(card).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(screen.queryByRole("article", { name: "A thin scroll bar" })).toBeNull());
    await give("/cards/7/answer", 409, { problem: "A newer plan was posted on #1." });
    const again = await screen.findByRole("article", { name: "A thin scroll bar" });
    expect((within(again).getByRole("textbox", { name: "Your own answer to: A thin scroll bar" }) as HTMLTextAreaElement).value).toBe("Make it thinner");
  });
});
