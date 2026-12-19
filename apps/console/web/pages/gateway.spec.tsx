import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CallData, CallLine, CallRow, GatewayData, ShellData } from "../routes.js";
import { answer, drawApp, liveStream, hold } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", work: 0, incident: false, agents: [], moreAgents: 0 };
const SESSION = "s".repeat(43);

const line = (id: number, what: string, over: Partial<CallLine> = {}): CallLine => ({ id, href: `/settings/gateway/calls/${id}`, when: "2:14:07 PM", what, tool: true, symbol: "ok", word: "Done", ok: true, ms: "12 ms", ...over });
const row = (id: number, what: string, over: Partial<CallRow> = {}): CallRow => ({ ...line(id, what), who: { label: "Account A", title: "Account A, for octo-owner" }, about: { number: 6, working: false }, ...over });

const GATEWAY: GatewayData = {
  address: "https://console.frapp.live/agent/mcp",
  tiles: [
    { label: "Calls today", value: "2" },
    { label: "Refused or failed today", value: "1" },
    { label: "Connections used today", value: "1" },
  ],
  tools: [{ name: "get_issue", title: "One issue", kind: "Reads", today: "1", href: "/settings/gateway?tool=get_issue#calls" }],
  connections: [
    { id: 2, label: "Account B", detail: "octo-second · claude.ai · Not used yet", callsHref: "/settings/gateway?connection=2#calls", mayEnd: false },
    { id: 1, label: "Account A", detail: "octo-owner · claude.ai · Used 1m ago", callsHref: "/settings/gateway?connection=1#calls", mayEnd: true },
  ],
  calls: {
    title: "Calls",
    total: "2",
    tail: null,
    rows: [row(12, "set_priority", { symbol: "wt", word: "Not valid: no such priority", ok: false }), row(11, "get_issue")],
    empty: "No calls yet.",
    olderHref: "/settings/gateway?before=11#calls",
    newestHref: null,
  },
  filters: [
    { title: "Tool", mono: true, choices: [{ label: "get_issue", href: "/settings/gateway?tool=get_issue#calls", on: false }] },
    { title: "Outcome", mono: false, choices: [{ label: "Refused", href: "/settings/gateway?outcome=refused#calls", on: false }] },
  ],
  chips: [],
  clearHref: null,
  issue: "",
  note: "A row is kept 180 days, and what a call sent and was answered 30. A token, a code or a cookie is never recorded.",
};

const FILTERED: GatewayData = {
  ...GATEWAY,
  calls: { ...GATEWAY.calls, total: "1", rows: [row(11, "get_issue")], olderHref: null },
  chips: [{ label: "get_issue", href: "/settings/gateway#calls" }],
  clearHref: "/settings/gateway#calls",
};

const CALL: CallData = {
  ...line(11, "get_issue"),
  title: "get_issue",
  number: "11",
  at: "December 4, 2026 at 12:00:00 PM Eastern",
  connection: { label: "Account A", login: "octo-owner", callsHref: "/settings/gateway?connection=1#calls" },
  session: { client: "claude-test 1.0.0", protocol: "MCP 2025-11-25", began: "began 11:59:00 AM", callsHref: `/settings/gateway?session=${SESSION}#calls` },
  request: { method: "tools/call", tool: { name: "get_issue", href: "/settings/gateway?tool=get_issue#calls" }, rpcId: "request id 3" },
  about: { number: 6, href: "/issues/6" },
  workingOn: { number: 7, href: "/issues/7" },
  status: "HTTP 200",
  error: null,
  parts: ["the tool 9 ms"],
  sizes: ["40 bytes sent", "900 bytes answered"],
  source: "127.0.0.1",
  userAgent: null,
  payloads: [{ title: "Sent", size: "40 bytes", cut: null, text: '{\n  "number": 6\n}' }],
  gone: null,
  before: [line(10, "check_in")],
  after: [line(12, "set_priority")],
};

type Write = (path: string, form: URLSearchParams) => { status: number; body: unknown } | undefined;

async function opened(at: string, write?: Write, gateway: GatewayData = GATEWAY) {
  const reads: Record<string, unknown> = {
    "/shell.json": SHELL,
    "/settings/gateway.json": gateway,
    "/settings/gateway.json?tool=get_issue": FILTERED,
    "/settings/gateway.json?before=11": { ...GATEWAY, calls: { ...GATEWAY.calls, rows: [row(10, "check_in")], olderHref: null, newestHref: "/settings/gateway#calls" } },
    "/settings/gateway/calls/11.json": CALL,
    "/settings/gateway/calls/12.json": { ...CALL, ...line(12, "set_priority"), title: "set_priority", number: "12", before: [line(11, "get_issue")], after: [] },
  };
  const asked = answer(reads, 200, write);
  const stream = liveStream();
  const drawn = drawApp(at);
  // The shell opens the stream in an effect, which can run after the page is
  // already on screen: a change sent before then reaches no one (#7701).
  await waitFor(() => expect(stream.opened).toBe(1));
  return { asked, reads, stream, ...drawn };
}

const where = (router: { state: { location: { pathname: string; search: string } } }) => router.state.location.pathname + router.state.location.search;

afterEach(() => vi.unstubAllGlobals());

describe("the MCP gateway (#7403)", () => {
  it("draws the address with its copy button, today's tiles, the tools, the accounts and the log, every word the server's", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    await opened("/settings/gateway");
    await screen.findByRole("heading", { level: 1, name: "MCP gateway" });
    expect(await screen.findByText("console.frapp.live/agent/mcp")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Copy the address" }));
    expect(writeText).toHaveBeenCalledWith("https://console.frapp.live/agent/mcp");
    await screen.findByRole("button", { name: "Copied" });
    expect(screen.getByText("Refused or failed today").nextElementSibling?.textContent).toBe("1");
    // Each tool's row filters the log by it.
    expect(screen.getByRole("link", { name: "get_issue: its calls" }).getAttribute("href")).toBe("/settings/gateway?tool=get_issue#calls");
    const log = screen.getByRole("region", { name: "Calls" });
    expect(within(log).getByText("Not valid: no such priority")).toBeTruthy();
    expect(within(log).getByRole("link", { name: "Older" }).getAttribute("href")).toBe("/settings/gateway?before=11#calls");
    expect(screen.getByText(GATEWAY.note)).toBeTruthy();
  });

  it("filters by an address, so Back undoes it, and Clear filters goes back to every call", async () => {
    const { router } = await opened("/settings/gateway");
    await screen.findByRole("region", { name: "Calls" });
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Filter calls" })).getByRole("link", { name: "get_issue" }));
    await waitFor(() => expect(where(router)).toBe("/settings/gateway?tool=get_issue"));
    expect(await screen.findByRole("link", { name: "Remove the filter get_issue" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Clear filters" }).getAttribute("href")).toBe("/settings/gateway#calls");
    await act(() => router.navigate(-1));
    await waitFor(() => expect(where(router)).toBe("/settings/gateway"));
  });

  it("narrows by an issue's number typed into the filter", async () => {
    const { router } = await opened("/settings/gateway");
    await screen.findByRole("region", { name: "Calls" });
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.change(screen.getByLabelText("Issue or pull request"), { target: { value: "#6" } });
    fireEvent.click(screen.getByRole("button", { name: "Show" }));
    await waitFor(() => expect(where(router)).toBe("/settings/gateway?issue=6"));
  });

  it("opens a row in place to everything recorded, read the first time it opens", async () => {
    const { asked } = await opened("/settings/gateway");
    const log = await screen.findByRole("region", { name: "Calls" });
    expect(asked).not.toContain("/settings/gateway/calls/11.json");
    const rowOf = log.querySelector("#call-11") as HTMLDetailsElement;
    rowOf.open = true;
    fireEvent(rowOf, new Event("toggle"));
    await within(rowOf).findByText("December 4, 2026 at 12:00:00 PM Eastern");
    expect(asked).toContain("/settings/gateway/calls/11.json");
    // Its own page, and the lists it is part of, are links.
    expect(within(rowOf).getByRole("link", { name: "Call 11 on its own page" }).getAttribute("href")).toBe("/settings/gateway/calls/11");
    expect(within(rowOf).getByRole("link", { name: "This session's calls" }).getAttribute("href")).toBe(`/settings/gateway?session=${SESSION}#calls`);
    expect(within(rowOf).getByRole("link", { name: "#6" }).getAttribute("href")).toBe("/issues/6");
  });

  it("offers End this connection only on the reader's own, and says in place what came of it", async () => {
    const { asked } = await opened("/settings/gateway", (path) => (path === "/settings/connections/1/end" ? { status: 202, body: { notice: "Connection ended" } } : undefined));
    await screen.findByRole("region", { name: "Claude accounts" });
    fireEvent.click(screen.getByRole("button", { name: "More for Account B" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Its calls"]);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "More for Account A" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "End this connection" }));
    const toasts = screen.getByRole("log", { name: "Presses" });
    expect(await within(toasts).findByText("Connection ended")).toBeTruthy();
    expect(within(toasts).getByText("Sent: End the connection of Account A")).toBeTruthy();
    expect(asked.filter((one) => one.startsWith("POST"))[0]).toMatch(/^POST \/settings\/connections\/1\/end /);
  });

  it("keeps the page live while one connection is being ended, and ends another at once (#7647)", async () => {
    const both = { ...GATEWAY, connections: GATEWAY.connections.map((one) => ({ ...one, mayEnd: true })) };
    const { asked } = await opened("/settings/gateway", (path) => ({ status: 202, body: { notice: `Ended ${path}` } }), both);
    await screen.findByRole("region", { name: "Claude accounts" });
    const release = hold("/settings/connections/1/end");
    fireEvent.click(screen.getByRole("button", { name: "More for Account A" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "End this connection" }));
    const toasts = screen.getByRole("log", { name: "Presses" });
    await within(toasts).findByText("Sent: End the connection of Account A");
    for (const name of ["More for Account A", "More for Account B", "Pause", "Filter"]) expect((screen.getByRole("button", { name }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "More for Account B" }));
    expect((screen.getByRole("menuitem", { name: "End this connection" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("menuitem", { name: "End this connection" }));
    expect(await within(toasts).findByText("Ended /settings/connections/2/end")).toBeTruthy();
    expect(asked.some((one) => one.startsWith("POST /settings/connections/1/end"))).toBe(false);
    release();
    expect(await within(toasts).findByText("Ended /settings/connections/1/end")).toBeTruthy();
  });

  it("goes to an account's calls from its menu", async () => {
    const { router } = await opened("/settings/gateway");
    await screen.findByRole("region", { name: "Claude accounts" });
    fireEvent.click(screen.getByRole("button", { name: "More for Account A" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Its calls" }));
    await waitFor(() => expect(where(router)).toBe("/settings/gateway?connection=1"));
  });

  it("reads the log again when a call is recorded", async () => {
    const { asked, stream } = await opened("/settings/gateway");
    await screen.findByRole("region", { name: "Calls" });
    const before = asked.filter((one) => one === "/settings/gateway.json").length;
    act(() => stream.send("changed", { facts: ["calls"] }));
    await waitFor(() => expect(asked.filter((one) => one === "/settings/gateway.json").length).toBe(before + 1));
  });

  it("holds the newest rows still on Pause, and says how many came in on Resume", async () => {
    const { reads, stream } = await opened("/settings/gateway");
    const log = await screen.findByRole("region", { name: "Calls" });
    fireEvent.click(within(log).getByRole("button", { name: "Pause" }));
    reads["/settings/gateway.json"] = { ...GATEWAY, calls: { ...GATEWAY.calls, rows: [row(14, "add_comment"), row(13, "check_in"), ...GATEWAY.calls.rows] } };
    act(() => stream.send("changed", { facts: ["calls"] }));
    const resume = await within(log).findByRole("button", { name: "Resume · 2 new" });
    expect(within(log).queryByText("add_comment")).toBeNull();
    fireEvent.click(resume);
    expect(await within(log).findByText("add_comment")).toBeTruthy();
    expect(within(log).getByRole("button", { name: "Pause" })).toBeTruthy();
  });

  it("draws an older page with Newest and no Older", async () => {
    await opened("/settings/gateway?before=11");
    const log = await screen.findByRole("region", { name: "Calls" });
    expect(within(log).getByRole("link", { name: "Newest" }).getAttribute("href")).toBe("/settings/gateway#calls");
    expect(within(log).queryByRole("link", { name: "Older" })).toBeNull();
  });
});

describe("one call (#7403)", () => {
  it("draws its facts, its payloads with a copy button, and its neighbours, each a link", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: vi.fn(() => Promise.resolve()) } });
    await opened("/settings/gateway/calls/11");
    await screen.findByRole("heading", { level: 1, name: "get_issue" });
    expect(screen.getByTitle("This call's number in the log").textContent).toBe("11");
    expect(screen.getByText('{ "number": 6 }', { normalizer: (text) => text.replace(/\s+/g, " ").trim() })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy what it sent" })).toBeTruthy();
    const around = screen.getByRole("region", { name: "Around it in this session" });
    expect(within(around).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/settings/gateway/calls/10", "/settings/gateway/calls/12"]);
    // On its own page the call itself is marked, not a link to itself.
    expect(within(around).getByText("get_issue").closest("[aria-current]")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /on its own page/ })).toBeNull();
  });

  it("goes Back where the person came from, or to the log when opened from outside", async () => {
    const { router } = await opened("/settings/gateway/calls/11");
    await screen.findByRole("heading", { level: 1, name: "get_issue" });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(where(router)).toBe("/settings/gateway"));
    expect(router.state.location.hash).toBe("#calls");
  });

  it("steps to a neighbour, and Back returns to the call it came from", async () => {
    const { router } = await opened("/settings/gateway/calls/11");
    await screen.findByRole("heading", { level: 1, name: "get_issue" });
    fireEvent.click(within(screen.getByRole("region", { name: "Around it in this session" })).getAllByRole("link")[1] as HTMLElement);
    await screen.findByRole("heading", { level: 1, name: "set_priority" });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByRole("heading", { level: 1, name: "get_issue" });
    expect(where(router)).toBe("/settings/gateway/calls/11");
  });

  it("says when the log has no such call", async () => {
    await opened("/settings/gateway/calls/999");
    expect(await screen.findByText(/The log has no call 999\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the log" }).getAttribute("href")).toBe("/settings/gateway#calls");
  });
});
