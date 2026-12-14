import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { leave } from "../api.js";
import type { DeploysData, ErrorsData, ShellData, SpeedData } from "../routes.js";
import { answer, drawApp, liveStream, hold } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", work: 0, incident: false, agents: [], moreAgents: 0 };

const choices = (on: string, all: [string, string][]) => all.map(([label, href]) => ({ label, href, on: label === on }));
const SOURCES: [string, string][] = [
  ["Web", "/health/speed"],
  ["API", "/health/speed?source=api"],
  ["Console pages", "/health/speed?source=console"],
];

const CONSOLE_SPEED: SpeedData = {
  sources: choices("Console pages", SOURCES),
  envs: null,
  stats: [
    { label: "Database round trip", value: "3 ms" },
    { label: "Event loop delay", value: "2.5 ms at worst for 99%" },
  ],
  goalMs: 300,
  goal: "Goal 300 ms",
  members: null,
  routes: {
    title: "Median time, slowest first",
    note: null,
    legend: null,
    bars: [
      { key: "/issues/:n", label: "/issues/:n", ms: 1_300, said: "1,300 ms", bad: true, tip: "worst 1,400 ms · 12 reads a load · 2 loads", slowMs: null },
      { key: "/health.json", label: "/health.json", ms: 80, said: "80 ms", bad: false, tip: "worst 80 ms · 1 read a load · 1 load", slowMs: null },
    ],
  },
  line: { title: "Median page time over the console's last 500 loads", points: [{ label: "12:00 PM", ms: 1_300 }, { label: "12:05 PM", ms: 80 }], note: null },
  empty: null,
  emptyAction: null,
  opens: null,
  recorded: null,
  load: null,
};

const API_SPEED: SpeedData = {
  ...CONSOLE_SPEED,
  sources: choices("API", SOURCES),
  envs: choices("Production", [
    ["Staging", "/health/speed?source=api"],
    ["Production", "/health/speed?source=api&env=production"],
  ]),
  stats: [],
  members: { title: "What members wait for in Production, last 24 hours", note: "Page load: …", legend: ["Median", "Slowest 5%"], bars: [], empty: "Not reading: SENTRY_API_TOKEN not stored." },
  routes: { title: "Server time by route, last 24 hours", note: "Server time: …", legend: ["Median", "Slowest 5%"], bars: [] },
  line: { title: "API server time median, every 3 hours, 3-hour spans with 10+ calls, Production, last 24 hours", points: [], note: null },
  empty: "Not reading: SENTRY_API_TOKEN not stored.",
};

const WEB_SPEED: SpeedData = {
  ...API_SPEED,
  sources: choices("Web", SOURCES),
  members: { title: "What members wait for in Staging, last 24 hours", note: "Page load: from opening the web app until the page is drawn.", legend: ["Median", "Slowest 5%"], bars: [], empty: "Not read yet." },
  line: { title: "Web server first byte median, hourly, hours with 10+ calls, Staging, last 24 hours", points: [], note: null },
  empty: "Not reading: VERCEL_READ_TOKEN not stored.",
  emptyAction: { label: "Connect Vercel", href: "/health/connect?provider=vercel&step=1", outside: false },
  opens: null,
};

const ERRORS: ErrorsData = {
  note: null,
  total: 7,
  rows: [
    { id: "7000000001", symbol: "bad", word: "Error", title: "TypeError: x is undefined", href: "https://frapp-live.sentry.io/issues/7000000001/", facts: "FRAPP-API-1A · frapp-api · production · 3 events · 1 person · new 2h ago", action: { kind: "file", label: "File and plan it" } },
    { id: "7000000002", symbol: "wt", word: "Warning", title: "Slow query", href: "https://frapp-live.sentry.io/issues/7000000002/", facts: "FRAPP-API-1B · frapp-api · 1 event · 1 person · new 1h ago", action: { kind: "issue", label: "Issue #5", href: "/issues/5" } },
  ],
  more: { label: "Show all 7", href: "/health/errors?errors=all" },
  tail: null,
};

const DEPLOYS: DeploysData = {
  envs: [
    {
      key: "staging",
      name: "Staging",
      deploys: [
        { id: "1", symbol: "run", word: "Deploying", sha: "aaaaaaa", when: "5m ago", href: "https://github.com/frapplive/Frapp/actions/runs/1/job/2", label: "Run" },
        { id: "2", symbol: "ok", word: "Deployed", sha: "bbbbbbb", when: "2h ago", href: "https://github.com/frapplive/Frapp/commit/bbb", label: "Commit" },
      ],
      none: null,
    },
    { key: "production", name: "Production", deploys: [], none: "No deploy found" },
  ],
  waiting: "12 commits waiting on main, not in production",
  synced: "Last synced December 8, 2026 at 1:00 AM Eastern",
  unread: null,
};

function opened(at: string, reads: Record<string, unknown> = {}, write?: Parameters<typeof answer>[2]) {
  liveStream();
  const asked = answer(
    {
      "/shell.json": SHELL,
      "/health/speed.json?source=console": CONSOLE_SPEED,
      "/health/speed.json?source=api&env=production&range=24h": API_SPEED,
      "/health/speed.json?source=web&env=staging": WEB_SPEED,
      "/health/errors.json": ERRORS,
      "/health/deploys.json": DEPLOYS,
      ...reads,
    },
    200,
    write,
  );
  drawApp(at);
  return asked;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Health › Speed", () => {
  it("draws the console's pages as bars against the goal, then the median over time, with the round trip and loop delay above, and no rows of words", async () => {
    opened("/health/speed?source=console");
    expect(await screen.findByRole("img", { name: "/issues/:n: 1,300 ms, worst 1,400 ms · 12 reads a load · 2 loads" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Median time, slowest first" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Median page time over the console's last 500 loads" })).toBeTruthy();
    expect(screen.getAllByText("Goal 300 ms").length).toBe(2);
    expect(screen.getByText("Database round trip").nextSibling?.textContent).toBe("3 ms");
    expect(screen.getByText("Event loop delay").nextSibling?.textContent).toBe("2.5 ms at worst for 99%");
    // The tab is marked, and the source switch marks the console's pages; the console has no environment switch.
    expect(within(screen.getByRole("navigation", { name: "Health views" })).getByRole("link", { name: "Speed" }).getAttribute("aria-current")).toBe("page");
    expect(within(screen.getByRole("navigation", { name: "Source" })).getByRole("link", { name: "Console pages" }).getAttribute("aria-current")).toBe("page");
    expect(screen.queryByRole("navigation", { name: "Environment" })).toBeNull();
    // The title is set in an effect, after the bars are drawn: wait for it rather than read it in the same tick.
    await waitFor(() => expect(document.title).toBe("Speed · Health · Frapp Console"));
  });

  it("reads another source and environment from the address, and says why it has nothing", async () => {
    const asked = opened("/health/speed?source=api&env=production");
    expect(await screen.findByText("Not reading: SENTRY_API_TOKEN not stored.")).toBeTruthy();
    expect(asked).toContain("/health/speed.json?source=api&env=production&range=24h");
    const envs = screen.getByRole("navigation", { name: "Environment" });
    expect(within(envs).getByRole("link", { name: "Production" }).getAttribute("aria-current")).toBe("page");
    expect(within(envs).getByRole("link", { name: "Staging" }).getAttribute("href")).toBe("/health/speed?source=api");
    // No bars and no points: no chart is drawn, and the members' why, the same as the source's, is said once.
    expect(screen.getAllByText("Not reading: SENTRY_API_TOKEN not stored.")).toHaveLength(1);
    expect(screen.queryByRole("group", { name: "Server time by route, last 24 hours" })).toBeNull();
    expect(screen.queryByRole("group", { name: /last 24 hours/ })).toBeNull();
  });

  it("leads the app's sources with what members wait for, median and slowest 5% both drawn, then the routes' bars, then a line that names its bucket and floor", async () => {
    const WAIT = (key: string, label: string, ms: number, slow: number, tip: string) => ({ key, label, ms, said: `${ms / 1_000} s · ${slow / 1_000} s`, bad: true, tip, slowMs: slow });
    opened("/health/speed?source=web&env=production", {
      "/health/speed.json?source=web&env=production": {
        ...WEB_SPEED,
        envs: choices("Production", [
          ["Staging", "/health/speed?source=web"],
          ["Production", "/health/speed?source=web&env=production"],
        ]),
        members: {
          title: "What members wait for in Production, last 24 hours",
          note: "Page load: from opening the web app until the page is drawn.",
          legend: ["Median", "Slowest 5%"],
          bars: [WAIT("members-web/pageload", "Web page load", 3_800, 7_400, "40 timed in 24 hours"), WAIT("members-mobile/ui.load", "Phone app open (7 days)", 1_300, 4_600, "60 timed in 7 days")],
          empty: null,
        },
        routes: {
          title: "Server first byte by route, last 24 hours",
          note: "Server first byte: how long the web server took to start answering. A member's page still has to load after it.",
          legend: ["Median", "Slowest 5%"],
          bars: [{ key: "/", label: "/", ms: 815, said: "815 ms · 1.9 s", bad: false, tip: "120 calls in 24 hours · 68% cold starts", slowMs: 1_900 }],
        },
        line: {
          title: "Web server first byte median, every 5 minutes, 5-minute windows with 10+ calls, Production, last 24 hours",
          points: [
            { label: "9:00 AM", ms: 120 },
            { label: "9:05 AM", ms: 140 },
          ],
          note: null,
        },
        empty: null,
        emptyAction: null,
        opens: null,
      } satisfies SpeedData,
    });
    const members = await screen.findByRole("region", { name: "What members wait for in Production, last 24 hours" });
    const routes = screen.getByRole("region", { name: "Server first byte by route, last 24 hours" });
    const line = screen.getByRole("region", { name: /^Web server first byte median, every 5 minutes/ });
    // Members first, then the routes, then the line.
    expect(members.compareDocumentPosition(routes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(routes.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(members).getByText("Page load: from opening the web app until the page is drawn.")).toBeTruthy();
    expect(within(members).getByRole("img", { name: "Web page load: 3.8 s · 7.4 s, 40 timed in 24 hours" })).toBeTruthy();
    expect(within(members).getByRole("img", { name: "Phone app open (7 days): 1.3 s · 4.6 s, 60 timed in 7 days" })).toBeTruthy();
    // The key names both bars, and each bar draws its slowest 5% behind the median.
    expect(within(within(members).getByRole("group", { name: "Key" })).getByText("Slowest 5%")).toBeTruthy();
    expect(members.querySelectorAll("rect.br.slow")).toHaveLength(2);
    expect(within(routes).getByText(/^Server first byte: how long/)).toBeTruthy();
    expect(within(routes).getByRole("img", { name: "/: 815 ms · 1.9 s, 120 calls in 24 hours · 68% cold starts" })).toBeTruthy();
    expect(routes.querySelectorAll("rect.br.slow")).toHaveLength(1);
  });

  it("says why there is no line when too few windows had enough calls", async () => {
    opened("/health/speed?source=web", {
      "/health/speed.json?source=web&env=staging": {
        ...WEB_SPEED,
        line: { ...WEB_SPEED.line, note: "No line: fewer than two 3-hour spans in the last 24 hours had 10 calls or more." },
      } satisfies SpeedData,
    });
    expect(await screen.findByText("No line: fewer than two 3-hour spans in the last 24 hours had 10 calls or more.")).toBeTruthy();
    expect(screen.getByText("Not read yet.")).toBeTruthy();
  });

  it("opens on the web's members' waits in staging when the address names no source (#7464)", async () => {
    const asked = opened("/health/speed");
    expect(await screen.findByRole("region", { name: "What members wait for in Staging, last 24 hours" })).toBeTruthy();
    expect(asked).toContain("/health/speed.json?source=web&env=staging");
    expect(within(screen.getByRole("navigation", { name: "Source" })).getByRole("link", { name: "Web" }).getAttribute("aria-current")).toBe("page");
  });

  it("offers the owner Connect Vercel under the empty state, opening the dialog at step 1", async () => {
    opened("/health/speed?source=web");
    expect(await screen.findByText("Not reading: VERCEL_READ_TOKEN not stored.")).toBeTruthy();
    // The dialog is the server's page, so the press is a plain link, not one the app routes.
    expect(screen.getByRole("link", { name: "Connect Vercel" }).getAttribute("href")).toBe("/health/connect?provider=vercel&step=1");
  });

  it("moves between sources in the app, each switch changing the read's address", async () => {
    const asked = opened("/health/speed?source=console");
    const api = await within(await screen.findByRole("navigation", { name: "Source" })).findByRole("link", { name: "API" });
    expect(api.getAttribute("href")).toBe("/health/speed?source=api");
    fireEvent.click(api);
    await waitFor(() => expect(asked).toContain("/health/speed.json?source=api&env=staging&range=24h"));
  });
});

const RECORDED: NonNullable<SpeedData["recorded"]> = {
  title: "Every request, counted by the API, last 24 hours",
  note: "Counted inside the API for every request it answered, not a sample.",
  ranges: choices("Last 24 hours", [
    ["Last 24 hours", "/health/speed?source=api"],
    ["Last 7 days", "/health/speed?source=api&range=7d"],
  ]),
  stats: [
    { label: "Requests", value: "12,480" },
    { label: "Failed (5xx)", value: "3 · <1%" },
    { label: "Cold starts", value: "4" },
    { label: "Last report", value: "3:31 PM" },
  ],
  empty: null,
  split: {
    title: "Where a request's time went, the 10 routes that took the most",
    note: "Waiting: the API was busy.",
    legend: ["Waiting", "Checks", "Database", "Our code"],
    bars: [
      { key: "GET /v1/bootstrap", label: "GET /v1/bootstrap", ms: 228, said: "228 ms · 6.2 DB", bad: false, tip: "Waiting 12 ms · Checks 40 ms · Database 130 ms · Our code 46 ms · 6.2 database calls · 6,400 calls", slowMs: null, parts: [12, 40, 130, 46] },
      { key: "GET /v1/activity", label: "GET /v1/activity", ms: 489, said: "489 ms · 14 DB", bad: false, tip: "Waiting 0 ms · Checks 55 ms · Database 370 ms · Our code 64 ms · 14 database calls · 290 calls", slowMs: null, parts: [0, 55, 370, 64] },
    ],
  },
  routes: {
    title: "Routes by share of the API's time, last 24 hours",
    note: "Share: of all the time the API spent answering.",
    columns: ["Route", "Calls", "Share", "Median · Slowest 5%", "DB calls each", "Checks kept", "Hidden tabs", "Failed"],
    rows: [
      { key: "GET /v1/bootstrap", route: "GET /v1/bootstrap", href: "https://frapp-live.sentry.io/explore/traces/?query=x", cells: ["6,400", "40%", "210 ms · 640 ms", "6.2", "88%", "31%", "None"], hot: false },
      { key: "GET (unmatched)", route: "GET (unmatched)", href: null, cells: ["12", "<1%", "2 ms · 4 ms", "0.0", "None", "None", "None"], hot: false },
      { key: "GET /v1/activity", route: "GET /v1/activity", href: "https://frapp-live.sentry.io/explore/traces/?query=y", cells: ["290", "4%", "480 ms · 1.1 s", "14", "90%", "None", "2"], hot: true },
    ],
  },
  callers: {
    title: "Who is calling, last 24 hours",
    note: "A version whose calls mostly come from hidden tabs is flagged.",
    columns: ["App", "Version", "Calls", "Share", "Hidden tabs"],
    rows: [
      { key: "web\nabc1234", cells: ["Web", "abc1234", "9,000", "72%", "61%"], flag: "Polls while hidden" },
      { key: "mobile\n0.17.0", cells: ["Phone", "0.17.0", "3,000", "24%", "None"], flag: null },
    ],
  },
};

describe("Health › Speed › API's own record (#7512)", () => {
  it("draws the totals, each busy route's time split with its key, the routes table linking to Sentry, and who calls with idle tabs flagged", async () => {
    const members = { ...(API_SPEED.members as NonNullable<SpeedData["members"]>), bars: [{ key: "members-web/pageload", label: "Web page load", ms: 900, said: "900 ms · 2 s", bad: false, tip: "40 timed in 24 hours", slowMs: 2_000 }], empty: null };
    opened("/health/speed?source=api", { "/health/speed.json?source=api&env=staging&range=24h": { ...API_SPEED, members, empty: null, recorded: RECORDED } satisfies SpeedData });
    const record = await screen.findByRole("region", { name: RECORDED.title });
    expect(within(record).getByText("Requests").nextSibling?.textContent).toBe("12,480");
    expect(within(record).getByText("Last report").nextSibling?.textContent).toBe("3:31 PM");
    // The split: one segment a part that has time, in the key's order and colours.
    const split = within(record).getByRole("region", { name: RECORDED.split.title });
    expect(within(within(split).getByRole("group", { name: "Key" })).getAllByText(/Waiting|Checks|Database|Our code/)).toHaveLength(4);
    expect(within(split).getByRole("img", { name: /^GET \/v1\/bootstrap: 228 ms · 6.2 DB, Waiting 12 ms/ })).toBeTruthy();
    expect(split.querySelectorAll("rect.br.p0")).toHaveLength(1);
    expect(split.querySelectorAll("rect.br.p2")).toHaveLength(2);
    // The table: a route opens its sample requests in Sentry in a new tab; an unmatched route links nowhere.
    const table = within(record).getByRole("region", { name: RECORDED.routes.title });
    const link = within(table).getByRole("link", { name: "GET /v1/bootstrap" });
    expect(link.getAttribute("href")).toBe("https://frapp-live.sentry.io/explore/traces/?query=x");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(within(table).queryByRole("link", { name: "GET (unmatched)" })).toBeNull();
    expect(within(table).getByRole("columnheader", { name: "Checks kept" })).toBeTruthy();
    expect(within(table).getByRole("row", { name: /GET \/v1\/activity/ }).className).toBe("hot");
    // Who is calling: the idle-tab version is flagged in words.
    const callers = within(record).getByRole("region", { name: RECORDED.callers.title });
    expect(within(callers).getByRole("rowheader", { name: "Web Polls while hidden" })).toBeTruthy();
    expect(within(callers).getByRole("rowheader", { name: "Phone" })).toBeTruthy();
    // The record comes after what members wait for and before Sentry's routes.
    const membersShown = screen.getByRole("region", { name: members.title });
    expect(membersShown.compareDocumentPosition(record) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("moves to the last 7 days, the switch changing the read's address", async () => {
    const asked = opened("/health/speed?source=api", { "/health/speed.json?source=api&env=staging&range=24h": { ...API_SPEED, recorded: RECORDED } satisfies SpeedData });
    const span = await screen.findByRole("navigation", { name: "Span" });
    expect(within(span).getByRole("link", { name: "Last 24 hours" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(within(span).getByRole("link", { name: "Last 7 days" }));
    await waitFor(() => expect(asked).toContain("/health/speed.json?source=api&env=staging&range=7d"));
  });

  it("says the API has not reported, with no charts", async () => {
    opened("/health/speed?source=api", {
      "/health/speed.json?source=api&env=staging&range=24h": {
        ...API_SPEED,
        recorded: { ...RECORDED, empty: "The API has not sent its own count yet.", split: { ...RECORDED.split, bars: [] }, routes: { ...RECORDED.routes, rows: [] }, callers: { ...RECORDED.callers, rows: [] } },
      } satisfies SpeedData,
    });
    expect(await screen.findByText("The API has not sent its own count yet.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: RECORDED.split.title })).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });
});

const LOAD: NonNullable<SpeedData["load"]> = {
  title: "Load beside speed, last 24 hours",
  note: "From Google Cloud's own figures.",
  needs: [{ key: "database", words: "The database: Needs access. No PRODUCTION_READ_DATABASE_URL is stored.", action: { label: "Set up", href: "https://github.com/frapplive/Frapp/issues/7867", outside: true } }],
  verdict: "Busy-hour slowness does not match CPU near 100%: in the 2 slow hours, CPU peaked at 42%.",
  verdictNote: "A slow hour is one whose slowest 5% is at least twice the quiet hours'.",
  stats: [{ label: "Highest CPU", value: "42%" }],
  empty: null,
  charts: [
    { key: "requests", title: "Requests a minute, every 10 minutes", kind: "bar", series: "Requests a minute", suffix: "", points: [{ label: "9:00 AM", value: 4, said: ["40 requests"] }, { label: "9:10 AM", value: 6, said: ["60 requests"] }] },
    { key: "cpu", title: "API CPU, slowest 5% of instances", kind: "line", series: "CPU", suffix: "%", points: [{ label: "9:00 AM", value: 20, said: ["40 requests"] }, { label: "9:10 AM", value: 42, said: ["60 requests"] }] },
  ],
  database: {
    title: "Database time by statement, last 24 hours",
    note: "Database time: how long the database spent running each statement.",
    empty: null,
    realtime: "Realtime polling: 75% of the database's time (30.0 s of 40.0 s).",
    columns: ["Statement", "Run by", "Calls", "Time", "Each", "Share"],
    rows: [{ key: "1\nauthenticator", query: "select * from realtime.list_changes($1, $2, $3, $4)", cells: ["authenticator", "4,000", "30.0 s", "7.5 ms", "75%"] }],
  },
};

describe("Health › Speed › API's load beside speed (#7513)", () => {
  it("draws after the API's own record: the step for a source not read, the verdict, the charts on one axis, and the database's statements", async () => {
    opened("/health/speed?source=api", { "/health/speed.json?source=api&env=staging&range=24h": { ...API_SPEED, recorded: RECORDED, load: LOAD } satisfies SpeedData });
    const load = await screen.findByRole("region", { name: LOAD.title });
    const record = screen.getByRole("region", { name: RECORDED.title });
    expect(record.compareDocumentPosition(load) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const step = within(load).getByRole("link", { name: "Set up" });
    expect([step.getAttribute("href"), step.getAttribute("target")]).toEqual(["https://github.com/frapplive/Frapp/issues/7867", "_blank"]);
    expect(within(load).getByRole("status").textContent).toBe(LOAD.verdict);
    for (const chart of LOAD.charts) expect(within(load).getByRole("group", { name: chart.title })).toBeTruthy();
    // A step's tooltip and name carry its requests beside its number.
    expect(within(load).getByRole("img", { name: "9:10 AM: CPU 42%. 60 requests" })).toBeTruthy();
    const database = within(load).getByRole("region", { name: LOAD.database.title });
    expect(within(database).getByText(LOAD.database.realtime as string)).toBeTruthy();
    expect(within(database).getByRole("rowheader", { name: "select * from realtime.list_changes($1, $2, $3, $4)" })).toBeTruthy();
  });

  it("says why there is nothing to draw, with no charts", async () => {
    opened("/health/speed?source=api", {
      "/health/speed.json?source=api&env=staging&range=24h": { ...API_SPEED, load: { ...LOAD, empty: "No Cloud Run figures for the last 24 hours yet.", charts: [], database: { ...LOAD.database, rows: [], empty: "No hourly read of the database in the last 24 hours yet." } } } satisfies SpeedData,
    });
    expect(await screen.findByText("No Cloud Run figures for the last 24 hours yet.")).toBeTruthy();
    expect(screen.getByText("No hourly read of the database in the last 24 hours yet.")).toBeTruthy();
    expect(screen.queryByRole("group", { name: LOAD.charts[0]?.title as string })).toBeNull();
  });
});

describe("Health › Errors", () => {
  it("lists Sentry's new errors, each title opening Sentry in a new tab, each ending in its issue or the press that files it", async () => {
    opened("/health/errors");
    const sentry = await screen.findByRole("link", { name: /TypeError: x is undefined/ });
    expect([sentry.getAttribute("href"), sentry.getAttribute("target")]).toEqual(["https://frapp-live.sentry.io/issues/7000000001/", "_blank"]);
    expect(within(sentry).getByRole("img", { name: "Opens in a new tab" })).toBeTruthy();
    expect(screen.getByText("FRAPP-API-1A · frapp-api · production · 3 events · 1 person · new 2h ago")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Issue #5" }).getAttribute("href")).toBe("/issues/5");
    expect(screen.getByRole("button", { name: "File and plan it: TypeError: x is undefined" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Show all 7" }).getAttribute("href")).toBe("/health/errors?errors=all");
    expect(document.getElementById("error-7000000001")).toBeTruthy();
  });

  // The shell's ScrollRestoration lands on the hash (shell.tsx); the rows are drawn before the page is, since its loader waits for them.
  it("lands on the row an error's address names, once, and stays put when the rows are read again", async () => {
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.id);
    };
    liveStream();
    const asked = answer({ "/shell.json": SHELL, "/health/errors.json?errors=all": ERRORS });
    const { client } = drawApp("/health/errors?errors=all#error-7000000002");
    await waitFor(() => expect(scrolled).toEqual(["error-7000000002"]));
    const reads = asked.length;
    await client.invalidateQueries({ queryKey: ["health", "errors", "all"] });
    await waitFor(() => expect(asked.length).toBeGreaterThan(reads));
    expect(scrolled).toEqual(["error-7000000002"]);
  });

  it("files an error and goes to its issue, where the frame says what came of it", async () => {
    const went = vi.spyOn(leave, "to").mockImplementation(() => {});
    const asked = opened("/health/errors", {}, (path) => (path === "/errors/7000000001/file" ? { status: 200, body: { href: "/issues/9?done=error_filed&n=9" } } : undefined));
    fireEvent.click(await screen.findByRole("button", { name: "File and plan it: TypeError: x is undefined" }));
    await waitFor(() => expect(went).toHaveBeenCalledWith("/issues/9?done=error_filed&n=9"));
    expect(asked.some((one) => one.startsWith("POST /errors/7000000001/file "))).toBe(true);
  });

  it("says why an error was not filed in its toast, and keeps the page", async () => {
    opened("/health/errors", {}, () => ({ status: 403, body: { problem: "The console is not connected to GitHub, so nothing can be filed from here." } }));
    fireEvent.click(await screen.findByRole("button", { name: "File and plan it: TypeError: x is undefined" }));
    const toasts = screen.getByRole("log", { name: "Presses" });
    expect(await within(toasts).findByText("The console is not connected to GitHub, so nothing can be filed from here.")).toBeTruthy();
    expect(within(toasts).getByText("Not sent: File and plan it: TypeError: x is undefined")).toBeTruthy();
    expect(within(toasts).getByRole("button", { name: "Retry: File and plan it: TypeError: x is undefined" })).toBeTruthy();
    const button = screen.getByRole("button", { name: "File and plan it: TypeError: x is undefined" });
    expect([button.hasAttribute("disabled"), button.getAttribute("aria-busy")]).toEqual([false, null]);
  });

  it("keeps every other error's press live while one is on its way, and sends a second at once (#7647)", async () => {
    const two: ErrorsData = { ...ERRORS, rows: [...ERRORS.rows, { ...ERRORS.rows[0]!, id: "7000000003", title: "RangeError: too deep", action: { kind: "file", label: "File and plan it" } }] };
    const asked = opened("/health/errors", { "/health/errors.json": two }, (path) => ({ status: 403, body: { problem: `Refused ${path}` } }));
    const first = await screen.findByRole("button", { name: "File and plan it: TypeError: x is undefined" });
    const release = hold("/errors/7000000001/file");
    fireEvent.click(first);
    await waitFor(() => expect(first.getAttribute("aria-busy")).toBe("true"));
    const second = screen.getByRole("button", { name: "File and plan it: RangeError: too deep" });
    expect([first.hasAttribute("disabled"), second.hasAttribute("disabled"), second.getAttribute("aria-busy")]).toEqual([false, false, null]);
    fireEvent.click(second);
    await waitFor(() => expect(asked.some((one) => one.startsWith("POST /errors/7000000003/file "))).toBe(true));
    expect(asked.some((one) => one.startsWith("POST /errors/7000000001/file "))).toBe(false);
    release();
    expect(await within(screen.getByRole("log", { name: "Presses" })).findByText("Refused /errors/7000000001/file")).toBeTruthy();
    await waitFor(() => expect(first.getAttribute("aria-busy")).toBeNull());
  });

  it("reads all of them with ?errors=all, and draws no section when there are none", async () => {
    const asked = opened("/health/errors?errors=all", { "/health/errors.json?errors=all": { note: "No new errors in the last 7 days.", total: 0, rows: [], more: null, tail: null } satisfies ErrorsData });
    expect(await screen.findByText("No new errors in the last 7 days.")).toBeTruthy();
    expect(asked).toContain("/health/errors.json?errors=all");
    expect(screen.queryByRole("region", { name: "New errors" })).toBeNull();
  });

  it("says Sentry is not connected in one line", async () => {
    opened("/health/errors", { "/health/errors.json": { note: "Sentry is not connected.", total: 0, rows: [], more: null, tail: null } satisfies ErrorsData });
    expect(await screen.findByText("Sentry is not connected.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "New errors" })).toBeNull();
  });
});

describe("Health › Deploys", () => {
  it("lists each environment's deploys, each leading to where it ran in a new tab, then what production does not have", async () => {
    opened("/health/deploys");
    const staging = await screen.findByRole("region", { name: "Staging" });
    const runs = within(staging).getAllByRole("link");
    expect(runs.map((link) => [link.getAttribute("href"), link.getAttribute("target")])).toEqual([
      ["https://github.com/frapplive/Frapp/actions/runs/1/job/2", "_blank"],
      ["https://github.com/frapplive/Frapp/commit/bbb", "_blank"],
    ]);
    expect(within(runs[0]!).getByText("aaaaaaa")).toBeTruthy();
    expect(within(runs[0]!).getByText("Deploying · 5m ago · Run")).toBeTruthy();
    expect(within(runs[0]!).getByRole("img", { name: "Opens in a new tab" })).toBeTruthy();
    expect(within(staging).getByRole("img", { name: "Deploying" })).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Production" })).getByText("No deploy found")).toBeTruthy();
    expect(screen.getByText("12 commits waiting on main, not in production")).toBeTruthy();
    expect(screen.getByText(DEPLOYS.synced)).toBeTruthy();
  });

  it("says GitHub has not been read, rather than showing no deploys", async () => {
    opened("/health/deploys", { "/health/deploys.json": { envs: [], waiting: null, synced: "Last synced: never.", unread: "The deploys are not loaded yet: GitHub has not been read." } satisfies DeploysData });
    expect(await screen.findByText("The deploys are not loaded yet: GitHub has not been read.")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Staging" })).toBeNull();
  });
});
