import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { AgentsData, HealthData, HealthLine, ShellData, UptimeData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";
import { untilWords } from "./health.js";

const SHELL: ShellData = { login: "octo-owner", inbox: 0, queue: 0, pulls: 0, incident: true, agents: [], moreAgents: 0 };

const line = (label: string, value: string, over: Partial<HealthLine> = {}): HealthLine => ({ symbol: "ok", word: "Current", label, value, href: null, meter: null, actions: [], ...over });

const OVERVIEW: HealthData = {
  domains: [
    { key: "api", name: "api.frapp.live", symbol: "ok", word: "Up", ms: "140 ms", href: "/health/uptime#uptime-api" },
    { key: "api-staging", name: "api-staging.frapp.live", symbol: "hand", word: "Needs access", ms: null, href: "/health/uptime#uptime-api-staging" },
  ],
  incidents: [
    { number: 13, title: "Push is failing", href: "/issues/13", outside: false, detail: "Changed yesterday · #13", symbol: "bad", word: "Open incident", investigate: { kind: "press" } },
    { number: 14, title: "Sign-in is failing", href: "/issues/14", outside: false, detail: "Changed 2h ago · #14", symbol: "run", word: "Investigating", investigate: { kind: "words", words: "Investigating" } },
  ],
  console: {
    symbol: "wt",
    word: "A line needs a look",
    lines: [
      line("Release", "abc1234", { word: "Running" }),
      line("Last backup", "None yet", { symbol: "wt", word: "None yet" }),
      line("Manager", "$12.50 of $40 this month · 3 calls", { word: "On", meter: { used: 1250, of: 4000, said: "$12.50 of the $40 monthly cap spent" } }),
      line("PostHog", "Not connected", { symbol: "idle", word: "Not connected", actions: [{ label: "Connect", href: "/health/connect?provider=posthog", outside: false }] }),
    ],
  },
  checks: line("Checks on main", "abc1234 · 5m ago", { word: "Passing" }),
  accounts: [{ label: "Burner Account", person: "octo-owner", symbol: "wt", word: "Out of usage until December 8 at 3:00 PM" }],
  synced: "Last synced December 8, 2026 at 1:00 AM Eastern",
  unread: null,
};

const day = (n: number, level: "u0" | "u1" | "u2" | "u3" = "u1") => ({ day: `2026-12-${String(n).padStart(2, "0")}`, level, said: `Dec ${n}: 100% up, 1,440 checks` });

const UPTIME: UptimeData = {
  rows: [
    { key: "api", name: "api.frapp.live", cadence: "Every minute", symbol: "ok", word: "Up", share: "99.9%", ms: "140 ms", note: null, fix: null, days: [day(5), day(6, "u2")] },
    {
      key: "api-staging",
      name: "api-staging.frapp.live",
      cadence: "Every 5 minutes",
      symbol: "hand",
      word: "Needs access",
      share: "No data",
      ms: null,
      note: "Read from Google Cloud",
      fix: { label: "Set up", href: "https://github.com/frapplive/Frapp/issues/7380", outside: true },
      days: [day(5, "u0"), day(6, "u0")],
    },
  ],
  from: "30 days ago",
  to: "Today",
};

const account = (over: Partial<AgentsData["accounts"][number]>): AgentsData["accounts"][number] => ({
  label: "Frapp Devs Admin",
  person: "octo-owner",
  state: "ready",
  symbol: "ok",
  word: "Ready",
  source: null,
  reason: null,
  setup: null,
  hour: "4 of 25",
  hourWords: "Starts this hour",
  resetsAt: null,
  resetLead: "Comes back in",
  nextTest: null,
  waiting: null,
  lost: null,
  ...over,
});

const AGENTS: AgentsData = {
  accounts: [
    account({}),
    account({
      label: "Burner Account",
      state: "out_of_usage",
      symbol: "wt",
      word: "Out of usage until December 8 at 3:00 PM",
      source: "Reported by an agent in Burner Account on December 8 at 10:10 AM",
      resetsAt: new Date(Date.now() + (2 * 60 + 14) * 60_000 - 1_000).toISOString(),
      waiting: "2 starts wait on it in the queue",
      lost: "1 start lost to it in the last 7 days: never picked up",
    }),
    account({ label: "Shawn", person: "shawn", state: "needs_setup", symbol: "bad", word: "Needs setup", reason: "Set up starting", setup: { label: "Set up", href: "/settings/accounts/setup?label=Shawn", outside: false }, hour: "0 of 25" }),
  ],
};

function opened(at: string, reads: Record<string, unknown> = {}, write?: Parameters<typeof answer>[2]) {
  liveStream();
  const asked = answer({ "/shell.json": SHELL, "/health.json": OVERVIEW, "/health/uptime.json": UPTIME, "/health/agents.json": AGENTS, ...reads }, 200, write);
  drawApp(at);
  return asked;
}

describe("Health's tabs", () => {
  it("are six addresses: three in the app, three still the server's, each a link that lands where it says", async () => {
    opened("/health");
    const tabs = await screen.findByRole("navigation", { name: "Health views" });
    const links = within(tabs).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Overview", "/health"],
      ["Uptime", "/health/uptime"],
      ["Speed", "/health/speed"],
      ["Errors", "/health/errors"],
      ["Deploys", "/health/deploys"],
      ["Agents", "/health/agents"],
    ]);
    expect(within(tabs).getByRole("link", { name: "Overview" }).getAttribute("aria-current")).toBe("page");
  });
});

describe("Health › Overview", () => {
  it("shows each domain, the incidents, the console's lines, the checks and the accounts not Ready, every word from the read", async () => {
    opened("/health");
    expect(await screen.findByRole("link", { name: /api\.frapp\.live/ })).toHaveProperty("pathname", "/health/uptime");
    expect(screen.getByRole("img", { name: "Needs access" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Push is failing" }).getAttribute("href")).toBe("/issues/13");
    expect(screen.getByRole("button", { name: "Investigate #13" })).toBeTruthy();
    // An investigation under way is words, not a button.
    expect(screen.queryByRole("button", { name: "Investigate #14" })).toBeNull();
    const console_ = screen.getByRole("region", { name: "This console" });
    expect(within(console_).getByText("None yet")).toBeTruthy();
    expect(within(console_).getByRole("img", { name: "$12.50 of the $40 monthly cap spent" })).toBeTruthy();
    expect(within(console_).getByRole("link", { name: "Connect" }).getAttribute("href")).toBe("/health/connect?provider=posthog");
    expect(within(screen.getByRole("region", { name: "Builds" })).getByText("Checks on main")).toBeTruthy();
    const accounts = screen.getByRole("region", { name: "Accounts" });
    expect(within(accounts).getByRole("link", { name: /Burner Account/ }).getAttribute("href")).toBe("/health/agents");
    expect(screen.getByText(OVERVIEW.synced)).toBeTruthy();
  });

  it("draws no section that has nothing in it", async () => {
    opened("/health", { "/health.json": { ...OVERVIEW, incidents: [], accounts: [], checks: null } });
    await screen.findByRole("region", { name: "Domains" });
    for (const empty of ["Incidents", "Accounts", "Builds"]) expect(screen.queryByRole("region", { name: empty })).toBeNull();
  });

  it("says when GitHub has not been read, so no incidents shown is not taken for none open", async () => {
    opened("/health", { "/health.json": { ...OVERVIEW, incidents: null, checks: null, unread: "The open incidents and the checks on main are not loaded yet: GitHub has not been read." } });
    expect(await screen.findByText("The open incidents and the checks on main are not loaded yet: GitHub has not been read.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Incidents" })).toBeNull();
  });

  it("says how a server write that landed here ended, in the console's words", async () => {
    const asked = opened("/health?done=provider_disconnected", { "/notice.json?done=provider_disconnected": { notice: { kind: "ok", words: "Key removed." } } });
    expect(await screen.findByText("Key removed.")).toBeTruthy();
    expect(asked).toContain("/notice.json?done=provider_disconnected");
  });

  it("investigates an incident on its press, says what came of it, and reads the rows again", async () => {
    const posted: string[] = [];
    const asked = opened("/health", {}, (path, form) => {
      posted.push(`${path} back=${form.get("back")}`);
      return { status: 200, body: { notice: "Investigation of #13 started." } };
    });
    fireEvent.click(await screen.findByRole("button", { name: "Investigate #13" }));
    expect(await screen.findByText("Investigation of #13 started.")).toBeTruthy();
    expect(posted).toEqual(["/issues/13/investigate back=/health"]);
    await waitFor(() => expect(asked.filter((url) => url === "/health.json").length).toBeGreaterThan(1));
  });

  it("says a refused press in red, in the console's words", async () => {
    opened("/health", {}, () => ({ status: 409, body: { problem: "Every account is out of usage." } }));
    fireEvent.click(await screen.findByRole("button", { name: "Investigate #13" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Every account is out of usage.");
  });
});

describe("Health › Uptime", () => {
  it("draws each domain's strip with each day's words, and a Set up link instead of a share while it needs access", async () => {
    opened("/health/uptime");
    const strip = await screen.findByRole("group", { name: "api.frapp.live, uptime by day" });
    expect(within(strip).getAllByRole("img").map((cell) => cell.getAttribute("aria-label"))).toEqual(["Dec 5: 100% up, 1,440 checks", "Dec 6: 100% up, 1,440 checks"]);
    expect(screen.getByText("99.9%")).toBeTruthy();
    const setUp = screen.getByRole("link", { name: /Set up/ });
    expect(setUp.getAttribute("href")).toBe("https://github.com/frapplive/Frapp/issues/7380");
    expect(setUp.getAttribute("target")).toBe("_blank");
    expect(document.getElementById("uptime-api-staging")).toBeTruthy();
  });
});

describe("Health › Agents", () => {
  it("shows each account's state, where it came from, its hour, its queue and its lost starts, and a countdown to its reset", async () => {
    opened("/health/agents");
    expect(await screen.findByText("Out of usage until December 8 at 3:00 PM")).toBeTruthy();
    expect(screen.getByText("Reported by an agent in Burner Account on December 8 at 10:10 AM")).toBeTruthy();
    expect(screen.getByText("Comes back in 2 hours 14 minutes")).toBeTruthy();
    expect(screen.getByRole("link", { name: "2 starts wait on it in the queue" }).getAttribute("href")).toBe("/queue");
    expect(screen.getByText("1 start lost to it in the last 7 days: never picked up")).toBeTruthy();
    expect(screen.getAllByText("4 of 25")).toHaveLength(2);
    expect(screen.getByText("0 of 25")).toBeTruthy();
    // Only the account with something to set up carries the button, and it lands on that setup.
    const setUp = screen.getAllByRole("link", { name: "Set up" });
    expect(setUp.map((link) => link.getAttribute("href"))).toEqual(["/settings/accounts/setup?label=Shawn"]);
  });

  it("writes a countdown out in hours and minutes, never shorter than a minute", () => {
    expect(untilWords(30_000)).toBe("1 minute");
    expect(untilWords(60 * 60_000)).toBe("1 hour");
    expect(untilWords((2 * 60 + 14) * 60_000)).toBe("2 hours 14 minutes");
  });
});
