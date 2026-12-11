import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { RoadmapData, RoadmapEpic, ShellData, TriageData, WorkData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", work: 0, incident: false, agents: [], moreAgents: 0 };

const epic = (number: number, over: Partial<RoadmapEpic> = {}): RoadmapEpic => ({
  number,
  title: `Epic ${number}`,
  href: `/issues/${number}`,
  go: null,
  bar: {
    segments: [
      { key: "done", count: 1 },
      { key: "review", count: 0 },
      { key: "building", count: 0 },
      { key: "ready", count: 1 },
    ],
    total: 2,
    words: "1 of 2 done, 1 ready",
  },
  done: "1/2",
  finished: [
    { label: "December 6", value: 0 },
    { label: "December 7", value: 2 },
  ],
  week: "▲ 2 this week",
  agents: null,
  pulls: null,
  stuck: null,
  idle: "Idle 9 days",
  next: { kind: "start", issue: number + 1, title: `Step ${number + 1}`, why: "first free step in the epic's order", href: `/issues/${number + 1}` },
  ...over,
});

const DATA: RoadmapData = {
  copied: true,
  notCopied: "Nothing has been copied from GitHub yet. Health says why.",
  owner: true,
  tabs: [
    { tab: "active", word: "Active", count: 3 },
    { tab: "quiet", word: "Idle", count: 1 },
    { tab: "finished", word: "Finished", count: 1 },
    { tab: "triage", word: "To triage", count: 3 },
  ],
  legend: [
    { key: "done", word: "done" },
    { key: "review", word: "in review" },
    { key: "building", word: "building" },
    { key: "ready", word: "ready" },
  ],
  tiles: {
    moving: { value: 3, word: "Epics moving", trend: [{ label: "December 7", value: 4 }] },
    agents: { value: 1, word: "Agents on them", names: ["Account A"] },
    ready: { value: 1, word: "Ready to merge", href: "/work", button: "Open Work" },
    stuck: { value: 3, word: "Stuck", button: "See what is stuck", href: "/work#needs_you" },
  },
  active: [
    epic(10, { stuck: { count: 2, words: "2 stuck", href: "/work#needs_you" } }),
    epic(20, { next: { kind: "ready", words: "#22 is ready to merge", pull: 22, href: "/work", button: "Open Work" } }),
    epic(30, {
      next: {
        kind: "blocked",
        issue: 31,
        title: "The flip",
        href: "/issues/31",
        chip: { lead: "Blocked by", first: { number: 32, href: "/issues/32" }, rest: " and 8 more", all: "Blocked by #32, #33, #34, #35, #36, #37, #38, #39, #40" },
      },
    }),
  ],
  activeTotal: 3,
  quiet: [epic(50, { title: "Asleep", stuck: { count: 1, words: "1 stuck", href: "/work#needs_you" } })],
  quietTotal: 1,
  finished: [{ number: 60, title: "Long finished", href: "/issues/60", closed: "3 months ago" }],
  finishedTotal: 1,
  words: { quietNote: "Nothing moved in a week", noActive: "No epic moved this week.", noQuiet: "No epic is idle.", noFinished: "No epic is finished yet.", finishedNewest: null, finishedWord: "Finished", idleWord: "Idle" },
};

const TRIAGE: TriageData = {
  copied: true,
  notCopied: "Nothing has been copied from GitHub yet. Health says why.",
  rows: [
    { number: 81, title: "A new idea", href: "/issues/81", mark: { symbol: "dr", word: "Triage" }, detail: "#81 · Asked by Paul · Changed 2h ago", priority: { words: "No priority", value: null, clearable: true }, start: true, blockedBy: null },
    { number: 82, title: "[human] Rotate the key", href: "/issues/82", mark: { symbol: "hand", word: "By hand" }, detail: "#82 · Asked by Paul · Changed 1d ago", priority: { words: "Urgent", value: "P1", clearable: false }, start: false, blockedBy: null },
    { number: 83, title: "Waits on another", href: "/issues/83", mark: { symbol: "dr", word: "Triage" }, detail: "#83 · Asked by Paul · Changed 3h ago", priority: { words: "No priority", value: null, clearable: true }, start: false, blockedBy: "Blocked by #12" },
  ],
  empty: "Nothing waits for triage, and nothing is to be done by hand.",
  priorities: [
    { value: "P1", words: "Urgent" },
    { value: "P2", words: "High" },
    { value: "P3", words: "Normal" },
    { value: "P4", words: "Low" },
    { value: "none", words: "No priority" },
  ],
};

const WORK: WorkData = { atATime: 3, running: 0, owner: true, startAll: null, sections: [], synced: "Copied from GitHub 1m ago" };

/** The Roadmap at an address, with a console that answers presses with `said`. */
async function opened(at = "/roadmap", said: (path: string) => { status: number; body: unknown } = () => ({ status: 200, body: { notice: "Done" } }), data: RoadmapData = DATA) {
  const reads: Record<string, unknown> = {
    "/shell.json": SHELL,
    "/roadmap.json": data,
    "/roadmap.json?all=1": data,
    "/roadmap/triage.json": TRIAGE,
    "/work.json": WORK,
  };
  const asked = answer(reads, 200, (path) => said(path));
  liveStream();
  const drawn = drawApp(at);
  await screen.findByRole("heading", { level: 1, name: "Roadmap" });
  return { asked, ...drawn };
}

/** The toast tray, where every press says how it ended (#7647). */
const tray = () => within(screen.getByRole("log", { name: "Presses" }));

const posts = (asked: readonly string[]) => asked.filter((one) => one.startsWith("POST ")).map((one) => one.replace(/&?csrf=.*$/, "").trim());

describe("the Roadmap page (#7181)", () => {
  it("draws its tabs, four tiles and a card per active epic; Ready to merge leads to Work", async () => {
    await opened();
    const tabs = screen.getByRole("navigation", { name: "Roadmap views" });
    expect(within(tabs).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Active 3", "/roadmap"],
      ["Idle 1", "/roadmap?tab=quiet"],
      ["Finished 1", "/roadmap?tab=finished"],
      ["To triage 3", "/roadmap?tab=triage"],
    ]);
    expect(within(tabs).getByRole("link", { name: "Active 3" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByText("Ready to merge")).toBeTruthy();
    expect(screen.queryByText("Ready to land")).toBeNull();
    expect(screen.getAllByRole("link", { name: "Open Work" }).map((link) => link.getAttribute("href"))).toEqual(["/work", "/work"]);
    expect(screen.getAllByRole("article").map((card) => card.getAttribute("aria-labelledby"))).toEqual(["epic-10", "epic-20", "epic-30"]);
    const first = screen.getByRole("article", { name: "Epic 10" });
    expect(within(first).getByRole("img", { name: "1 of 2 done, 1 ready" })).toBeTruthy();
    // The weekly chart's days say their numbers when pointed at.
    expect(within(first).getByRole("img", { name: "December 7: Issues finished 2" })).toBeTruthy();
    expect(within(first).getByText("first free step in the epic's order", { exact: false })).toBeTruthy();
    // The segment bar is drawn with attributes only: no style written into the page.
    expect(document.body.innerHTML).not.toContain("style=");
    // A ready pull request reads "ready to merge" and links to Work, not GitHub.
    const second = screen.getByRole("article", { name: "Epic 20" });
    expect(within(second).getByText("#22 is ready to merge")).toBeTruthy();
    expect(within(second).getByRole("link", { name: "Open Work" }).getAttribute("href")).toBe("/work");
  });

  it("shows Blocked by in place of Start on a blocked Next, its first blocker a link", async () => {
    await opened();
    const card = screen.getByRole("article", { name: "Epic 30" });
    expect(within(card).queryByRole("button", { name: /Start a plan/ })).toBeNull();
    const chip = within(card).getByTitle("Blocked by #32, #33, #34, #35, #36, #37, #38, #39, #40");
    expect(chip.textContent).toBe("Blocked by #32 and 8 more");
    expect(within(chip).getByRole("link", { name: "#32" }).getAttribute("href")).toBe("/issues/32");
  });

  it("says where Start plan went, and stays on the Roadmap (#7420)", async () => {
    const { asked, router } = await opened("/roadmap", () => ({ status: 200, body: { notice: "#11 added · 3rd up next", href: "/work#row-12" } }));
    fireEvent.click(screen.getByRole("button", { name: "Start a plan on #11" }));
    expect(await tray().findByText("#11 added · 3rd up next")).toBeTruthy();
    expect(tray().getByText("Sent: Start a plan on #11")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/roadmap");
    expect(posts(asked)).toEqual(["POST /issues/11/start kind=plan&account="]);
  });

  it("says a refused start in its toast, with Retry", async () => {
    await opened("/roadmap", () => ({ status: 409, body: { problem: "#11 is closed." } }));
    fireEvent.click(screen.getByRole("button", { name: "Start a plan on #11" }));
    expect(await tray().findByText("Not started. #11 is closed.")).toBeTruthy();
    expect(tray().getByRole("button", { name: "Retry: Start a plan on #11" })).toBeTruthy();
  });

  it("keeps the page live while one start is on its way: another epic's Start plan still posts (#7647)", async () => {
    const twoStarts = { ...DATA, active: [epic(10), epic(40)] };
    const held: { release?: () => void } = {};
    const { asked } = await opened("/roadmap", undefined, twoStarts);
    const answered = globalThis.fetch;
    // The first start hangs until released; the answer table answers the rest.
    vi.stubGlobal("fetch", (input: string, init?: RequestInit) =>
      input === "/issues/11/start"
        ? new Promise<Response>((resolve) => {
            held.release = () => resolve(new Response(JSON.stringify({ notice: "#11 added · 1st up next" }), { status: 200 }));
          })
        : answered(input, init),
    );
    fireEvent.click(screen.getByRole("button", { name: "Start a plan on #11" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Start a plan on #11" }).getAttribute("aria-busy")).toBe("true"));
    const other = screen.getByRole("button", { name: "Start a plan on #41" }) as HTMLButtonElement;
    expect(other.disabled).toBe(false);
    fireEvent.click(other);
    await waitFor(() => expect(posts(asked)).toEqual(["POST /issues/41/start kind=plan&account="]));
    held.release?.();
    expect(await tray().findByText("#11 added · 1st up next")).toBeTruthy();
  });

  it("lists idle epics with Park for the owner, and the finished ones as links", async () => {
    const { asked } = await opened("/roadmap?tab=quiet", () => ({ status: 200, body: { notice: "Parked #50" } }));
    const idle = await screen.findByRole("region", { name: "Idle" });
    expect(within(idle).getByRole("link", { name: "Asleep" }).getAttribute("href")).toBe("/issues/50");
    expect(within(idle).getByText("Idle 9 days")).toBeTruthy();
    // Its stuck chip leads to Work's Needs you, where the stuck rows are (#7646).
    expect(within(idle).getByRole("link", { name: "1 stuck" }).getAttribute("href")).toBe("/work#needs_you");
    fireEvent.click(within(idle).getByRole("button", { name: "Park #50" }));
    expect(await tray().findByText("Parked #50")).toBeTruthy();
    expect(posts(asked)).toEqual(["POST /roadmap/50/park"]);
  });

  it("shows an epic's go, with Revoke only where the reader may take it back (#7017)", async () => {
    const withGo = { ...DATA, active: DATA.active.map((one) => (one.number === 10 ? { ...one, go: { words: "Go by octo-owner, December 10", revoke: true } } : one.number === 20 ? { ...one, go: { words: "Go by octo-mate, December 9", revoke: false } } : one)) };
    const { asked } = await opened("/roadmap", () => ({ status: 200, body: { notice: "Revoked the go on #10" } }), withGo);
    const ten = await screen.findByRole("article", { name: "Epic 10" });
    expect(within(ten).getByText("Go by octo-owner, December 10")).toBeTruthy();
    expect(within(screen.getByRole("article", { name: "Epic 20" })).queryByRole("button", { name: /Revoke/ })).toBeNull();
    fireEvent.click(within(ten).getByRole("button", { name: "Revoke the go on #10" }));
    expect(await screen.findByText("Revoked the go on #10")).toBeTruthy();
    expect(posts(asked)).toEqual(["POST /roadmap/10/revoke-go"]);
  });

  it("offers no Park to anyone but the owner", async () => {
    await opened("/roadmap?tab=quiet", undefined, { ...DATA, owner: false });
    await screen.findByRole("region", { name: "Idle" });
    expect(screen.queryByRole("button", { name: "Park #50" })).toBeNull();
  });

  it("says so when nothing has been copied yet", async () => {
    await opened("/roadmap", undefined, { ...DATA, copied: false });
    expect(await screen.findByText(/Nothing has been copied from GitHub yet/)).toBeTruthy();
    expect(screen.queryAllByRole("article")).toEqual([]);
  });
});

describe("what is stuck, and To triage (#7646)", () => {
  it("has no Stuck list: the tile and each epic's chip lead to Work's Needs you", async () => {
    await opened();
    expect(screen.queryByRole("region", { name: "Stuck" })).toBeNull();
    expect(screen.getByRole("link", { name: "See what is stuck" }).getAttribute("href")).toBe("/work#needs_you");
    expect(within(screen.getByRole("article", { name: "Epic 10" })).getByRole("link", { name: "2 stuck" }).getAttribute("href")).toBe("/work#needs_you");
  });

  it("sends a link to the old Stuck list to Work's Needs you", async () => {
    answer({ "/shell.json": SHELL, "/roadmap.json": DATA, "/work.json": WORK });
    liveStream();
    const { router } = drawApp("/roadmap?show=stuck&epic=10");
    await waitFor(() => expect(`${router.state.location.pathname}${router.state.location.hash}`).toBe("/work#needs_you"));
  });

  it("lists the issues in triage and the ones done by hand, each with its priority, and Start plan only on one in triage", async () => {
    await opened("/roadmap?tab=triage");
    const list = await screen.findByRole("region", { name: "To triage" });
    // The tabs come from the epics' own read, which may land after To triage's.
    expect(within(await screen.findByRole("navigation", { name: "Roadmap views" })).getByRole("link", { name: "To triage 3" }).getAttribute("aria-current")).toBe("page");
    expect(within(list).getByRole("link", { name: "A new idea" }).getAttribute("href")).toBe("/issues/81");
    expect(within(list).getByText("#81 · Asked by Paul · Changed 2h ago")).toBeTruthy();
    expect((within(list).getByRole("combobox", { name: "Priority of #81: No priority" }) as HTMLSelectElement).value).toBe("none");
    expect((within(list).getByRole("combobox", { name: "Priority of #82: Urgent" }) as HTMLSelectElement).value).toBe("P1");
    expect(within(list).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Start a plan on #81"]);
    expect(within(list).getByRole("img", { name: "By hand" })).toBeTruthy();
    // "No priority" is offered only on an issue still in triage; a blocked one says so in place of Start plan.
    const options = (number: number, words: string) => [...within(list).getByRole("combobox", { name: `Priority of #${number}: ${words}` }).querySelectorAll("option")].map((one) => one.value);
    expect(options(81, "No priority")).toEqual(["P1", "P2", "P3", "P4", "none"]);
    expect(options(82, "Urgent")).toEqual(["P1", "P2", "P3", "P4"]);
    expect(within(list).getByText("Blocked by #12")).toBeTruthy();
    // The epics are not drawn on this tab.
    expect(screen.queryAllByRole("article")).toEqual([]);
  });

  it("sets a priority and starts a plan from To triage, each said on the page", async () => {
    const said = (path: string) =>
      path.endsWith("/priority") ? { status: 200, body: { notice: "Priority set on #82" } } : { status: 200, body: { notice: "#81 added · 2nd up next", href: "/work#row-9" } };
    const { asked, router } = await opened("/roadmap?tab=triage", said);
    const list = await screen.findByRole("region", { name: "To triage" });
    fireEvent.change(within(list).getByRole("combobox", { name: "Priority of #82: Urgent" }), { target: { value: "P3" } });
    expect(await tray().findByText("Priority set on #82")).toBeTruthy();
    fireEvent.click(await within(list).findByRole("button", { name: "Start a plan on #81" }));
    expect(await tray().findByText("#81 added · 2nd up next")).toBeTruthy();
    expect(router.state.location.search).toBe("?tab=triage");
    expect(posts(asked)).toEqual(["POST /issues/82/priority priority=P3", "POST /issues/81/start kind=plan&account="]);
  });

  it("says a refused priority in its toast", async () => {
    await opened("/roadmap?tab=triage", () => ({ status: 422, body: { problem: "That priority is not one the tracker has." } }));
    const list = await screen.findByRole("region", { name: "To triage" });
    fireEvent.change(within(list).getByRole("combobox", { name: "Priority of #81: No priority" }), { target: { value: "P2" } });
    expect(await tray().findByText("Priority not set on #81. That priority is not one the tracker has.")).toBeTruthy();
  });

  it("says nothing has been copied yet on To triage, not that nothing waits", async () => {
    answer({ "/shell.json": SHELL, "/roadmap.json": DATA, "/roadmap/triage.json": { ...TRIAGE, copied: false, rows: [] } });
    liveStream();
    drawApp("/roadmap?tab=triage");
    expect(await screen.findByText(/Nothing has been copied from GitHub yet/)).toBeTruthy();
    expect(screen.queryByText(TRIAGE.empty)).toBeNull();
  });
});
