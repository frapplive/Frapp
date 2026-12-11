import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { METER_CONNECT_PATH, type AgentsData, type HealthData, type HealthLine, type ShellData, type UptimeData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", work: 0, incident: true, agents: [], moreAgents: 0 };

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

const NO_METER = { state: "none", readAt: null, windows: [{ name: "5-hour", percent: null, resetsAt: null, running: false, stop: 85, needed: 0, room: 0 }, { name: "Week", percent: null, resetsAt: null, running: false, stop: 90, needed: 0, room: 0 }] } as const;
const NO_MENU = { test: false, connect: false, reconnect: false, disconnect: false, history: false, starting: null, waiting: null };

const account = (over: Partial<AgentsData["accounts"][number]>): AgentsData["accounts"][number] => ({
  label: "Frapp Devs Admin",
  person: "octo-owner",
  state: "ready",
  symbol: "ok",
  word: "Ready",
  about: "Ready",
  reason: null,
  running: "3 agents",
  model: null,
  meter: NO_METER,
  action: null,
  menu: NO_MENU,
  ...over,
});

/** A reading taken now, so the page draws its resets rather than its age. */
const READ_NOW = new Date().toISOString();

const AGENTS: AgentsData = {
  accounts: [
    account({}),
    account({
      label: "Burner Account",
      state: "out_of_usage",
      symbol: "wt",
      word: "Full until December 8 at 3:00 PM · 2 paused",
      about: "Full until December 8 at 3:00 PM · 2 paused. Reported by an agent in Burner Account on December 8 at 10:10 AM. Its agents run on Opus 5.5",
      model: "Opus 5.5",
      meter: {
        state: "on",
        readAt: READ_NOW,
        windows: [
          { name: "5-hour", percent: 0, resetsAt: null, running: false, stop: 85, needed: 0, room: 0 },
          { name: "Week", percent: 93, resetsAt: "2026-12-11T22:59:59Z", running: true, stop: 90, needed: 0, room: 0 },
        ],
      },
      menu: { test: true, connect: false, reconnect: true, disconnect: true, history: true, starting: "/settings/accounts", waiting: { words: "2 starts waiting in Queue", href: "/queue" } },
    }),
    account({ label: "Max", word: "Usage not connected", action: { kind: "connect" }, menu: { ...NO_MENU, test: true, starting: "/settings/accounts" } }),
    account({
      label: "Shawn",
      person: "shawn",
      state: "needs_setup",
      symbol: "bad",
      word: "Needs setup",
      reason: "Set up starting",
      action: { kind: "setup", label: "Set up", href: "/settings/accounts?setup=Shawn", outside: false },
      running: "0 agents",
    }),
    account({
      label: "Paced",
      word: "No room for another · next room about 2:40 PM",
      running: "5 agents",
      meter: {
        state: "on",
        readAt: READ_NOW,
        windows: [
          { name: "5-hour", percent: 45, resetsAt: "2026-12-09T23:20:00Z", running: true, stop: 95, needed: 45, room: 5 },
          { name: "Week", percent: 9, resetsAt: "2026-12-15T18:00:00Z", running: true, stop: 95, needed: 0, room: 0 },
        ],
      },
    }),
    account({
      label: "Ended",
      word: "Sign-in ended · read 3 h ago",
      meter: { ...NO_METER, state: "stale", readAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), windows: [{ name: "5-hour", percent: 40, resetsAt: null, running: true, stop: 85, needed: 0, room: 0 }, { name: "Week", percent: 72, resetsAt: null, running: true, stop: 90, needed: 0, room: 0 }] },
      action: { kind: "reconnect" },
    }),
  ],
};

function opened(at: string, reads: Record<string, unknown> = {}, write?: Parameters<typeof answer>[2]) {
  liveStream();
  const asked = answer({ "/shell.json": SHELL, "/health.json": OVERVIEW, "/health/uptime.json": UPTIME, "/health/agents.json": AGENTS, ...reads }, 200, write);
  drawApp(at);
  return asked;
}

describe("Health's tabs", () => {
  it("are seven addresses in the app, each a link that lands where it says", async () => {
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
      ["Access", "/health/access"],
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

  it("says a refused press in its toast, in the console's words, with Retry", async () => {
    opened("/health", {}, () => ({ status: 409, body: { problem: "Every account is out of usage." } }));
    fireEvent.click(await screen.findByRole("button", { name: "Investigate #13" }));
    const tray = screen.getByRole("log", { name: "Presses" });
    expect(await within(tray).findByText("Every account is out of usage.")).toBeTruthy();
    expect(within(tray).getByText("Not sent: Investigate #13")).toBeTruthy();
    expect(within(tray).getByRole("button", { name: "Retry: Investigate #13" })).toBeTruthy();
  });

  it("keeps the page live while one press is on its way: another incident's Investigate still posts (#7647)", async () => {
    const two = { ...OVERVIEW, incidents: [OVERVIEW.incidents![0]!, { ...OVERVIEW.incidents![0]!, number: 15, title: "Mail is failing", href: "/issues/15" }] };
    const posted: string[] = [];
    const held: { release?: () => void } = {};
    opened("/health", { "/health.json": two }, (path) => {
      posted.push(path);
      return undefined;
    });
    // The first press hangs until released; the answer table answers the rest.
    const answered = globalThis.fetch;
    vi.stubGlobal("fetch", (input: string, init?: RequestInit) =>
      input === "/issues/13/investigate"
        ? new Promise<Response>((resolve) => {
            posted.push(input);
            held.release = () => resolve(new Response(JSON.stringify({ notice: "Started #13." }), { status: 200 }));
          })
        : answered(input, init),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Investigate #13" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Investigate #13" }).getAttribute("aria-busy")).toBe("true"));
    const other = screen.getByRole("button", { name: "Investigate #15" });
    expect((other as HTMLButtonElement).disabled).toBe(false);
    expect(other.getAttribute("aria-busy")).toBeNull();
    fireEvent.click(other);
    await waitFor(() => expect(posted).toEqual(["/issues/13/investigate", "/issues/15/investigate"]));
    held.release?.();
    expect(await within(screen.getByRole("log", { name: "Presses" })).findByText("Started #13.")).toBeTruthy();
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
  it("lines every row up in one grid: state, two meters with where new starts stop, starts and model, one action, ⋯", async () => {
    opened("/health/agents");
    expect(await screen.findByText("Full until December 8 at 3:00 PM · 2 paused")).toBeTruthy();
    // Where the state came from is the symbol's name and the name's hover, not a line of its own.
    expect(screen.getByRole("img", { name: /Reported by an agent in Burner Account on December 8 at 10:10 AM/ })).toBeTruthy();
    expect(screen.getByRole("img", { name: /^Week: 93% used, resets .*; new starts stop at 90%$/ })).toBeTruthy();
    // A 5-hour window with no use in it says so; a reading three hours old says its age, not a reset.
    expect(screen.getByRole("img", { name: "5-hour: 0% used, not running; new starts stop at 85%" })).toBeTruthy();
    expect(screen.getAllByText("read 3 h ago")).toHaveLength(2);
    expect(screen.getAllByRole("img", { name: "Week: no reading" }).length).toBe(3);
    expect(document.querySelector(".arh .ah")?.textContent).toBe("Running");
    expect(screen.getAllByText("3 agents")).toHaveLength(4);
    expect(screen.getByText("5 agents")).toBeTruthy();
    expect(screen.getByText("Opus 5.5")).toBeTruthy();
    // Every row has the same cells, so the columns line up whatever the row's action.
    const rows = [...document.querySelectorAll(".ar:not(.arh)")];
    expect(rows.map((row) => row.querySelectorAll(":scope > .amw, :scope > .ah, :scope > .aa, :scope > .ak").length)).toEqual([5, 5, 5, 5, 5, 5]);
    // One action, only where a press is needed: Set up, Show usage, Reconnect.
    expect(screen.getAllByRole("link", { name: "Set up" }).map((link) => link.getAttribute("href"))).toEqual(["/settings/accounts?setup=Shawn"]);
    expect(screen.getByRole("button", { name: "Show Max's usage" }).textContent).toBe("Show usage");
    expect(screen.getByRole("button", { name: "Reconnect Ended's usage" }).textContent).toBe("Reconnect");
    expect(screen.queryByRole("link", { name: "Starting agents" })).toBeNull();
  });

  it("draws what running agents still need, striped after the used part, and the room left under the stop line (pacing)", async () => {
    opened("/health/agents");
    expect(await screen.findByText("No room for another · next room about 2:40 PM")).toBeTruthy();
    const bar = screen.getByRole("img", { name: /^5-hour: 45% used, 45% still needed by running agents, resets .*; new starts stop at 95%$/ });
    const needed = bar.querySelector(".amgn");
    expect([needed?.getAttribute("x"), needed?.getAttribute("width")]).toEqual(["45", "45"]);
    expect(needed?.getAttribute("fill")).toMatch(/^url\(#.+\)$/);
    // The room left: from used + still needed up to the stop line.
    const room = bar.querySelector(".amgr");
    expect([room?.getAttribute("x"), room?.getAttribute("width")]).toEqual(["90", "5"]);
    expect(screen.getByText("+45%")).toBeTruthy();
    // A window the server does not pace draws no room.
    expect(screen.getByRole("img", { name: /^5-hour: 0% used, not running/ }).querySelector(".amgr")).toBeNull();
  });

  it("keeps Test now, the usage sign-in, the history and the pages it leads to in ⋯, the pages marked as leaving", async () => {
    opened("/health/agents");
    fireEvent.click(await screen.findByRole("button", { name: "More for Burner Account" }));
    const items = screen.getAllByRole("menuitem");
    expect(items.map((item) => [item.textContent, item.querySelector(".mno") !== null])).toEqual([
      ["Test now", false],
      ["Usage, last 14 days", false],
      ["Reconnect usage", false],
      ["Disconnect usage", false],
      ["Starting agents", true],
      ["2 starts waiting in Queue", true],
    ]);
  });

  it("sends Test now as the account's own test, and says it went", async () => {
    const steps: string[] = [];
    opened("/health/agents", {}, (path, form) => {
      if (path !== METER_CONNECT_PATH) return undefined;
      steps.push(`${form.get("step")} ${form.get("label")}`);
      return { status: 200, body: { done: true } };
    });
    fireEvent.click(await screen.findByRole("button", { name: "More for Burner Account" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Test now" }));
    expect(await screen.findByText("Test sent")).toBeTruthy();
    expect(steps).toEqual(["test Burner Account"]);
  });

  it("draws an account's usage history from its readings", async () => {
    const points = [
      { at: "2026-12-09T03:43:00Z", session: 5, weekly: 20 },
      { at: "2026-12-09T08:00:00Z", session: 60, weekly: 95 },
    ];
    opened("/health/agents", { "/health/agents/usage.json?label=Burner+Account&person=octo-owner": { label: "Burner Account", points, stops: { session: 85, weekly: 95 } } });
    fireEvent.click(await screen.findByRole("button", { name: "More for Burner Account" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Usage, last 14 days" }));
    expect(await screen.findByRole("group", { name: "Burner Account's 5-hour and weekly usage" })).toBeTruthy();
    expect(screen.getAllByRole("img", { name: /5-hour 60, Week 95$/ })).toHaveLength(1);
    // The kit's dialog: Esc closes it, the same as every other dialog in the console.
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Burner Account's usage" })).toBeNull());
  });

  it("closes Show usage with ✕ and with Cancel, sending nothing", async () => {
    const steps: string[] = [];
    opened("/health/agents", {}, (path, form) => {
      if (path !== METER_CONNECT_PATH) return undefined;
      steps.push(String(form.get("step")));
      return { status: 200, body: { link: "https://claude.ai/oauth/authorize?code=true&state=abc" } };
    });
    fireEvent.click(await screen.findByRole("button", { name: "Show Max's usage" }));
    const dialog = await screen.findByRole("dialog", { name: "Show Max's usage" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Show Max's usage" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Show Max's usage" })).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(steps).toEqual(["begin", "begin"]);
  });

  it("shows an account's usage: the console's link, then the pasted code, then who signed in, then the row reads again", async () => {
    const steps: string[] = [];
    const asked = opened("/health/agents", {}, (path, form) => {
      if (path !== METER_CONNECT_PATH) return undefined;
      steps.push(`${form.get("step")} ${form.get("code") ?? ""}`.trim());
      if (form.get("step") === "begin") return { status: 200, body: { link: "https://claude.ai/oauth/authorize?code=true&state=abc" } };
      if (form.get("step") === "finish") return { status: 200, body: { done: true, email: "max@example.com" } };
      return undefined;
    });
    fireEvent.click(await screen.findByRole("button", { name: "Show Max's usage" }));
    const open = await screen.findByRole("link", { name: /Open claude\.ai/ });
    expect(open.getAttribute("href")).toBe("https://claude.ai/oauth/authorize?code=true&state=abc");
    expect(screen.getByText("Sign in as this Claude account so the console can read its usage.")).toBeTruthy();
    const signIn = screen.getByRole("button", { name: "Sign in" });
    expect((signIn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: "Code" }), { target: { value: " good-code " } });
    expect((signIn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(signIn);
    // The trimmed code went to the console, and the dialog says who signed in before it closes.
    expect(await screen.findByText("max@example.com")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Signed in" })).toBeTruthy();
    expect(steps).toEqual(["begin", "finish good-code"]);
    const reads = asked.filter((one) => one.includes("/health/agents.json")).length;
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Done" })).toBeNull());
    await waitFor(() => expect(asked.filter((one) => one.includes("/health/agents.json")).length).toBeGreaterThan(reads));
  });
});
