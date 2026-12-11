import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AccountRow, AccountsData, ShellData, StartLine } from "../routes.js";
import { answer, drawApp, liveStream, hold } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", work: 0, incident: false, agents: [], moreAgents: 0 };
const URL_A = "https://api.anthropic.com/v1/claude_code/routines/trig_a/fire";

const TEST: StartLine = { id: 9, symbol: "ok", word: "Started", title: "Test", issue: null, detail: "Start 9 · Account A · by octo-owner · just now", sessionHref: "https://claude.ai/code/session_x" };

const account = (over: Partial<AccountRow> = {}): AccountRow => ({
  anchor: "account-1-Account-A",
  label: "Account A",
  person: "octo-owner",
  symbol: "ok",
  word: "Ready",
  lines: [
    { text: "octo-owner · 0 of 6 started this hour · Address stored 1h ago", warn: false, href: null },
    { text: "Cannot reach Sentry · connector", warn: true, href: "/inbox#gap-3" },
    { text: "Today 1 start · 1 session · 4 calls · 0.2 h", warn: false, href: null },
  ],
  days: [
    { day: "2026-12-07", calls: 0, said: "Dec 7: 0" },
    { day: "2026-12-08", calls: 4, said: "Dec 8: 4" },
  ],
  daysWords: "4 tool calls over 2 days; most on Dec 8 (4)",
  own: true,
  ready: true,
  stale: false,
  overwrites: "The one stored 1h ago is overwritten.",
  presses: ["replace", "test", "remove", "mark_limit"],
  lastTest: null,
  deep: { ready: false, stale: false, lastTest: null },
  ...over,
});

const accounts = (rows: AccountRow[], over: Partial<AccountsData> = {}): AccountsData => ({
  accounts: rows,
  started: [{ id: 8, symbol: "ok", word: "Plan posted", title: "Messages arrive twice", issue: { number: 6, href: "/issues/6" }, detail: "Start 8 · Plan · Account A · by octo-owner · 1h ago", sessionHref: null }],
  canStore: true,
  noKey: "A token can't be kept until the console is connected to GitHub.",
  prompt: { text: "You are an agent for the Frapp repository.", version: "Version 1" },
  tasks: { href: "https://claude.ai/code/routines", label: "claude.ai/code/routines", repository: "frapplive/Frapp" },
  deepModel: { value: "Fable 5.2 medium, or Opus 5.5 high", more: "in the prompt box's model selector, with its Effort" },
  limitHours: [
    { value: 1, words: "1 hour" },
    { value: 5, words: "5 hours" },
    { value: 24, words: "1 day" },
  ],
  limitDefault: 5,
  ...over,
});

type Write = (path: string, form: URLSearchParams) => { status: number; body: unknown } | undefined;

async function opened(at: string, data: AccountsData, write?: Write) {
  const asked = answer({ "/shell.json": SHELL, "/settings/accounts.json": data }, 200, write);
  liveStream();
  const drawn = drawApp(at);
  await screen.findByRole("heading", { level: 1, name: "Starting agents" });
  // Under an open dialog the page is hidden from a screen reader, which is what it should be.
  await screen.findByRole("region", { name: "Claude accounts", hidden: true });
  return { asked, ...drawn };
}

const where = (router: { state: { location: { pathname: string; search: string } } }) => router.state.location.pathname + router.state.location.search;
const posted = (asked: readonly string[]) => asked.filter((one) => one.startsWith("POST ")).map((one) => one.replace(/&?csrf=.*$/, "").trim());

afterEach(() => vi.unstubAllGlobals());

describe("Starting agents (#7405)", () => {
  it("draws each account's row with its words, its bars and its presses, the starts made, and the prompt", async () => {
    await opened("/settings/accounts", accounts([account(), account({ anchor: "account-2-Theirs", label: "Theirs", person: "octo-second", own: false, presses: [], symbol: "bad", word: "Needs setup", lines: [{ text: "Cannot reach Sentry · connector", warn: true, href: null }] })]));
    const row = document.getElementById("account-1-Account-A") as HTMLElement;
    expect(within(row).getByText("Cannot reach Sentry · connector").getAttribute("href")).toBe("/inbox#gap-3");
    expect(within(row).getByRole("img", { name: "4 tool calls over 2 days; most on Dec 8 (4)" })).toBeTruthy();
    expect(within(row).getByRole("img", { name: "Ready" })).toBeTruthy();
    expect(within(row).getByRole("button", { name: "Replace" })).toBeTruthy();
    // Someone else's account is read, and offers nothing to press.
    const theirs = document.getElementById("account-2-Theirs") as HTMLElement;
    expect(within(theirs).queryAllByRole("button")).toEqual([]);
    expect(within(theirs).queryAllByRole("link")).toEqual([]);
    expect(within(screen.getByRole("region", { name: "Started" })).getByRole("link", { name: "Messages arrive twice" }).getAttribute("href")).toBe("/issues/6");
    expect(screen.getByRole("region", { name: "The task's prompt" }).textContent).toContain("You are an agent for the Frapp repository.");
    expect(within(screen.getByRole("region", { name: "Claude accounts" })).getByRole("link", { name: "MCP gateway" }).getAttribute("href")).toBe("/settings/gateway");
  });

  it("starts a test agent from an account's menu, and says what came of it in its toast", async () => {
    const { asked } = await opened("/settings/accounts", accounts([account()]), (path) =>
      path === "/settings/accounts/test" ? { status: 201, body: { href: "/settings/accounts", notice: "Test agent started in Account A" } } : undefined,
    );
    fireEvent.click(screen.getByRole("button", { name: "More for Account A" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Start a test agent" }));
    const toasts = screen.getByRole("log", { name: "Presses" });
    expect(await within(toasts).findByText("Test agent started in Account A")).toBeTruthy();
    expect(within(toasts).getByText("Sent: Start a test agent in Account A")).toBeTruthy();
    expect(posted(asked)).toEqual(["POST /settings/accounts/test label=Account+A"]);
  });

  it("keeps the page live while a test agent is on its way, and marks the limit at once (#7647)", async () => {
    const { asked } = await opened("/settings/accounts", accounts([account()]), (path) => ({ status: 202, body: { href: "/settings/accounts", notice: `Done ${path}` } }));
    const release = hold("/settings/accounts/test");
    fireEvent.click(screen.getByRole("button", { name: "More for Account A" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Start a test agent" }));
    const toasts = screen.getByRole("log", { name: "Presses" });
    await within(toasts).findByText("Sending: Start a test agent in Account A");
    const mark = screen.getByRole("button", { name: "Mark" }) as HTMLButtonElement;
    for (const one of [mark, screen.getByRole("button", { name: "Replace" }), screen.getByRole("button", { name: "More for Account A" })]) expect((one as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(mark);
    expect(await within(toasts).findByText("Done /settings/accounts/limit")).toBeTruthy();
    expect(posted(asked)).toEqual(["POST /settings/accounts/limit label=Account+A&hours=5"]);
    release();
    expect(await within(toasts).findByText("Done /settings/accounts/test")).toBeTruthy();
  });

  it("adds a deep task by the same four steps, naming the stronger model, and stores and tests it as deep (#7010)", async () => {
    const withAdd = account({ presses: ["replace", "test", "remove", "add_deep", "mark_limit"] });
    const { asked, router } = await opened("/settings/accounts", accounts([withAdd]), (path) =>
      path === "/settings/accounts/address" ? { status: 202, body: { href: "/settings/accounts?setup=Account+A&step=4&depth=deep", notice: "Start address stored" } } : undefined,
    );
    fireEvent.click(screen.getByRole("button", { name: "More for Account A" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Add a deep task" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a deep task to Account A" });
    expect(where(router)).toBe("/settings/accounts?setup=Account+A&depth=deep");
    expect(within(dialog).getByRole("heading", { name: "Make a second scheduled task" })).toBeTruthy();
    expect(within(dialog).getByText("Fable 5.2 medium, or Opus 5.5 high")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    await waitFor(() => expect(where(router)).toBe("/settings/accounts?setup=Account+A&step=2&depth=deep"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    fireEvent.change(await within(dialog).findByLabelText("Token"), { target: { value: "sk-ant-oat01-secret" } });
    fireEvent.change(within(dialog).getByLabelText("Address"), { target: { value: URL_A } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(where(router)).toBe("/settings/accounts?setup=Account+A&step=4&depth=deep"));
    expect(posted(asked).at(-1)).toBe(`POST /settings/accounts/address label=Account+A&url=${encodeURIComponent(URL_A)}&token=sk-ant-oat01-secret&depth=deep`);
  });

  it("tests and removes the deep task from the menu, and leaves the standard one", async () => {
    const withDeep = account({ presses: ["replace", "test", "remove", "replace_deep", "test_deep", "remove_deep", "mark_limit"], deep: { ready: true, stale: false, lastTest: null } });
    const { asked } = await opened("/settings/accounts", accounts([withDeep]), (path) =>
      path === "/settings/accounts/test" ? { status: 201, body: { href: "/settings/accounts", notice: "Test agent started in Account A" } } : path === "/settings/accounts/remove" ? { status: 200, body: { href: "/settings/accounts", notice: "Removed" } } : undefined,
    );
    fireEvent.click(screen.getByRole("button", { name: "More for Account A" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Test the deep task" }));
    expect(await within(screen.getByRole("log", { name: "Presses" })).findByText("Test agent started in Account A")).toBeTruthy();
    expect(posted(asked)).toEqual(["POST /settings/accounts/test label=Account+A&depth=deep"]);
    fireEvent.click(screen.getByRole("button", { name: "More for Account A" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove the deep task" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove the deep task of Account A" });
    expect(within(dialog).getByText(/standard ones still are/)).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Type the account's name to remove it"), { target: { value: "Account A" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove the deep task" }));
    await waitFor(() => expect(posted(asked).at(-1)).toBe("POST /settings/accounts/remove label=Account+A&typed=Account+A&depth=deep"));
  });

  it("marks one's own account at its limit for the hours picked, and offers Its limit has lifted while it is", async () => {
    const { asked } = await opened("/settings/accounts", accounts([account()]), (path) => (path === "/settings/accounts/limit" ? { status: 202, body: { href: "/settings/accounts", notice: "Marked at its limit" } } : undefined));
    fireEvent.change(screen.getByLabelText("How long Account A is at its limit"), { target: { value: "24" } });
    fireEvent.click(screen.getByRole("button", { name: "Mark" }));
    expect(await within(screen.getByRole("log", { name: "Presses" })).findByText("Marked at its limit")).toBeTruthy();
    expect(posted(asked)).toEqual(["POST /settings/accounts/limit label=Account+A&hours=24"]);
  });

  it("clears a limit with one press", async () => {
    const { asked } = await opened("/settings/accounts", accounts([account({ presses: ["replace", "test", "remove", "clear_limit"] })]), (path) =>
      path === "/settings/accounts/limit/clear" ? { status: 202, body: { href: "/settings/accounts", notice: "Limit cleared" } } : undefined,
    );
    fireEvent.click(screen.getByRole("button", { name: "Its limit has lifted" }));
    expect(await within(screen.getByRole("log", { name: "Presses" })).findByText("Limit cleared")).toBeTruthy();
    expect(posted(asked)).toEqual(["POST /settings/accounts/limit/clear label=Account+A"]);
  });

  it("offers the prompt to copy on a row whose saved prompt is out of date", async () => {
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: vi.fn(() => Promise.resolve()) } });
    await opened("/settings/accounts", accounts([account({ stale: true })]));
    const row = document.getElementById("account-1-Account-A") as HTMLElement;
    expect(within(row).getByRole("button", { name: "Copy the prompt" })).toBeTruthy();
  });
});

describe("the setup, one step a screen (#6857, #7405)", () => {
  const fresh = account({ ready: false, symbol: "bad", word: "Needs setup", presses: ["set_up", "mark_limit"], overwrites: null });

  it("opens from Set up at step 1, and goes Next and Back by address, so the browser's Back steps back", async () => {
    const { router } = await opened("/settings/accounts", accounts([fresh]));
    fireEvent.click(screen.getByRole("button", { name: "Set up" }));
    const dialog = await screen.findByRole("dialog", { name: "Set up Account A" });
    expect(where(router)).toBe("/settings/accounts?setup=Account+A");
    expect(within(dialog).getByRole("heading", { name: "Make a scheduled task" })).toBeTruthy();
    expect(within(dialog).getByRole("link", { name: /claude.ai\/code\/routines/ }).getAttribute("target")).toBe("_blank");
    expect(within(dialog).getByText("Version 1")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    await within(dialog).findByRole("heading", { name: "Give it a repository and an API trigger" });
    expect(where(router)).toBe("/settings/accounts?setup=Account+A&step=2");
    expect(within(dialog).getByText("frapplive/Frapp")).toBeTruthy();
    // The dialog's Back is the browser's: Forward returns to the step, and the browser's Back steps back too.
    fireEvent.click(within(dialog).getByRole("button", { name: "Back" }));
    await within(dialog).findByRole("heading", { name: "Make a scheduled task" });
    await act(() => router.navigate(1));
    await within(dialog).findByRole("heading", { name: "Give it a repository and an API trigger" });
    expect(within(screen.getByRole("list", { name: "Steps" })).getByRole("link", { name: /Trigger/ }).getAttribute("aria-current")).toBe("step");
    await act(() => router.navigate(-1));
    await within(dialog).findByRole("heading", { name: "Make a scheduled task" });
    // Closed, it steps back over every entry it added: the page's Back then leaves as it would have before.
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(where(router)).toBe("/settings/accounts");
    expect(router.state.historyAction).toBe("POP");
  });

  it("stores the address at step 3 and goes on to the test; a refusal keeps the address and never the token", async () => {
    let refuse = true;
    const { asked, router } = await opened("/settings/accounts?setup=Account+A&step=3", accounts([fresh]), (path) => {
      if (path !== "/settings/accounts/address") return undefined;
      if (refuse) return { status: 422, body: { problem: "That is not a start address." } };
      return { status: 202, body: { href: "/settings/accounts?setup=Account+A&step=4", notice: "Start address stored" } };
    });
    const dialog = await screen.findByRole("dialog", { name: "Set up Account A" });
    expect(within(dialog).getByText("Kept sealed, sent only to Anthropic, never shown again")).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Token"), { target: { value: "sk-ant-oat01-secret" } });
    fireEvent.change(within(dialog).getByLabelText("Address"), { target: { value: URL_A } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect((await within(dialog).findByRole("alert")).textContent).toBe("That is not a start address.");
    expect((within(dialog).getByLabelText("Address") as HTMLInputElement).value).toBe(URL_A);
    expect((within(dialog).getByLabelText("Token") as HTMLInputElement).value).toBe("");
    refuse = false;
    fireEvent.change(within(dialog).getByLabelText("Token"), { target: { value: "sk-ant-oat01-secret" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(where(router)).toBe("/settings/accounts?setup=Account+A&step=4"));
    expect(posted(asked)[1]).toBe(`POST /settings/accounts/address label=Account+A&url=${encodeURIComponent(URL_A)}&token=sk-ant-oat01-secret`);
  });

  it("holds Save off, and says why, while the console can't seal a token", async () => {
    await opened("/settings/accounts?setup=Account+A&step=3", accounts([fresh], { canStore: false }));
    const dialog = await screen.findByRole("dialog", { name: "Set up Account A" });
    expect(within(dialog).getByRole("alert").textContent).toBe("A token can't be kept until the console is connected to GitHub.");
    expect((within(dialog).getByRole("button", { name: "Save" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("starts a test agent at step 4, then offers Test again and Done", async () => {
    const ready = account({ presses: ["replace", "test", "remove", "mark_limit"] });
    const data = accounts([ready]);
    const { asked, router } = await opened("/settings/accounts?setup=Account+A", data, (path) => {
      if (path !== "/settings/accounts/test") return undefined;
      data.accounts = [{ ...ready, lastTest: TEST }];
      return { status: 201, body: { href: "/settings/accounts?setup=Account+A&step=4", notice: "Test agent started in Account A" } };
    });
    // Opened with no step, an account with an address starts at the test.
    const dialog = await screen.findByRole("dialog", { name: "Set up Account A" });
    expect(within(dialog).getByText("None started yet.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Start a test agent" }));
    expect(await within(dialog).findByText("Start 9 · Account A · by octo-owner · just now")).toBeTruthy();
    expect(posted(asked)).toEqual(["POST /settings/accounts/test label=Account+A&from=setup"]);
    expect(within(dialog).getByRole("link", { name: /Open session/ }).getAttribute("href")).toBe("https://claude.ai/code/session_x");
    expect(within(dialog).getByRole("button", { name: "Test again" })).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(where(router)).toBe("/settings/accounts");
  });

  it("closes on Escape and on ✕, back to the page under it", async () => {
    const { router } = await opened("/settings/accounts?setup=Account+A&step=2", accounts([fresh]));
    await screen.findByRole("dialog", { name: "Set up Account A" });
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(where(router)).toBe("/settings/accounts");
    await act(() => router.navigate("/settings/accounts?setup=Account+A&step=1"));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("asks before closing with a token typed, since Claude shows it only once", async () => {
    const asked = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const { router } = await opened("/settings/accounts?setup=Account+A&step=3", accounts([fresh]));
    const dialog = await screen.findByRole("dialog", { name: "Set up Account A" });
    fireEvent.change(within(dialog).getByLabelText("Token"), { target: { value: "sk-ant-oat01-secret" } });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(asked).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(where(router)).toBe("/settings/accounts"));
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it("opens no setup on an account that is not the reader's own", async () => {
    const { router } = await opened("/settings/accounts?setup=Theirs", accounts([account({ label: "Theirs", own: false, presses: [] })]));
    await waitFor(() => expect(where(router)).toBe("/settings/accounts"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Replace and Remove (#6880, #7405)", () => {
  it("replaces an address with one form and one press, and closes saying so", async () => {
    const { asked, router } = await opened("/settings/accounts", accounts([account()]), (path) =>
      path === "/settings/accounts/address" ? { status: 202, body: { href: "/settings/accounts", notice: "Start address stored" } } : undefined,
    );
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    const dialog = await screen.findByRole("dialog", { name: "Replace the start address of Account A" });
    expect(within(dialog).getByText("The one stored 1h ago is overwritten.")).toBeTruthy();
    fireEvent.change(within(dialog).getByLabelText("Token"), { target: { value: "sk-ant-oat01-new" } });
    fireEvent.change(within(dialog).getByLabelText("Address"), { target: { value: URL_A } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(where(router)).toBe("/settings/accounts"));
    expect(await screen.findByText("Start address stored")).toBeTruthy();
    expect(posted(asked)[0]).toContain("from=replace");
  });

  it("holds Remove off until the account's name is typed, then removes it", async () => {
    const { asked, router } = await opened("/settings/accounts", accounts([account()]), (path) =>
      path === "/settings/accounts/remove" ? { status: 202, body: { href: "/settings/accounts", notice: "Start address removed" } } : undefined,
    );
    fireEvent.click(screen.getByRole("button", { name: "More for Account A" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove the start address" }));
    const dialog = await screen.findByRole("dialog", { name: "Remove the start address of Account A" });
    expect(where(router)).toBe("/settings/accounts/remove?label=Account+A");
    const press = within(dialog).getByRole("button", { name: "Remove the start address" }) as HTMLButtonElement;
    expect(press.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Type the account's name to remove it"), { target: { value: "Account A" } });
    expect(press.disabled).toBe(false);
    fireEvent.click(press);
    await waitFor(() => expect(where(router)).toBe("/settings/accounts"));
    expect(await screen.findByText("Start address removed")).toBeTruthy();
    expect(posted(asked)).toEqual(["POST /settings/accounts/remove label=Account+A&typed=Account+A"]);
  });

  it("cancels back to the page", async () => {
    const { router } = await opened("/settings/accounts/replace?label=Account+A", accounts([account()]));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(where(router)).toBe("/settings/accounts"));
  });
});
