import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { IssueRowData, IssuesData, RoadmapData, ShellData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", inbox: 0, queue: 0, pulls: 0, incident: false, agents: [], moreAgents: 0 };

const HEAD = {
  copied: true,
  tabs: [
    { tab: "active", word: "Active", count: 2 },
    { tab: "quiet", word: "Idle", count: 1 },
    { tab: "finished", word: "Finished", count: 0 },
    { tab: "issues", word: "All issues", count: null },
  ],
} as unknown as RoadmapData;

const row = (number: number, over: Partial<IssueRowData> = {}): IssueRowData => ({
  number,
  title: `Issue ${number}`,
  href: `/issues/${number}`,
  symbol: "wt",
  word: "Backlog",
  chips: [],
  epic: { words: "None", none: true },
  on: { words: "No one yet", none: true },
  pull: { words: "None", none: true },
  askedBy: "Paul",
  changed: "2 hours ago",
  ...over,
});

const href = (query: string) => `/roadmap?tab=issues${query ? `&${query}` : ""}`;

const DATA: IssuesData = {
  copied: true,
  notCopied: "Nothing has been copied from GitHub yet. Health says why.",
  copiedAt: "Copied from GitHub 2 minutes ago",
  file: { href: "/issues/new", can: true, why: "" },
  words: { newIssue: "New issue", search: "Search issues", filter: "Filter", filterGroup: "Filter issues", clear: "Clear filters", allSections: "All sections", remove: "Remove the filter", more: "More for All issues" },
  github: [
    { label: "New issue on GitHub", href: "https://github.com/frapplive/Frapp/issues/new/choose" },
    { label: "Open the tracker on GitHub", href: "https://github.com/frapplive/Frapp/issues" },
  ],
  views: [
    { key: "by_hand", word: "By hand", count: "3", on: false, href: href("show=by_hand") },
    { key: "triage", word: "Triage", count: "4", on: false, href: href("show=triage") },
  ],
  menu: [
    {
      title: "Priority",
      choices: [
        { label: "Urgent", on: false, href: href("priority=P1") },
        { label: "High", on: false, href: href("priority=P2") },
      ],
    },
    { title: "On it", choices: [{ label: "No one yet", on: false, href: href("on=none") }] },
  ],
  chips: [],
  clear: null,
  allSections: null,
  columns: { issue: "Issue", epic: "Epic", on: "On it", pull: "Pull request", asked: "Asked by", changed: "Changed" },
  byHand: null,
  sections: [
    { key: "in_review", word: "In review", total: "1", rows: [row(11, { word: "In review", symbol: "mg", pull: { words: "#90", none: false } })], empty: "Nothing is in review.", more: null, headOnly: false },
    { key: "in_progress", word: "In progress", total: "0", rows: [], empty: "Nothing is in progress.", more: null, headOnly: false },
    {
      key: "backlog",
      word: "Backlog",
      total: "1,234",
      rows: [row(21, { chips: [{ words: "Stuck", bad: false }, { words: "Urgent", bad: false }] }), row(22, { epic: { words: "Console rebuild", none: false } })],
      empty: "Nothing is waiting in the backlog.",
      more: { words: "Show all 40", href: href("show=backlog") },
      headOnly: false,
    },
    { key: "triage", word: "Triage", total: "0", rows: [], empty: "Nothing is waiting for triage.", more: null, headOnly: false },
    { key: "parked", word: "Parked", total: "2", rows: [], empty: "Nothing is parked.", more: null, headOnly: true },
  ],
};

/** P1 and By hand in force: what the server answers for `?priority=P1&show=by_hand`. */
const FILTERED: IssuesData = {
  ...DATA,
  views: [
    { key: "by_hand", word: "By hand", count: "1", on: true, href: href("priority=P1") },
    { key: "triage", word: "Triage", count: "0", on: false, href: href("priority=P1&show=triage") },
  ],
  chips: [{ label: "Urgent", href: href("show=by_hand") }],
  clear: href("show=by_hand"),
  allSections: href("priority=P1"),
  byHand: { key: "by_hand", word: "By hand", total: "1", rows: [row(30, { chips: [{ words: "By hand", bad: false }] })], empty: "Nothing waits to be done by hand.", more: null, headOnly: false },
  sections: [],
};

async function opened(at = "/roadmap?tab=issues", issues: Record<string, IssuesData> = {}) {
  const reads: Record<string, unknown> = {
    "/shell.json": SHELL,
    "/roadmap.json": HEAD,
    "/roadmap/issues.json": DATA,
    "/roadmap/issues.json?show=backlog": { ...DATA, sections: DATA.sections.filter((one) => one.key === "backlog") },
    "/roadmap/issues.json?priority=P1": DATA,
    "/roadmap/issues.json?priority=P1&show=by_hand": FILTERED,
    ...Object.fromEntries(Object.entries(issues).map(([url, data]) => [url, data])),
  };
  const asked = answer(reads);
  liveStream();
  const drawn = drawApp(at);
  await screen.findByRole("heading", { level: 1, name: "Roadmap" });
  await screen.findByRole("navigation", { name: "Issue views" });
  return { asked, ...drawn };
}

describe("All issues, the Roadmap's fourth tab (#7181)", () => {
  it("is a tab after Finished, marked while it is open, with no number of its own", async () => {
    await opened();
    // The tabs' numbers come from the epics' read, which this tab reads beside its own.
    const tabs = await screen.findByRole("navigation", { name: "Roadmap views" });
    expect(within(tabs).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Active 2", "/roadmap"],
      ["Idle 1", "/roadmap?tab=quiet"],
      ["Finished 0", "/roadmap?tab=finished"],
      ["All issues", "/roadmap?tab=issues"],
    ]);
    expect(within(tabs).getByRole("link", { name: "All issues" }).getAttribute("aria-current")).toBe("page");
    // No epic cards or tiles on this tab.
    expect(screen.queryAllByRole("article")).toEqual([]);
  });

  it("draws the sections with their counts, Show all, a held-back section as its heading, and every row a link to its issue", async () => {
    await opened();
    expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual(["In review 1", "In progress 0", "Backlog 1,234Show all 40", "Triage 0", "Parked 2"]);
    const backlog = screen.getByRole("region", { name: "Backlog" });
    expect(within(backlog).getByRole("link", { name: "Show all 40" }).getAttribute("href")).toBe("/roadmap?tab=issues&show=backlog");
    const stuck = within(backlog).getByRole("link", { name: /Issue 21/ });
    expect(stuck.getAttribute("href")).toBe("/issues/21");
    // A stuck row shows its Stuck chip, then its priority.
    expect([...stuck.querySelectorAll(".chip")].map((chip) => chip.textContent)).toEqual(["Stuck", "Urgent"]);
    expect(within(screen.getByRole("region", { name: "In progress" })).getByText("Nothing is in progress.")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Parked" }).querySelector(".grp")).toBeNull();
    expect(within(screen.getByRole("region", { name: "In review" })).getByRole("link", { name: /Issue 11/ }).textContent).toContain("#90");
  });

  it("opens Show all as an address of its own", async () => {
    const { router } = await opened();
    fireEvent.click(screen.getByRole("link", { name: "Show all 40" }));
    await waitFor(() => expect(router.state.location.search).toBe("?tab=issues&show=backlog"));
    await waitFor(() => expect(screen.queryByRole("region", { name: "In review" })).toBeNull());
    expect(screen.getByRole("region", { name: "Backlog" })).toBeTruthy();
  });

  it("offers By hand and Triage with their numbers, and the filter menu's choices as addresses", async () => {
    const { asked, router } = await opened();
    const views = screen.getByRole("navigation", { name: "Issue views" });
    expect(within(views).getAllByRole("link").map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["By hand 3", "/roadmap?tab=issues&show=by_hand"],
      ["Triage 4", "/roadmap?tab=issues&show=triage"],
    ]);
    expect(screen.queryByRole("group", { name: "Filter issues" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const menu = screen.getByRole("group", { name: "Filter issues" });
    expect(screen.getByRole("button", { name: "Filter" }).getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(within(menu).getByRole("link", { name: "Urgent" }));
    await waitFor(() => expect(router.state.location.search).toBe("?tab=issues&priority=P1"));
    expect(asked).toContain("/roadmap/issues.json?priority=P1");
  });

  it("shows the filters in force as chips that take themselves off, with Clear filters and All sections", async () => {
    const { router } = await opened("/roadmap?tab=issues&priority=P1&show=by_hand");
    const views = screen.getByRole("navigation", { name: "Issue views" });
    expect(within(views).getByRole("link", { name: "By hand 1" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Remove the filter Urgent" }).getAttribute("href")).toBe("/roadmap?tab=issues&show=by_hand");
    expect(screen.getByRole("link", { name: "Clear filters" }).getAttribute("href")).toBe("/roadmap?tab=issues&show=by_hand");
    expect(screen.getByRole("link", { name: "All sections" }).getAttribute("href")).toBe("/roadmap?tab=issues&priority=P1");
    // By hand in place of the sections.
    expect(within(screen.getByRole("region", { name: "By hand" })).getByRole("link", { name: /Issue 30/ }).getAttribute("href")).toBe("/issues/30");
    expect(screen.queryByRole("region", { name: "Backlog" })).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "All sections" }));
    await waitFor(() => expect(router.state.location.search).toBe("?tab=issues&priority=P1"));
  });

  it("has New issue and Search issues in the top row", async () => {
    await opened();
    expect(screen.getByRole("link", { name: "New issue" }).getAttribute("href")).toBe("/issues/new");
    expect(screen.getByRole("link", { name: "Search issues" }).getAttribute("href")).toBe("/find?kind=issues");
  });

  it("greys New issue with its reason when the console cannot file", async () => {
    await opened("/roadmap?tab=issues", { "/roadmap/issues.json": { ...DATA, file: { href: "/issues/new", can: false, why: "The console is not connected to GitHub" } } });
    expect(screen.queryByRole("link", { name: "New issue" })).toBeNull();
    const greyed = screen.getByText("New issue");
    expect(greyed.getAttribute("aria-disabled")).toBe("true");
    expect(greyed.getAttribute("title")).toBe("The console is not connected to GitHub");
  });

  it("offers GitHub's own new issue and tracker from its menu, for when the console cannot file", async () => {
    await opened();
    const opening: string[] = [];
    vi.stubGlobal("open", (url: string) => void opening.push(url));
    fireEvent.click(screen.getByRole("button", { name: "More for All issues" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "New issue on GitHub" }));
    expect(opening).toEqual(["https://github.com/frapplive/Frapp/issues/new/choose"]);
  });

  it("says the tabs could not be read when the epics' read fails, and still draws the list", async () => {
    answer({ "/shell.json": SHELL, "/roadmap/issues.json": DATA });
    liveStream();
    drawApp("/roadmap?tab=issues");
    expect((await screen.findByRole("alert")).textContent).toBe("The console did not answer. Open the page again.");
    expect(await screen.findByRole("region", { name: "Backlog" })).toBeTruthy();
  });

  it("says so when nothing has been copied yet", async () => {
    answer({ "/shell.json": SHELL, "/roadmap.json": HEAD, "/roadmap/issues.json": { ...DATA, copied: false } });
    liveStream();
    drawApp("/roadmap?tab=issues");
    expect(await screen.findByText(/Nothing has been copied from GitHub yet/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Filter" })).toBeNull();
  });
});
