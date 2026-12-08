import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { MetricsData, ShellData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", inbox: 0, queue: 0, pulls: 0, incident: false, agents: [], moreAgents: 0 };

const plan = (plan: number, issue: number, word: string) => ({ plan, issue, title: `Issue ${issue}`, word, href: `/issues/${issue}` });

const DATA: MetricsData = {
  days: 14,
  periods: [
    { days: 7, words: "7 days" },
    { days: 14, words: "14 days" },
    { days: 30, words: "30 days" },
  ],
  account: null,
  accounts: ["Account A", "Account B"],
  steps: [
    { key: "plans", word: "Plans", count: 5, drops: [{ key: "plans.replaced", word: "Superseded by a re-plan", plans: [plan(41, 7001, "Superseded by a re-plan")] }] },
    { key: "approved", word: "Approved", count: 4, drops: [] },
    { key: "built", word: "Built", count: 4, drops: [] },
    {
      key: "opened",
      word: "Opened",
      count: 4,
      drops: [{ key: "opened.pull:merge_queue", word: "Merge queue", plans: [plan(44, 7004, "Pull request open"), plan(43, 7003, "Pull request open")] }],
    },
    { key: "merged", word: "Merged", count: 2, drops: [] },
  ],
  usage: {
    series: ["Account A", "Account B"],
    points: [
      { label: "December 13", hours: { "Account A": 2, "Account B": 0 }, starts: { "Account A": 0, "Account B": 1 } },
      { label: "December 14", hours: { "Account A": 1.5, "Account B": 3 }, starts: { "Account A": 2, "Account B": 0 } },
    ],
  },
};

const ONE: MetricsData = { ...DATA, days: 7, account: "Account B", steps: DATA.steps.map((step, index) => ({ ...step, count: [2, 1, 1, 1, 0][index] ?? 0, drops: [] })) };

function opened(at = "/metrics", reads: Record<string, unknown> = {}) {
  liveStream();
  const asked = answer({ "/shell.json": SHELL, "/metrics.json?days=14": DATA, "/metrics.json?days=7&account=Account+B": ONE, "/metrics.json?days=14&account=Account+B": { ...ONE, days: 14 }, ...reads });
  const drawn = drawApp(at);
  return { ...drawn, asked };
}

const here = (router: ReturnType<typeof drawApp>["router"]) => router.state.location.pathname + router.state.location.search;

describe("the Metrics page", () => {
  it("draws the funnel and the usage chart, with the period and the account as filters", async () => {
    const { container } = opened();
    expect(await screen.findByRole("group", { name: "Plans, followed to their end" })).toBeTruthy();
    expect([...container.querySelectorAll("text.fv")].map((text) => text.textContent)).toEqual(["5", "4 · 80%", "4 · 100%", "4 · 100%", "2 · 50%"]);
    expect(screen.getByRole("navigation", { name: "Period" }).textContent).toBe("7 days14 days30 days");
    expect(screen.getByRole("link", { name: "14 days" }).getAttribute("aria-current")).toBe("page");
    expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("");
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["All", "Account A", "Account B"]);
    expect(screen.getByRole("group", { name: "Hours at work" })).toBeTruthy();
    expect(container.querySelectorAll("polyline")).toHaveLength(2);
    // No abbreviation, no restated number, no status drawn as a button.
    expect(container.textContent).not.toMatch(/\b\d+ ?(d|h)\b/);
    // The account filter is the page's, in the address: the chart's chips only name its colours, and press nothing.
    expect(container.querySelectorAll("button.chip")).toHaveLength(0);
    expect([...container.querySelectorAll(".chart:not(.funnel) span.chip")].map((chip) => chip.textContent)).toEqual(["Account A", "Account B"]);
  });

  it("keeps the filters in the address: a period is a link, an account is picked, and Back undoes it", async () => {
    const { router, asked } = opened();
    await screen.findByRole("group", { name: "Plans, followed to their end" });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Account B" } });
    await waitFor(() => expect(here(router)).toBe("/metrics?account=Account+B"));
    expect(screen.getByRole("link", { name: "7 days" }).getAttribute("href")).toBe("/metrics?days=7&account=Account+B");
    fireEvent.click(screen.getByRole("link", { name: "7 days" }));
    await waitFor(() => expect(here(router)).toBe("/metrics?days=7&account=Account+B"));
    await waitFor(() => expect((screen.getByRole("combobox") as HTMLSelectElement).value).toBe("Account B"));
    expect(asked).toContain("/metrics.json?days=7&account=Account+B");
    await act(() => router.navigate(-1));
    await act(() => router.navigate(-1));
    expect(here(router)).toBe("/metrics");
  });

  it("lists a reason's plans from the address, each opening its issue, and closes it on a second press", async () => {
    const { router } = opened("/metrics?drop=opened.pull%3Amerge_queue");
    const list = await screen.findByRole("region", { name: "Merge queue" });
    const rows = [...list.querySelectorAll("a.r")];
    expect(rows.map((row) => [row.getAttribute("href"), row.textContent])).toEqual([
      ["/issues/7004", "#7004 Issue 7004Plan 44 · Pull request open"],
      ["/issues/7003", "#7003 Issue 7003Plan 43 · Pull request open"],
    ]);
    const reason = screen.getByRole("link", { name: "Merge queue 2" });
    expect(reason.getAttribute("aria-current")).toBe("page");
    fireEvent.click(reason);
    await waitFor(() => expect(here(router)).toBe("/metrics"));
    expect(screen.queryByRole("region", { name: "Merge queue" })).toBeNull();
    // Pointing at Plans offers its reason; pressing it opens that list.
    fireEvent.mouseEnter(screen.getAllByRole("img")[0]!);
    fireEvent.click(screen.getByRole("link", { name: "Superseded by a re-plan 1" }));
    await waitFor(() => expect(here(router)).toBe("/metrics?drop=plans.replaced"));
    expect(await screen.findByRole("region", { name: "Superseded by a re-plan" })).toBeTruthy();
  });

  it("switches the usage chart between hours and starts, keeping the rest of the address", async () => {
    const { router, container } = opened("/metrics?drop=plans.replaced");
    await screen.findByRole("group", { name: "Hours at work" });
    fireEvent.click(screen.getByRole("link", { name: "Starts" }));
    await waitFor(() => expect(here(router)).toBe("/metrics?show=starts&drop=plans.replaced"));
    expect(screen.getByRole("group", { name: "Starts" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Starts" }).getAttribute("aria-current")).toBe("page");
    fireEvent.mouseEnter(container.querySelectorAll("rect.hit")[container.querySelectorAll("rect.hit").length - 1]!);
    expect(container.querySelector(".chart .tip")?.textContent).toBe("December 14Account A 2Account B 0");
  });

  it("draws neither chart when the period has nothing", async () => {
    const empty: MetricsData = { ...DATA, accounts: [], steps: [], usage: { series: [], points: [] } };
    const { container } = opened("/metrics", { "/metrics.json?days=14": empty });
    await screen.findByRole("navigation", { name: "Period" });
    expect(container.querySelector("figure")).toBeNull();
    expect(container.querySelector(".mseg")).toBeNull();
  });
});
