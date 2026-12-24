import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { leave } from "./api.js";
import { send } from "./opens.js";
import { kindOf } from "./link.js";
import type { FindData, ShellData, WorkData } from "./routes.js";
import { BAR_AFTER_MS } from "./shell/top-bar.js";
import { answer, drawApp, liveStream } from "./testing/render.js";

const SHELL: ShellData = { login: "octo-owner", work: 1, incident: true, agents: [], moreAgents: 0 };
const AGENT = { id: "a1", label: "Frapp Devs Admin", on: "#7176 Console rebuild 2", words: "Working", symbol: "run", needsPerson: true } as const;
const found = (...titles: string[]): FindData => ({
  results: titles.map((title, index) => ({ number: 12 + index, title, pull: index % 2 === 1, word: index % 2 === 1 ? "Draft" : "In review", symbol: "wt", href: index % 2 === 1 ? `/pulls/${12 + index}` : `/issues/${12 + index}` })),
});
const EMPTY_WORK: WorkData = { atATime: 3, running: 0, owner: true, startAll: null, synced: "Copied from GitHub 1m ago", sections: [] };
const READS = {
  "/shell.json": SHELL,
  "/work.json": EMPTY_WORK,
  "/find.json?q=&kind=all": found(),
  "/find.json?q=sign-in&kind=all": found("Sign-in page", "The sign-in page"),
  "/find.json?q=sign-in&kind=issues": found("Sign-in page"),
  "/find.json?q=nothing&kind=all": found(),
};

describe("a link", () => {
  it("navigates in the app to a moved page, loads a server page in full, and leaves the console in a new tab", () => {
    expect(kindOf("/find?q=x", "https://console.frapp.live")).toBe("app");
    expect(kindOf("/roadmap?tab=quiet", "https://console.frapp.live")).toBe("app");
    expect(kindOf("/work", "https://console.frapp.live")).toBe("app");
    expect(kindOf("/issues/12", "https://console.frapp.live")).toBe("page");
    expect(kindOf("https://console.frapp.live/find", "https://console.frapp.live")).toBe("app");
    expect(kindOf("https://github.com/frapplive/Frapp/issues/12", "https://console.frapp.live")).toBe("out");
  });
});

describe("the sidebar", () => {
  it("lists the places in order, each going where its name says, with no Inbox (#7600)", async () => {
    answer(READS);
    liveStream();
    drawApp("/find");
    await screen.findByText("octo-owner");
    const places = [...document.querySelectorAll(".sbp a")].map((row) => [row.querySelector(".el")?.textContent, row.getAttribute("href")]);
    expect(places).toEqual([
      ["Work", "/work"],
      ["Roadmap", "/roadmap"],
      ["Members", "/members"],
      ["Health", "/health"],
      ["Shipping", "/shipping"],
    ]);
    // Find is where this page is: its row says so.
    expect(screen.getByRole("link", { name: "Find" }).getAttribute("aria-current")).toBe("page");
  });

  it("draws a count only above zero, Health's dot while an incident is open, and no agents list with none running", async () => {
    answer(READS);
    liveStream();
    drawApp("/find");
    await screen.findByText("octo-owner");
    const badge = (title: string) => [...document.querySelectorAll(".sbp a")].find((row) => row.querySelector(".el")?.textContent === title)?.querySelector(".ct")?.textContent ?? null;
    expect([badge("Work"), badge("Roadmap")]).toEqual(["1", null]);
    expect(screen.getByRole("img", { name: "Open incident" })).toBeTruthy();
    expect(screen.queryByText("Running agents")).toBeNull();
  });

  it("lists the running agents under the places, each a link to its page", async () => {
    answer({ ...READS, "/shell.json": { ...SHELL, incident: false, agents: [AGENT], moreAgents: 3 } });
    liveStream();
    drawApp("/find");
    expect((await screen.findByRole("link", { name: "Running agents" })).getAttribute("href")).toBe("/agents");
    const row = screen.getByRole("link", { name: /Frapp Devs Admin/ });
    expect(row.getAttribute("href")).toBe("/agents/a1");
    expect(row.textContent).toContain("#7176 Console rebuild 2");
    expect(screen.getByRole("img", { name: "Working" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Waiting on you" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "3 more" }).getAttribute("href")).toBe("/agents");
    expect(screen.queryByRole("img", { name: "Open incident" })).toBeNull();
  });

  it("holds Settings, the MCP gateway and the Playbook in the user's menu, and Sign out ends the session then goes to sign in", async () => {
    document.head.innerHTML = '<meta name="console-csrf" content="the-session-token">';
    const asked = answer(READS);
    liveStream();
    const left = vi.spyOn(leave, "to").mockImplementation(() => {});
    drawApp("/find");
    await screen.findByText("octo-owner");
    expect(["Settings", "MCP gateway", "Playbook"].map((name) => screen.getByRole("link", { name }).getAttribute("href"))).toEqual(["/settings", "/settings/gateway", "/playbook"]);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(left).toHaveBeenCalledWith("/"));
    const posted = asked.find((one) => one.startsWith("POST /auth/logout ")) ?? "";
    const form = new URLSearchParams(posted.slice("POST /auth/logout ".length));
    expect(form.get("csrf")).toBe("the-session-token");
    // A one-time value of the shape the server claims (src/once.ts).
    expect(form.get("once")).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
  });

  it("says the person is still signed in when the console refuses or does not answer the sign-out, and stays", async () => {
    answer(READS, 403);
    liveStream();
    const left = vi.spyOn(leave, "to").mockImplementation(() => {});
    const { client } = drawApp("/find");
    // The reads answer 403 here too, which sends the browser to sign in; the sidebar is drawn from what it had.
    client.setQueryData(["shell"], SHELL);
    fireEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    const said = await screen.findByText("You are still signed in: the console did not answer. Sign out again.");
    expect(said.getAttribute("role")).toBe("alert");
    left.mockClear();
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("offline"))));
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(vi.mocked(fetch)).toHaveBeenCalledWith("/auth/logout", expect.anything()));
    expect(screen.getByText("You are still signed in: the console did not answer. Sign out again.")).toBeTruthy();
    expect(left).not.toHaveBeenCalled();
  });
});

describe("the keyboard", () => {
  // `drawApp` finishes its async loader outside `act()`, so `findByRole` can resolve on the MutationObserver
  // microtask before React's passive `useEffect` in `Shell` registers its `window` `keydown` listener.
  const flushEffects = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

  it("puts the cursor in Find's box on Ctrl+K (non-Apple), ignores bare /, Cmd+K, and Ctrl+Alt+K, and shows Ctrl+K", async () => {
    answer(READS);
    liveStream();
    drawApp("/find?q=sign-in");
    const box = await screen.findByRole("searchbox", { name: "Find" });
    await flushEffects();
    expect(document.querySelector(".acts .kbd")?.textContent).toBe("Ctrl+K");
    box.blur();
    expect(document.activeElement).not.toBe(box);
    // Bare "/" no longer opens or focuses Find.
    expect(fireEvent.keyDown(document.body, { key: "/" })).toBe(true);
    expect(document.activeElement).not.toBe(box);
    // AltGr combinations do not misfire.
    expect(fireEvent.keyDown(document.body, { key: "k", ctrlKey: true, altKey: true })).toBe(true);
    expect(document.activeElement).not.toBe(box);
    // Cmd+K is ignored on non-Apple platforms.
    expect(fireEvent.keyDown(document.body, { key: "k", metaKey: true })).toBe(true);
    expect(document.activeElement).not.toBe(box);
    // Ctrl+K focuses Find and prevents the browser's own shortcut.
    expect(fireEvent.keyDown(document.body, { key: "k", ctrlKey: true })).toBe(false);
    expect(document.activeElement).toBe(box);
    box.blur();
    // Uppercase K (Caps Lock) works too.
    expect(fireEvent.keyDown(document.body, { key: "K", ctrlKey: true })).toBe(false);
    expect(document.activeElement).toBe(box);
  });

  it("uses Cmd+K and shows ⌘K on Apple devices without hijacking Ctrl+K", async () => {
    vi.stubGlobal("navigator", { ...navigator, platform: "MacIntel" });
    answer(READS);
    liveStream();
    drawApp("/find?q=sign-in");
    const box = await screen.findByRole("searchbox", { name: "Find" });
    await flushEffects();
    expect(document.querySelector(".acts .kbd")?.textContent).toBe("⌘K");
    // Ctrl+K inside a text field is left alone on macOS (delete to end of line).
    expect(fireEvent.keyDown(box, { key: "k", ctrlKey: true })).toBe(true);
    box.blur();
    expect(fireEvent.keyDown(document.body, { key: "k", ctrlKey: true })).toBe(true);
    expect(document.activeElement).not.toBe(box);
    // Cmd+Alt+K does not misfire.
    expect(fireEvent.keyDown(document.body, { key: "k", metaKey: true, altKey: true })).toBe(true);
    expect(document.activeElement).not.toBe(box);
    // Cmd+K (including uppercase under Caps Lock) focuses Find.
    expect(fireEvent.keyDown(document.body, { key: "K", metaKey: true })).toBe(false);
    expect(document.activeElement).toBe(box);
  });

  it("navigates to /find on Ctrl+K from another React page such as /work", async () => {
    answer(READS);
    liveStream();
    const { router } = drawApp("/work");
    await screen.findByRole("heading", { name: "Work" });
    await flushEffects();
    expect(router.state.location.pathname).toBe("/work");
    expect(fireEvent.keyDown(document.body, { key: "k", ctrlKey: true })).toBe(false);
    await waitFor(() => expect(router.state.location.pathname).toBe("/find"));
    expect(await screen.findByRole("searchbox", { name: "Find" })).toBeTruthy();
  });

  it("ignores Ctrl+K and Cmd+K while a modal dialog is open", async () => {
    answer(READS);
    liveStream();
    const { router } = drawApp("/work");
    await screen.findByRole("heading", { name: "Work" });
    await flushEffects();
    const dialog = document.createElement("dialog");
    document.body.appendChild(dialog);
    dialog.showModal();
    try {
      expect(fireEvent.keyDown(document.body, { key: "k", ctrlKey: true })).toBe(true);
      expect(fireEvent.keyDown(document.body, { key: "k", metaKey: true })).toBe(true);
      expect(router.state.location.pathname).toBe("/work");
    } finally {
      dialog.close();
      dialog.remove();
    }
  });
});

describe("Back", () => {
  it("returns to the page before at the place it was scrolled to", async () => {
    answer(READS);
    liveStream();
    const scrolled = vi.spyOn(window, "scrollTo");
    const { router } = drawApp("/find?q=sign-in");
    await screen.findByRole("link", { name: "Issues" });
    Object.defineProperty(window, "scrollY", { value: 260, configurable: true });
    fireEvent.click(screen.getByRole("link", { name: "Issues" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Issues" }).getAttribute("aria-current")).toBe("page"));
    // A new page starts at its top.
    await waitFor(() => expect(scrolled).toHaveBeenLastCalledWith(0, 0));
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
    await act(() => router.navigate(-1));
    await waitFor(() => expect(scrolled).toHaveBeenLastCalledWith(0, 260));
  });
});

describe("Find", () => {
  it("shows what was found, each row with the server's word and a link to its page", async () => {
    answer(READS);
    liveStream();
    drawApp("/find?q=sign-in");
    const rows = await screen.findAllByRole("link", { name: /sign-in page/i });
    expect(rows.map((row) => [row.getAttribute("href"), row.textContent])).toEqual([
      ["/issues/12", "Sign-in page#12 · In review · Issue"],
      ["/pulls/13", "The sign-in page#13 · Draft · Pull request"],
    ]);
    expect(screen.getAllByRole("img", { name: "In review" })).toHaveLength(1);
    expect((screen.getByRole("searchbox", { name: "Find" }) as HTMLInputElement).value).toBe("sign-in");
    expect(document.title).toBe("sign-in · Find · Frapp Console");
  });

  it("draws no Found section and no chips before anything is asked, and says so when nothing matches", async () => {
    answer(READS);
    liveStream();
    const { router } = drawApp("/find");
    await screen.findByRole("searchbox", { name: "Find" });
    expect(screen.queryByRole("region", { name: "Found" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Show" })).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    await act(() => router.navigate("/find?q=nothing"));
    expect((await screen.findByRole("status")).textContent).toBe("Nothing matches “nothing”.");
    expect(screen.queryByRole("region", { name: "Found" })).toBeNull();
  });

  it("asks when the box is submitted, and Back returns to the search before", async () => {
    answer(READS);
    liveStream();
    const { router } = drawApp("/find");
    const box = await screen.findByRole("searchbox", { name: "Find" });
    fireEvent.change(box, { target: { value: " sign-in " } });
    fireEvent.submit(box.closest("form") as HTMLFormElement);
    await screen.findByRole("link", { name: /Sign-in page#12/ });
    expect(router.state.location.pathname + router.state.location.search).toBe("/find?q=sign-in");
    fireEvent.click(screen.getByRole("link", { name: "Issues" }));
    await waitFor(() => expect(screen.getByRole("link", { name: "Issues" }).getAttribute("aria-current")).toBe("page"));
    expect(screen.queryByRole("link", { name: /The sign-in page#13/ })).toBeNull();
    // Back: the kind before, then the empty page it started on.
    await act(() => router.navigate(-1));
    await screen.findByRole("link", { name: /The sign-in page#13/ });
    expect(screen.getByRole("link", { name: "All" }).getAttribute("aria-current")).toBe("page");
    await act(() => router.navigate(-1));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Found" })).toBeNull());
    expect((screen.getByRole("searchbox", { name: "Find" }) as HTMLInputElement).value).toBe("");
  });

  it("loads a link's page ahead when the pointer reaches it, so the click asks nothing more", async () => {
    const asked = answer(READS);
    liveStream();
    drawApp("/find?q=sign-in");
    const issues = await screen.findByRole("link", { name: "Issues" });
    expect(asked).not.toContain("/find.json?q=sign-in&kind=issues");
    fireEvent.mouseEnter(issues);
    await waitFor(() => expect(asked).toContain("/find.json?q=sign-in&kind=issues"));
    const before = asked.length;
    fireEvent.click(issues);
    await waitFor(() => expect(screen.queryByRole("link", { name: /The sign-in page#13/ })).toBeNull());
    expect(asked).toHaveLength(before);
  });

  it("loads a link's page ahead the moment a finger or button presses it, which a phone does with no hover (#7665)", async () => {
    const asked = answer(READS);
    liveStream();
    drawApp("/find?q=sign-in");
    const issues = await screen.findByRole("link", { name: "Issues" });
    fireEvent.pointerDown(issues);
    await waitFor(() => expect(asked).toContain("/find.json?q=sign-in&kind=issues"));
  });

  it("says the console did not answer when its read fails, and keeps the page", async () => {
    answer({ "/shell.json": SHELL });
    liveStream();
    drawApp("/find?q=sign-in");
    expect((await screen.findByRole("alert")).textContent).toBe("The console did not answer. Search again.");
    expect(screen.getByRole("searchbox", { name: "Find" })).toBeTruthy();
  });

  it("sends the browser to sign in when the session has ended, or its account is no longer let in", async () => {
    for (const status of [401, 403]) {
      answer(READS, status);
      liveStream();
      const left = vi.spyOn(leave, "to").mockImplementation(() => {});
      const { unmount } = drawApp("/find?q=sign-in");
      await waitFor(() => expect(left).toHaveBeenCalledWith("/"));
      unmount();
      left.mockRestore();
    }
  });
});

describe("a page whose read is slow (#7665)", () => {
  it("is drawn with a skeleton where its content will be, and its content in its place once the read lands", async () => {
    let land: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => (url === "/health/uptime.json" ? new Promise<Response>((resolve) => (land = resolve)) : Promise.resolve(new Response(JSON.stringify(url === "/shell.json" ? SHELL : found("Sign-in page")))))),
    );
    liveStream();
    const { router } = drawApp("/find?q=sign-in");
    await screen.findByRole("link", { name: /Sign-in page/ });
    expect(screen.queryByRole("status", { name: "Loading" })).toBeNull();
    await act(async () => {
      void router.navigate("/health/uptime");
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    // The open does not wait for the server: the page is drawn, its content a skeleton, and Find's rows are gone.
    expect(await screen.findByRole("status", { name: "Loading" }, { timeout: 2_000 })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Sign-in page/ })).toBeNull();
    land(new Response(JSON.stringify({ rows: [], from: "Nov 12", to: "Dec 11" })));
    await waitFor(() => expect(screen.queryByRole("status", { name: "Loading" })).toBeNull());
  });

  it("waits for the read of an address that names a place on its page, so there is a place to land on", async () => {
    let land: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => (url === "/health/uptime.json" ? new Promise<Response>((resolve) => (land = resolve)) : Promise.resolve(new Response(JSON.stringify(url === "/shell.json" ? SHELL : found("Sign-in page")))))),
    );
    liveStream();
    const { router } = drawApp("/find?q=sign-in");
    await screen.findByRole("link", { name: /Sign-in page/ });
    await act(async () => {
      void router.navigate("/health/uptime#row-1");
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    // Past the skeleton's wait, the page before is still up: no skeleton, since the place is not there to land on yet.
    expect(screen.queryByRole("status", { name: "Loading" })).toBeNull();
    expect(screen.getByRole("link", { name: /Sign-in page/ })).toBeTruthy();
    land(new Response(JSON.stringify({ rows: [], from: "Nov 12", to: "Dec 11" })));
    await waitFor(() => expect(screen.queryByRole("link", { name: /Sign-in page/ })).toBeNull());
  });

  it("measures each open and sends it, numbers and the page's id only (#7665)", async () => {
    const sent: URLSearchParams[] = [];
    vi.stubGlobal("navigator", { ...navigator, sendBeacon: (_url: string, body: URLSearchParams) => (sent.push(body), true) });
    answer(READS);
    liveStream();
    const opens = () => sent.flatMap((body) => JSON.parse(body.get("opens") ?? "[]") as { route: string; kind: string }[]).map((one) => `${one.route}/${one.kind}`);
    const { router } = drawApp("/find?q=sign-in");
    await screen.findByRole("link", { name: /Sign-in page/ });
    // The shell measures an open in an effect after its content is drawn, which can run after the row is found: wait
    // for the load's measure before the next open, or the click replaces the load before it is measured (#8201).
    await waitFor(() => {
      send();
      expect(opens()).toEqual(["find/load"]);
    });
    await act(async () => {
      void router.navigate("/find?q=nothing");
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    await waitFor(() => {
      send();
      expect(opens()).toEqual(["find/load", "find/first"]);
    });
    expect(sent[0]?.get("opens")).not.toContain("sign-in");
  });
});

describe("the sidebar's places", () => {
  it("are loaded ahead once the first page is drawn and the browser is idle (#7665)", async () => {
    vi.stubGlobal("requestIdleCallback", (done: () => void) => (done(), 1));
    vi.stubGlobal("cancelIdleCallback", () => {});
    const asked = answer(READS);
    liveStream();
    drawApp("/find?q=sign-in");
    await waitFor(() => expect(asked).toEqual(expect.arrayContaining(["/work.json", "/health.json"])));
  });
});

describe("the top bar", () => {
  it("is not drawn for a quick read, and is drawn once a read has been out a while, until it lands", async () => {
    let land: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => (url === "/shell.json" ? new Promise<Response>((resolve) => (land = resolve)) : Promise.resolve(new Response(JSON.stringify(found()))))),
    );
    liveStream();
    drawApp("/find");
    await screen.findByRole("searchbox", { name: "Find" });
    // The sidebar's read is still out, but not for long enough to say so.
    expect(screen.queryByRole("progressbar")).toBeNull();
    await waitFor(() => expect(screen.getByRole("progressbar", { name: "Loading" })).toBeTruthy(), { timeout: BAR_AFTER_MS * 10 });
    land(new Response(JSON.stringify(SHELL)));
    await waitFor(() => expect(screen.queryByRole("progressbar")).toBeNull());
    expect(screen.getByText("octo-owner")).toBeTruthy();
  });

  it("is drawn while the router is on its way to a page, and the page before stays on screen", async () => {
    let land: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        url.includes("kind=issues") ? new Promise<Response>((resolve) => (land = resolve)) : Promise.resolve(new Response(JSON.stringify(url === "/shell.json" ? SHELL : found("Sign-in page", "The sign-in page")))),
      ),
    );
    liveStream();
    drawApp("/find?q=sign-in");
    fireEvent.click(await screen.findByRole("link", { name: "Issues" }));
    expect(await screen.findByRole("progressbar")).toBeTruthy();
    // No spinner and no blank page: both rows from the search before are still here.
    expect(screen.getAllByRole("link", { name: /sign-in page/i })).toHaveLength(2);
    land(new Response(JSON.stringify(found("Sign-in page"))));
    await waitFor(() => expect(screen.queryByRole("progressbar")).toBeNull());
    expect(screen.getAllByRole("link", { name: /sign-in page/i })).toHaveLength(1);
  });
});
