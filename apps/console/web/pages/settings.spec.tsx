import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { leave } from "../api.js";
import type { SettingsData, ShellData } from "../routes.js";
import { answer, drawApp, liveStream } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", inbox: 0, queue: 0, pulls: 0, incident: false, agents: [], moreAgents: 0 };

const settings = (owner: boolean): SettingsData => ({
  session: { login: owner ? "octo-owner" : "octo-second", ends: "December 16, 2026" },
  people: ["octo-owner", "octo-second"],
  agents: [
    { key: "gateway", title: "MCP gateway", detail: "2 Claude accounts connected", href: "/settings/gateway" },
    { key: "accounts", title: "Starting agents", detail: "1 Claude account can be started", href: "/settings/accounts" },
  ],
  forms: [
    {
      id: "stalls",
      title: "Stuck",
      path: "/settings/stalls",
      fields: [
        { name: "flag_hours", label: "Flag after, in hours", value: 6, least: 1, most: 336, note: "An issue with no activity this long is stuck." },
        { name: "release_hours", label: "Release after, in hours", value: 12, least: 1, most: 336, note: "Still stuck this long, it goes back on the board." },
      ],
      readOnly: "Only the owner changes these.",
    },
    { id: "queue", title: "Start queue", path: "/settings/queue", fields: [{ name: "at_a_time", label: "At a time", value: 3, least: 1, most: 10, note: "How many run at once." }], readOnly: "Only the owner changes this." },
  ],
  owner,
});

type Write = (path: string, form: URLSearchParams) => { status: number; body: unknown } | undefined;

async function opened(owner: boolean, write?: Write, data: SettingsData = settings(owner)) {
  const asked = answer({ "/shell.json": SHELL, "/settings.json": data }, 200, write);
  liveStream();
  const drawn = drawApp("/settings");
  await screen.findByRole("region", { name: "Session" });
  return { asked, ...drawn };
}

afterEach(() => vi.unstubAllGlobals());

describe("Settings (#7405)", () => {
  it("draws the session, who can sign in, and the agents' two pages as links", async () => {
    await opened(true);
    const session = screen.getByRole("region", { name: "Session" });
    expect(within(session).getByText("octo-owner")).toBeTruthy();
    expect(within(session).getByText("December 16, 2026")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Who can sign in" })).getAllByText("GitHub")).toHaveLength(2);
    const agents = screen.getByRole("region", { name: "Agents" });
    expect(within(agents).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/settings/gateway", "/settings/accounts"]);
    expect(within(agents).getByText("2 Claude accounts connected")).toBeTruthy();
    // The stuck rule and the start queue keep their anchors, which the Queue and the Roadmap link to.
    expect(document.getElementById("stalls")).toBeTruthy();
    expect(document.getElementById("queue")).toBeTruthy();
  });

  it("lets the owner save the stuck rule, and says so in place", async () => {
    // The read after the save has the new number, as the server's would: the line stays.
    const saved = settings(true);
    const { asked } = await opened(true, (path) => {
      if (path !== "/settings/stalls") return undefined;
      const field = saved.forms[0]?.fields[0];
      if (field) Object.assign(field, { value: 8 });
      return { status: 202, body: { notice: "Settings saved" } };
    }, saved);
    const stuck = screen.getByRole("region", { name: "Stuck" });
    fireEvent.change(within(stuck).getByLabelText("Flag after, in hours"), { target: { value: "8" } });
    fireEvent.click(within(stuck).getByRole("button", { name: "Save" }));
    expect(await within(stuck).findByText("Settings saved")).toBeTruthy();
    await waitFor(() => expect(asked.filter((one) => one === "/settings.json").length).toBeGreaterThan(1));
    expect(within(stuck).getByText("Settings saved")).toBeTruthy();
    const sent = asked.find((one) => one.startsWith("POST /settings/stalls"));
    expect(sent).toContain("flag_hours=8");
    expect(sent).toContain("release_hours=12");
  });

  it("says why a save was refused, keeping what was typed", async () => {
    // The browser holds the field to its bounds; the server's own refusal is said the same way.
    await opened(true, (path) => (path === "/settings/queue" ? { status: 403, body: { problem: "Only the owner changes how many agents run at once." } } : undefined));
    const queue = screen.getByRole("region", { name: "Start queue" });
    fireEvent.change(within(queue).getByLabelText("At a time"), { target: { value: "4" } });
    fireEvent.click(within(queue).getByRole("button", { name: "Save" }));
    expect((await within(queue).findByRole("alert")).textContent).toBe("Only the owner changes how many agents run at once.");
    expect((within(queue).getByLabelText("At a time") as HTMLInputElement).value).toBe("4");
  });

  it("shows everyone else the same numbers, read-only, with no Save", async () => {
    await opened(false);
    const stuck = screen.getByRole("region", { name: "Stuck" });
    expect((within(stuck).getByLabelText("Flag after, in hours") as HTMLInputElement).disabled).toBe(true);
    expect(within(stuck).queryByRole("button", { name: "Save" })).toBeNull();
    expect(within(stuck).getByText("Only the owner changes these.")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Start queue" })).getByText("Only the owner changes this.")).toBeTruthy();
  });

  it("signs out from its last row, leaving the app with a full load", async () => {
    const went = vi.spyOn(leave, "to").mockImplementation(() => undefined);
    const { asked } = await opened(true, (path) => (path === "/auth/logout" ? { status: 200, body: {} } : undefined));
    fireEvent.click(within(screen.getByRole("region", { name: "Sign out" })).getByRole("button", { name: /Sign out/ }));
    await waitFor(() => expect(went).toHaveBeenCalledWith("/"));
    expect(asked.some((one) => one.startsWith("POST /auth/logout"))).toBe(true);
  });

  it("says the line a form left when it lands here without the app", async () => {
    const asked = answer({ "/shell.json": SHELL, "/settings.json": settings(true), "/notice.json?done=settings_saved": { notice: { kind: "ok", words: "Settings saved" } } });
    liveStream();
    const { router } = drawApp("/settings?done=settings_saved");
    expect(await screen.findByText("Settings saved")).toBeTruthy();
    expect(asked).toContain("/notice.json?done=settings_saved");
    await waitFor(() => expect(router.state.location.search).toBe(""));
  });

  it("marks Settings in the sidebar's menu on Starting agents too, and not on the MCP gateway", async () => {
    answer({ "/shell.json": SHELL, "/settings/accounts.json": { accounts: [], started: [], canStore: true, noKey: "", prompt: { text: "", version: "" }, tasks: { href: "", label: "", repository: "" }, limitHours: [], limitDefault: 5 } });
    liveStream();
    drawApp("/settings/accounts");
    await screen.findByRole("heading", { level: 1, name: "Starting agents" });
    const menu = (await screen.findByLabelText("Your menu")).closest("details") as HTMLElement;
    expect(within(menu).getByRole("link", { name: "Settings" }).getAttribute("aria-current")).toBe("page");
    expect(within(menu).getByRole("link", { name: "MCP gateway" }).getAttribute("aria-current")).toBeNull();
  });
});
