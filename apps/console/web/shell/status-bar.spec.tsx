import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AgentsData, ShellData, UptimeData } from "../routes.js";
import { draw } from "../testing/render.js";
import { shortName, StatusBar } from "./status-bar.js";

type Account = AgentsData["accounts"][number];
type Window = Account["meter"]["windows"][number];

const hour = (over: Partial<Window> = {}): Window => ({ name: "5-hour", percent: 40, resetsAt: "2026-12-10T04:20:00Z", running: true, stop: 95, needed: 0, room: 30, ...over });
const week = (over: Partial<Window> = {}): Window => ({ name: "Week", percent: 30, resetsAt: "2026-12-15T18:00:00Z", running: true, stop: 95, needed: 0, room: 0, ...over });

const account = (label: string, windows: Window[], over: Partial<Account> = {}): Account => ({
  label,
  person: "octo-owner",
  state: "ready",
  symbol: "ok",
  word: "Room for 2 more builds",
  about: `${label}: read 1 min ago`,
  reason: null,
  running: "2 agents",
  model: null,
  meter: { state: "on", readAt: "2026-12-10T02:00:00Z", windows },
  action: null,
  menu: { test: false, connect: false, reconnect: false, disconnect: false, history: false, starting: null, waiting: null },
  ...over,
});

const AGENTS: AgentsData = {
  accounts: [
    account("Burner Account", [hour({ percent: 60, needed: 25 }), week()]),
    account("Frapp Devs Admin", [hour({ percent: 0, running: false }), week({ percent: 100 })], { state: "out_of_usage", symbol: "bad", word: "Full until Fri 6:00 PM", running: "" }),
    account("Shawn", [hour({ percent: null, resetsAt: null }), week({ percent: null, resetsAt: null })], { meter: { state: "none", readAt: null, windows: [hour({ percent: null, resetsAt: null }), week({ percent: null, resetsAt: null })] }, word: "Usage not connected" }),
  ],
};

const site = (key: string, name: string, symbol: "ok" | "bad" = "ok"): UptimeData["rows"][number] => ({
  key,
  name,
  cadence: "Every minute",
  symbol,
  word: symbol === "ok" ? "Up" : "Down",
  share: symbol === "ok" ? "100%" : "97.2%",
  ms: "120 ms",
  note: null,
  fix: null,
  days: [{ day: "2026-12-09", level: symbol === "ok" ? "u1" : "u3", said: `${name}, Dec 9` }],
});

const UPTIME: UptimeData = { rows: [site("api", "api.frapp.live"), site("web", "app.frapp.live"), site("api-staging", "api-staging.frapp.live", "bad")], from: "Nov 10", to: "Dec 9" };
const SHELL: ShellData = { login: "octo-owner", inbox: 0, work: 0, incident: false, agents: [{ id: "a", label: "Burner Account", on: "#7289", words: "Working", symbol: "run", needsPerson: false }], moreAgents: 4 };

function drawBar() {
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
  const drawn = draw(<StatusBar />);
  drawn.client.setQueryData(["health", "agents"], AGENTS);
  drawn.client.setQueryData(["health", "uptime"], UPTIME);
  drawn.client.setQueryData(["shell"], SHELL);
  return drawn;
}

afterEach(() => vi.unstubAllGlobals());

describe("the bar on top of every page", () => {
  it("names each account by one word", () => {
    expect(shortName("Frapp Devs Admin")).toBe("Admin");
    expect(shortName("Burner Account")).toBe("Burner");
    expect(shortName("Shawn")).toBe("Shawn");
  });

  it("draws the sites as dots, live apart from staging, and a meter per account", async () => {
    drawBar();
    const live = await screen.findByRole("group", { name: "Live sites" });
    expect(within(live).getAllByRole("img").map((dot) => dot.getAttribute("aria-label"))).toEqual(["api.frapp.live: Up · 100%", "app.frapp.live: Up · 100%"]);
    expect(within(screen.getByRole("group", { name: "Staging sites" })).getByRole("img", { name: "api-staging.frapp.live: Down · 97.2%" })).toBeTruthy();
    // Used, then what running agents still need, then the percent.
    expect(screen.getByRole("img", { name: /^Burner Account: 5-hour 60% used, 25% still needed by running agents, resets .* · Room for 2 more builds$/ })).toBeTruthy();
    // A full week is red with "wk", and says until when.
    const admin = screen.getByRole("img", { name: /^Frapp Devs Admin: week full until / });
    expect(admin.className).toContain("full");
    expect(admin.textContent).toContain("wk");
    expect(screen.getByRole("img", { name: "Shawn: Usage not connected" }).textContent).toContain("–");
  });

  it("opens the panel from the circle and closes it on Escape and a press outside", async () => {
    drawBar();
    const circle = await screen.findByRole("button", { name: "5 agents running: accounts and sites" });
    expect(circle.textContent).toBe("5");
    fireEvent.click(circle);
    const panel = screen.getByRole("dialog", { name: "Accounts and sites" });
    expect(circle.getAttribute("aria-expanded")).toBe("true");
    expect(within(panel).getByText("Burner Account")).toBeTruthy();
    expect(within(panel).getByText("2 agents · Room for 2 more builds")).toBeTruthy();
    expect(within(panel).getByRole("group", { name: "api-staging.frapp.live, uptime by day" })).toBeTruthy();
    expect(within(panel).getByRole("link", { name: "Health › Agents" }).getAttribute("href")).toBe("/health/agents");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(circle);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
