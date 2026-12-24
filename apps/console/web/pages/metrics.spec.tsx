import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { MetricsData, ShellData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", work: 0, incident: false, agents: [], moreAgents: 0 };

const plan = (plan: number, issue: number, word: string) => ({ plan, issue, title: `Issue ${issue}`, word, href: `/issues/${issue}` });
const meter = (percent: number) => ({
  state: "on" as const,
  readAt: new Date().toISOString(),
  windows: [
    { name: "5-hour", percent, resetsAt: null, running: true, stop: 95, needed: 0, room: 0 },
    { name: "Week", percent: 40, resetsAt: null, running: true, stop: 95, needed: 0, room: 0 },
  ],
});

const DATA: MetricsData = {
  days: 14,
  periods: [
    { days: 7, words: "7 days" },
    { days: 14, words: "14 days" },
    { days: 30, words: "30 days" },
  ],
  account: null,
  accounts: ["Account A", "Account B"],
  tiles: [
    { key: "merged", word: "Merged", figure: "131", sub: "9.4 a day", change: { word: "Up 31% from 100", dir: "up", good: true }, href: null },
    { key: "lead", word: "Plan to merged", figure: "2.2 hours", sub: "Slowest tenth 9.5 hours", change: { word: "Down 10% from 2.4 hours", dir: "down", good: true }, href: null },
    { key: "never", word: "Plans that never merged", figure: "34%", sub: "1 replaced by a re-plan · 2 still going", change: null, href: "/shipping?never=all" },
    { key: "room", word: "Room now", figure: "1 of 2", sub: "", change: null, href: null, outs: [{ name: "Account A", until: "2030-01-01T23:00:00Z", word: "Out of usage" }] },
  ],
  never: [
    { key: "going", word: "Still going", plans: [plan(44, 7004, "Pull request open"), plan(43, 7003, "Building")] },
    { key: "replaced", word: "Replaced by a re-plan", plans: [plan(41, 7001, "Superseded by a re-plan")] },
  ],
  chart: {
    heading: "Account A merged 7 in 1 day, then ran out",
    series: ["Account A", "Account B"],
    points: [
      { label: "December 13", count: { "Account A": 7, "Account B": 1 }, share: { "Account A": 88, "Account B": 13 } },
      { label: "December 14", count: { "Account A": 0, "Account B": 3 }, share: { "Account A": 0, "Account B": 100 } },
    ],
    bands: [{ series: "Account A", from: 1.2, to: 2, said: "Account A out of usage, Dec 14, 05:00 to now" }],
    note: null,
  },
  stages: [
    { key: "yes", word: "Waiting for a yes", medianMs: 660_000, slowMs: 11_520_000, median: "11 minutes", slow: "3.2 hours", tip: "Slowest tenth 3.2 hours · 10 plans", plans: [plan(50, 7010, "3.2 hours")] },
    { key: "build", word: "Building to pull request", medianMs: 2_400_000, slowMs: 4_320_000, median: "40 minutes", slow: "1.2 hours", tip: "Slowest tenth 1.2 hours · 10 plans", plans: [plan(51, 7011, "1.2 hours")] },
    { key: "review", word: "Pull request open to merged", medianMs: 3_360_000, slowMs: 18_000_000, median: "56 minutes", slow: "5 hours", tip: "Slowest tenth 5 hours · 10 plans", plans: [plan(52, 7012, "5 hours")] },
  ],
  rows: [
    { key: "a", name: "Account A", builds: 9, merged: 7, landed: "78%", neverRan: 1, symbol: "wt", word: "Full", until: "2030-01-01T23:00:00Z", meter: meter(100), week: { points: [10, 30, 60], said: "Weekly use over the last 14 days: from 10% to 60%, at most 60%" } },
    { key: "b", name: "Account B", builds: 5, merged: 4, landed: "80%", neverRan: 0, symbol: "ok", word: "Ready", until: null, meter: meter(20), week: { points: [], said: "No meter readings kept" } },
  ],
  history: "Last 14 days",
};

const ONE: MetricsData = { ...DATA, days: 7, account: "Account B", rows: DATA.rows.slice(1), chart: { ...DATA.chart, series: ["Account B"], bands: [] } };

function opened(at = "/shipping", reads: Record<string, unknown> = {}) {
  liveStream();
  const asked = answer({ "/shell.json": SHELL, "/shipping.json?days=14": DATA, "/shipping.json?days=7&account=Account+B": ONE, "/shipping.json?days=14&account=Account+B": { ...ONE, days: 14 }, ...reads });
  const drawn = drawApp(at);
  return { ...drawn, asked };
}

const here = (router: ReturnType<typeof drawApp>["router"]) => router.state.location.pathname + router.state.location.search;

describe("the Shipping page", () => {
  it("draws four tiles, the merged chart with its finding, the stages and the accounts, with the period and the account as filters", async () => {
    const { container } = opened();
    expect(await screen.findByRole("group", { name: "Merged by day" })).toBeTruthy();
    expect([...container.querySelectorAll(".tile .tw")].map((word) => word.textContent)).toEqual(["Merged", "Plan to merged", "Plans that never merged", "Room now"]);
    expect([...container.querySelectorAll(".tile .tf")].map((figure) => figure.textContent)).toEqual(["131", "2.2 hours", "34%", "1 of 2"]);
    expect(container.querySelector(".tile .tc.good")?.textContent).toBe("▲ Up 31% from 100");
    // Room now names the account that is out, until a time said in the reader's own zone.
    expect(container.querySelectorAll(".tile .ts")[3]?.textContent).toMatch(/^Account A full until .+/);
    expect(screen.getByRole("heading", { name: "Account A merged 7 in 1 day, then ran out" })).toBeTruthy();
    // Stacked: one bar a series a day, and Account A's out span shaded.
    expect(container.querySelectorAll(".chart:not(.bars) rect.br")).toHaveLength(4);
    expect(container.querySelectorAll(".band.k1")).toHaveLength(1);
    expect(screen.getByRole("group", { name: "Where a merged plan's time goes" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: /^(Waiting for a yes|Building to pull request|Pull request open to merged):/ })).toHaveLength(3);
    const table = screen.getByRole("table");
    expect(within(table).getByRole("columnheader", { name: "Last 14 days" })).toBeTruthy();
    expect(within(table).getAllByRole("row").map((row) => row.querySelector("th")?.textContent)).toEqual(["Account", expect.stringMatching(/^Account AFull until .+/), "Account BReady"]);
    expect(within(table).getByRole("img", { name: "Weekly use over the last 14 days: from 10% to 60%, at most 60%" })).toBeTruthy();
    expect(within(table).getByRole("img", { name: /^Full until / }).className).toBe("s wt");
    expect(screen.getByRole("navigation", { name: "Period" }).textContent).toBe("7 days14 days30 days");
    expect(screen.getByRole("link", { name: "14 days" }).getAttribute("aria-current")).toBe("page");
    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["All", "Account A", "Account B"]);
    // No abbreviation, and no status drawn as a button.
    expect(container.textContent).not.toMatch(/\b\d+ ?(d|h|m|min|hr|hrs)\b/);
    expect(container.querySelectorAll("button.chip")).toHaveLength(0);
  });

  it("keeps the filters in the address: a period is a link, an account is picked, and Back undoes it", async () => {
    const { router, asked } = opened();
    await screen.findByRole("group", { name: "Merged by day" });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Account B" } });
    await waitFor(() => expect(here(router)).toBe("/shipping?account=Account+B"));
    // The links redraw a render after the address moves (#7482): wait for them.
    await waitFor(() => expect(screen.getByRole("link", { name: "7 days" }).getAttribute("href")).toBe("/shipping?days=7&account=Account+B"));
    fireEvent.click(screen.getByRole("link", { name: "7 days" }));
    await waitFor(() => expect(here(router)).toBe("/shipping?days=7&account=Account+B"));
    await waitFor(() => expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("Account B"));
    expect(asked).toContain("/shipping.json?days=7&account=Account+B");
    await act(() => router.navigate(-1));
    await act(() => router.navigate(-1));
    expect(here(router)).toBe("/shipping");
  });

  it("lists the plans that never merged by why when their tile is pressed, each opening its issue, and closes them on a second press", async () => {
    const { router } = opened();
    await screen.findByRole("group", { name: "Merged by day" });
    fireEvent.click(screen.getByRole("link", { name: /^Plans that never merged: 34%/ }));
    await waitFor(() => expect(here(router)).toBe("/shipping?never=all"));
    const going = await screen.findByRole("region", { name: "Still going · 2" });
    expect([...going.querySelectorAll("a.r")].map((row) => [row.getAttribute("href"), row.textContent])).toEqual([
      ["/issues/7004", "#7004 Issue 7004Plan 44 · Pull request open"],
      ["/issues/7003", "#7003 Issue 7003Plan 43 · Building"],
    ]);
    expect(screen.getByRole("region", { name: "Replaced by a re-plan · 1" })).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: /^Plans that never merged: 34%/ }));
    await waitFor(() => expect(here(router)).toBe("/shipping"));
    // The address can move a render before the lists go (#7482): wait for them.
    await waitFor(() => expect(screen.queryByRole("region", { name: "Still going · 2" })).toBeNull());
  });

  it("lists a stage's slowest plans when its bar is pressed, and closes them on a second press", async () => {
    const { router } = opened();
    await screen.findByRole("group", { name: "Where a merged plan's time goes" });
    fireEvent.click(screen.getByRole("link", { name: /^Pull request open to merged:/ }));
    await waitFor(() => expect(here(router)).toBe("/shipping?stage=review"));
    const list = await screen.findByRole("region", { name: "Pull request open to merged: the slowest plans" });
    expect(list.querySelector("a.r")?.getAttribute("href")).toBe("/issues/7012");
    fireEvent.keyDown(screen.getByRole("link", { name: /^Pull request open to merged:/ }), { key: "Enter" });
    await waitFor(() => expect(here(router)).toBe("/shipping"));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Pull request open to merged: the slowest plans" })).toBeNull());
  });

  it("switches the chart to each account's share of the day's merges, keeping the rest of the address", async () => {
    const { router, container } = opened("/shipping?stage=yes");
    await screen.findByRole("group", { name: "Merged by day" });
    fireEvent.click(screen.getByRole("link", { name: "Share of merges" }));
    await waitFor(() => expect(here(router)).toBe("/shipping?chart=share&stage=yes"));
    expect(await screen.findByRole("group", { name: "Share of merges by day" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Share of merges" }).getAttribute("aria-current")).toBe("page");
    const steps = container.querySelectorAll(".chart:not(.bars) rect.hit");
    fireEvent.mouseEnter(steps[steps.length - 1]!);
    expect(container.querySelector(".chart:not(.bars) .tip")?.textContent).toBe("December 14Account A 0%Account B 100%Account A out of usage, Dec 14, 05:00 to now");
  });

  it("draws no chart, stages or table when the period has nothing", async () => {
    const empty: MetricsData = {
      ...DATA,
      accounts: [],
      never: [],
      chart: { heading: "No pull requests merged in these 14 days", series: [], points: DATA.chart.points.map((point) => ({ ...point, count: {}, share: {} })), bands: [], note: null },
      stages: DATA.stages.map((stage) => ({ ...stage, plans: [] })),
      rows: [],
    };
    const { container } = opened("/shipping", { "/shipping.json?days=14": empty });
    expect(await screen.findByRole("heading", { name: "No pull requests merged in these 14 days" })).toBeTruthy();
    expect(container.querySelector("figure")).toBeNull();
    expect(container.querySelector(".mseg")).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
