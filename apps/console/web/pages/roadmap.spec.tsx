import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { RoadmapData, RoadmapEpic, ShellData, StuckRowData } from "../routes.js";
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

const stuckRow = (number: number, press: StuckRowData["press"], over: Partial<StuckRowData> = {}): StuckRowData => ({
  key: `stall-${number}`,
  number,
  title: `Stuck ${number}`,
  href: `/issues/${number}`,
  symbol: "wt",
  word: "Stuck",
  detail: `#${number} · Account A · No activity for 4 hours`,
  lines: ["Last said it was working", "Releases itself in 8 hours"],
  left: null,
  press,
  giveBack: null,
  ...over,
});

const ROWS: StuckRowData[] = [
  stuckRow(101, { fix: "restart", words: "Restart", path: "/inbox/stalls/101/restart" }, { giveBack: { fix: "give_back", words: "Give back", path: "/inbox/stalls/101/release" } }),
  stuckRow(102, { fix: "give_back", words: "Give back", path: "/inbox/stalls/102/release" }),
  stuckRow(401, { fix: "fix_checks", words: "Fix checks", path: "/pulls/401/fix" }, { key: "pull-401", symbol: "bad", href: "/pulls/401", lines: [] }),
];

const DATA: RoadmapData = {
  copied: true,
  notCopied: "Nothing has been copied from GitHub yet. Health says why.",
  owner: true,
  tabs: [
    { tab: "active", word: "Active", count: 3 },
    { tab: "quiet", word: "Idle", count: 1 },
    { tab: "finished", word: "Finished", count: 1 },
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
    stuck: { value: ROWS.length, word: "Stuck", button: "See what is stuck" },
  },
  active: [
    epic(10, { stuck: { count: 2, words: "2 stuck" } }),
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
  quiet: [epic(50, { title: "Asleep", stuck: { count: 1, words: "1 stuck" } })],
  quietTotal: 1,
  finished: [{ number: 60, title: "Long finished", href: "/issues/60", closed: "3 months ago" }],
  finishedTotal: 1,
  words: { quietNote: "Nothing moved in a week", noActive: "No epic moved this week.", noQuiet: "No epic is idle.", noFinished: "No epic is finished yet.", finishedNewest: null, finishedWord: "Finished", idleWord: "Idle" },
  stuck: { title: "Stuck", epic: null, rows: ROWS, empty: "Nothing is stuck.", usageWord: "Out of usage", usage: [{ number: 70, title: "Held", href: "/issues/70", detail: "#70 · Account B · Out of usage until Dec 1, 15:00" }] },
};

/** The Roadmap at an address, with a console that answers presses with `said`. */
async function opened(at = "/roadmap", said: (path: string) => { status: number; body: unknown } = () => ({ status: 200, body: { notice: "Done" } }), data: RoadmapData = DATA) {
  const reads: Record<string, unknown> = {
    "/shell.json": SHELL,
    "/roadmap.json": data,
    "/roadmap.json?all=1": data,
    "/roadmap.json?stuck=1": data,
    "/roadmap.json?stuck=1&epic=10": { ...data, stuck: { ...data.stuck, epic: { number: 10, title: "Epic 10", href: "/issues/10" }, rows: ROWS.slice(0, 2) } },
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
    ]);
    expect(within(tabs).getByRole("link", { name: "Active 3" }).getAttribute("aria-current")).toBe("page");
    // The tab stays marked with a list open on it, or every epic shown.
    fireEvent.click(screen.getByRole("link", { name: "See what is stuck" }));
    await screen.findByRole("region", { name: "Stuck" });
    expect(within(screen.getByRole("navigation", { name: "Roadmap views" })).getByRole("link", { name: "Active 3" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("link", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Stuck" })).toBeNull());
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

  it("opens the Stuck list on the page from the tile and from an epic's chip, with the tile's number of rows", async () => {
    const { router } = await opened();
    // The tile's button and the chip stay on this page: the list opens here, not on a page of its own.
    expect(screen.getByRole("link", { name: "See what is stuck" }).getAttribute("href")).toBe("/roadmap?show=stuck");
    const chip = within(screen.getByRole("article", { name: "Epic 10" })).getByRole("link", { name: "2 stuck" });
    expect(chip.getAttribute("href")).toBe("/roadmap?show=stuck&epic=10");
    fireEvent.click(screen.getByRole("link", { name: "See what is stuck" }));
    const list = await screen.findByRole("region", { name: "Stuck" });
    expect(router.state.location.search).toBe("?show=stuck");
    // One row per thing the tile counts, each with its fix; a claim's fix that is not a give back has Give back beside it.
    expect(within(list).getAllByRole("button").map((button) => button.textContent)).toEqual(["Restart", "Give back", "Give back", "Fix checks"]);
    expect(list.querySelectorAll(".r.t")).toHaveLength(DATA.tiles.stuck.value);
    expect(within(list).getByRole("link", { name: "Stuck 401" }).getAttribute("href")).toBe("/pulls/401");
    // The claims waiting on usage carry no press.
    expect(within(list).getByRole("link", { name: /Held/ }).getAttribute("href")).toBe("/issues/70");
    expect(within(list).getByRole("link", { name: "Close" }).getAttribute("href")).toBe("/roadmap");
  });

  it("cuts the Stuck list to an epic, with a way back to everything stuck", async () => {
    await opened("/roadmap?show=stuck&epic=10");
    const list = await screen.findByRole("region", { name: "Stuck" });
    expect(within(list).getAllByRole("button").map((button) => button.textContent)).toEqual(["Restart", "Give back", "Give back"]);
    expect(within(list).getByRole("link", { name: /Epic 10/ }).getAttribute("href")).toBe("/issues/10");
    expect(within(list).getByRole("link", { name: "All stuck" }).getAttribute("href")).toBe("/roadmap?show=stuck");
  });

  it("sends each fix to its own route, and each says what came of it on the Roadmap", async () => {
    const said = (path: string) =>
      path.endsWith("/restart") ? { status: 200, body: { notice: "#101 added · 1st up next", href: "/work#row-40" } } : path.endsWith("/release") ? { status: 200, body: { notice: "Released #102" } } : { status: 409, body: { problem: "Someone is on it." } };
    const { asked, router } = await opened("/roadmap?show=stuck", said);
    const list = await screen.findByRole("region", { name: "Stuck" });
    fireEvent.click(within(list).getByRole("button", { name: "Give back: #102" }));
    expect(await tray().findByText("Released #102")).toBeTruthy();
    fireEvent.click(within(list).getByRole("button", { name: "Fix checks: #401" }));
    expect(await tray().findByText("Not done on #401. Someone is on it.")).toBeTruthy();
    fireEvent.click(within(list).getByRole("button", { name: "Restart: #101" }));
    expect(await tray().findByText("#101 added · 1st up next")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/roadmap");
    expect(posts(asked)).toEqual(["POST /inbox/stalls/102/release", "POST /pulls/401/fix", "POST /inbox/stalls/101/restart"]);
  });

  it("lists idle epics with Park for the owner, and the finished ones as links", async () => {
    const { asked } = await opened("/roadmap?tab=quiet", () => ({ status: 200, body: { notice: "Parked #50" } }));
    const idle = await screen.findByRole("region", { name: "Idle" });
    expect(within(idle).getByRole("link", { name: "Asleep" }).getAttribute("href")).toBe("/issues/50");
    expect(within(idle).getByText("Idle 9 days")).toBeTruthy();
    // Its stuck chip opens the list on this tab, and Close comes back to it.
    expect(within(idle).getByRole("link", { name: "1 stuck" }).getAttribute("href")).toBe("/roadmap?tab=quiet&show=stuck&epic=50");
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
