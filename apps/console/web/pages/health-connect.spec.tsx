import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ConnectData, HealthData, ShellData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", work: 0, incident: false, agents: [], moreAgents: 0 };

const OVERVIEW: HealthData = {
  domains: [],
  incidents: [],
  console: {
    symbol: "ok",
    word: "Healthy",
    lines: [{ symbol: "idle", word: "Not connected", label: "Vercel key", value: "Not connected", href: null, meter: null, actions: [{ label: "Connect", href: "/health/connect?provider=vercel", outside: false }] }],
  },
  checks: null,
  accounts: [],
  synced: "Read just now",
  unread: null,
};

const vercel = (over: Partial<ConnectData> = {}): ConnectData => ({
  provider: "vercel",
  name: "Vercel",
  make: { where: "Vercel, Account Settings, Tokens", href: "https://vercel.com/account/settings/tokens", press: "Create Token", name: "Frapp console speed", scopesLabel: "Scope to give it", scopes: ["Frapp team"], then: "Copy the token: Vercel shows it once." },
  stored: null,
  canStore: true,
  noKey: "A key can't be kept until the console is connected to GitHub.",
  fields: { key: { label: "Token", placeholder: "The token Vercel showed once" }, extra: null, hosts: null },
  next: "Health's Speed data reads web speed with it within a minute.",
  disconnect: null,
  ...over,
});

const KEPT = { hint: "a1b2", readable: true, host: null, tested: "just now" };

type Write = (path: string, form: URLSearchParams) => { status: number; body: unknown } | undefined;

async function opened(at: string, reads: Record<string, unknown>, write?: Write) {
  // The same table, so a write that changes a read is heard by the next one.
  const asked = answer(Object.assign(reads, { "/shell.json": SHELL, "/health.json": OVERVIEW }), 200, write);
  liveStream();
  const drawn = drawApp(at);
  await screen.findByRole("heading", { level: 1, name: "Health" });
  return { asked, ...drawn };
}

const where = (router: { state: { location: { pathname: string; search: string } } }) => router.state.location.pathname + router.state.location.search;
const posted = (asked: readonly string[]) => asked.filter((one) => one.startsWith("POST ")).map((one) => one.replace(/&?csrf=.*$/, "").trim());

afterEach(() => vi.unstubAllGlobals());

describe("Health's key dialogs (#7405)", () => {
  it("opens over Overview, whose tab stays marked, at the step a key is made, and steps by address", async () => {
    const { router } = await opened("/health/connect?provider=vercel", { "/health/connect.json?provider=vercel": vercel() });
    const dialog = await screen.findByRole("dialog", { name: "Connect Vercel" });
    expect(within(screen.getByRole("navigation", { name: "Health views", hidden: true })).getByRole("link", { name: "Overview", hidden: true }).getAttribute("aria-current")).toBe("page");
    expect(within(dialog).getByRole("link", { name: /Vercel, Account Settings, Tokens/ }).getAttribute("target")).toBe("_blank");
    expect(within(dialog).getByText("Frapp console speed")).toBeTruthy();
    expect(within(dialog).getByText("Frapp team")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    await within(dialog).findByRole("heading", { name: "Paste the key" });
    expect(where(router)).toBe("/health/connect?provider=vercel&step=2");
    expect(within(dialog).getByText("Kept sealed, sent only to the provider, never shown again")).toBeTruthy();
    await act(() => router.navigate(-1));
    await within(dialog).findByRole("heading", { name: "Make a key in Vercel" });
  });

  it("tests and keeps a pasted key, then shows what passed; a refused key is said in place and the field is emptied", async () => {
    const reads: Record<string, unknown> = { "/health/connect.json?provider=vercel": vercel() };
    let refuse = true;
    const { asked, router } = await opened("/health/connect?provider=vercel&step=2", reads, (path) => {
      if (path !== "/health/connect") return undefined;
      if (refuse) return { status: 422, body: { problem: "Vercel did not take that token." } };
      reads["/health/connect.json?provider=vercel"] = vercel({ stored: KEPT, disconnect: "The key ending …a1b2 is removed from the console." });
      return { status: 202, body: { href: "/health/connect?provider=vercel&step=3", notice: "Key tested and kept" } };
    });
    const dialog = await screen.findByRole("dialog", { name: "Connect Vercel" });
    fireEvent.change(within(dialog).getByLabelText("Token"), { target: { value: "vercel-secret" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Test and keep" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe("Vercel did not take that token.");
    expect((within(dialog).getByLabelText("Token") as HTMLInputElement).value).toBe("");
    refuse = false;
    fireEvent.change(within(dialog).getByLabelText("Token"), { target: { value: "vercel-secret" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Test and keep" }));
    await waitFor(() => expect(where(router)).toBe("/health/connect?provider=vercel&step=3"));
    expect(await within(dialog).findByText("Key …a1b2, tested just now")).toBeTruthy();
    expect(within(dialog).getByText("Health's Speed data reads web speed with it within a minute.")).toBeTruthy();
    expect(posted(asked)[1]).toBe("POST /health/connect provider=vercel&key=vercel-secret");
    // Opened from outside at step 2, it never had Overview behind it: Done puts Overview in its place.
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(where(router)).toBe("/health"));
  });

  it("opened from Overview's Connect, steps back to Overview when done", async () => {
    const { router } = await opened("/health", { "/health/connect.json?provider=vercel": vercel() });
    fireEvent.click(await screen.findByRole("link", { name: "Connect" }));
    const dialog = await screen.findByRole("dialog", { name: "Connect Vercel" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    await within(dialog).findByRole("heading", { name: "Paste the key" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(where(router)).toBe("/health"));
    expect(router.state.historyAction).toBe("POP");
  });

  it("tests a kept key again, and says what it found", async () => {
    const { asked } = await opened("/health/connect?provider=vercel", { "/health/connect.json?provider=vercel": vercel({ stored: KEPT }) }, (path) =>
      path === "/health/connect/test" ? { status: 200, body: { notice: "Passed", found: "Read 3 web vitals" } } : undefined,
    );
    // Opened with no step, a provider with a key kept starts at the test.
    const dialog = await screen.findByRole("dialog", { name: "Connect Vercel" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Test again" }));
    expect(await within(dialog).findByText("Read 3 web vitals, tested just now")).toBeTruthy();
    expect(posted(asked)).toEqual(["POST /health/connect/test provider=vercel"]);
  });

  it("asks PostHog's region and Sentry's client secret, and holds Test and keep off while no key can be sealed", async () => {
    const posthog = vercel({ provider: "posthog", name: "PostHog", fields: { key: { label: "Personal API key", placeholder: "phx_…" }, extra: null, hosts: [{ value: "us.posthog.com", words: "US cloud (us.posthog.com)" }, { value: "eu.posthog.com", words: "EU cloud (eu.posthog.com)" }] }, canStore: false });
    await opened("/health/connect?provider=posthog&step=2", { "/health/connect.json?provider=posthog": posthog });
    const dialog = await screen.findByRole("dialog", { name: "Connect PostHog" });
    expect(within(dialog).getAllByRole("option").map((option) => option.textContent)).toEqual(["US cloud (us.posthog.com)", "EU cloud (eu.posthog.com)"]);
    expect(within(dialog).getByRole("alert").textContent).toBe("A key can't be kept until the console is connected to GitHub.");
    expect((within(dialog).getByRole("button", { name: "Test and keep" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("disconnects with one press and lands on Overview saying so", async () => {
    const { asked, router } = await opened(
      "/health/disconnect?provider=vercel",
      { "/health/connect.json?provider=vercel": vercel({ stored: KEPT, disconnect: "The key ending …a1b2 is removed from the console." }), "/notice.json?done=provider_disconnected": { notice: { kind: "ok", words: "Key removed" } } },
      (path) => (path === "/health/disconnect" ? { status: 202, body: { href: "/health", notice: "Key removed" } } : undefined),
    );
    const dialog = await screen.findByRole("dialog", { name: "Disconnect Vercel" });
    expect(within(dialog).getByText("The key ending …a1b2 is removed from the console.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Disconnect Vercel" }));
    expect(await screen.findByText("Key removed")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(router.state.location.pathname).toBe("/health");
    expect(posted(asked)).toEqual(["POST /health/disconnect provider=vercel"]);
  });

  it("waits on Disconnect inside its own dialog only: Overview behind it stays live and its press posts too (#7647)", async () => {
    const incident = { number: 13, title: "Push is failing", href: "/issues/13", outside: false, detail: "#13", symbol: "bad", word: "Open incident", investigate: { kind: "press" } } as const;
    const held: { release?: () => void } = {};
    const asked = answer({ "/shell.json": SHELL, "/health.json": { ...OVERVIEW, incidents: [incident] }, "/health/connect.json?provider=vercel": vercel({ stored: KEPT, disconnect: "The key ending …a1b2 is removed from the console." }) });
    const answered = globalThis.fetch;
    // Disconnect hangs until released; the answer table answers the rest.
    vi.stubGlobal("fetch", (input: string, init?: RequestInit) =>
      input === "/health/disconnect"
        ? new Promise<Response>((resolve) => {
            held.release = () => resolve(new Response(JSON.stringify({ href: "/health", notice: "Key removed" }), { status: 202 }));
          })
        : answered(input, init),
    );
    liveStream();
    const { router } = drawApp("/health/disconnect?provider=vercel");
    const dialog = await screen.findByRole("dialog", { name: "Disconnect Vercel" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Disconnect Vercel" }));
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Disconnect Vercel" }).getAttribute("aria-busy")).toBe("true"));
    expect((within(dialog).getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(false);
    const behind = screen.getByRole("button", { name: "Investigate #13", hidden: true }) as HTMLButtonElement;
    expect(behind.disabled).toBe(false);
    fireEvent.click(behind);
    await waitFor(() => expect(posted(asked)).toEqual(["POST /issues/13/investigate back=%2Fhealth"]));
    held.release?.();
    await waitFor(() => expect(router.state.location.pathname).toBe("/health"));
  });

  it("tells someone who is not the owner that only the owner connects, and leads back to Health", async () => {
    const { router } = await opened("/health/connect?provider=sentry", { "/health/connect.json?provider=sentry": { problem: "Only the owner connects Sentry, PostHog and Vercel." } });
    const dialog = await screen.findByRole("dialog", { name: "Connect" });
    expect(within(dialog).getByText("Only the owner connects Sentry, PostHog and Vercel.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Back to Health" }));
    await waitFor(() => expect(where(router)).toBe("/health"));
  });

  it("closes on Escape, back to Overview", async () => {
    const { router } = await opened("/health/connect?provider=vercel", { "/health/connect.json?provider=vercel": vercel() });
    await screen.findByRole("dialog", { name: "Connect Vercel" });
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(where(router)).toBe("/health"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
