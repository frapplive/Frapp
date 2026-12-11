import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { leave } from "../api.js";
import type { SettingsData, ShellData } from "../routes.js";
import { answer, drawApp, liveStream, hold } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", work: 0, incident: false, agents: [], moreAgents: 0 };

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
  jobs: [
    {
      slug: "backlog-grooming",
      name: "Backlog grooming",
      does: "Grooms the backlog.",
      enabled: false,
      weekdays: [0],
      at: "21:07",
      when: "Off",
      lastRun: { words: "Done · Yesterday in Account A", href: "https://claude.ai/code/session_1", outside: true },
      note: null,
    },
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

  it("lets the owner switch a job on with its days and time, and run it now (#7584)", async () => {
    const { asked } = await opened(true, (path) => {
      if (path === "/settings/jobs") return { status: 202, body: { notice: "Settings saved" } };
      if (path === "/settings/jobs/run") return { status: 202, body: { notice: "Started in Account A." } };
      return undefined;
    });
    const job = within(screen.getByRole("region", { name: "Jobs" })).getByRole("form", { name: "Backlog grooming" });
    expect(within(job).getByRole("link", { name: "Done · Yesterday in Account A" }).getAttribute("href")).toBe("https://claude.ai/code/session_1");
    fireEvent.change(within(job).getByLabelText("Runs on its schedule"), { target: { value: "1" } });
    fireEvent.click(within(job).getByLabelText("Wed"));
    fireEvent.change(within(job).getByLabelText("At, New York time"), { target: { value: "20:30" } });
    fireEvent.click(within(job).getByRole("button", { name: "Save" }));
    expect(await within(job).findByText("Settings saved")).toBeTruthy();
    const sent = asked.find((one) => one.startsWith("POST /settings/jobs"));
    expect(sent).toContain("job=backlog-grooming");
    expect(sent).toContain("enabled=1");
    expect(sent).toContain("weekdays=0%2C3");
    expect(sent).toContain("at=20%3A30");
    // Run now holds nothing typed, so its toast says what came of it.
    fireEvent.click(within(job).getByRole("button", { name: "Run now" }));
    const toasts = screen.getByRole("log", { name: "Presses" });
    expect(await within(toasts).findByText("Started in Account A.")).toBeTruthy();
    expect(within(toasts).getByText("Sent: Run Backlog grooming now")).toBeTruthy();
    expect(asked.some((one) => one.startsWith("POST /settings/jobs/run") && one.includes("job=backlog-grooming"))).toBe(true);
  });

  it("keeps every other Save and Run now live while one save is on its way, and sends a second at once (#7647)", async () => {
    const { asked } = await opened(true, (path) => ({ status: 202, body: { notice: `Saved ${path}` } }));
    const release = hold("/settings/stalls");
    const stuck = screen.getByRole("region", { name: "Stuck" });
    const save = within(stuck).getByRole("button", { name: "Save" });
    fireEvent.click(save);
    await waitFor(() => expect(save.getAttribute("aria-busy")).toBe("true"));
    const queue = within(screen.getByRole("region", { name: "Start queue" })).getByRole("button", { name: "Save" });
    const job = within(screen.getByRole("region", { name: "Jobs" })).getByRole("form", { name: "Backlog grooming" });
    for (const other of [queue, within(job).getByRole("button", { name: "Save" }), within(job).getByRole("button", { name: "Run now" })]) {
      expect([(other as HTMLButtonElement).disabled, other.getAttribute("aria-busy")]).toEqual([false, null]);
    }
    expect((save as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(queue);
    expect(await within(screen.getByRole("region", { name: "Start queue" })).findByText("Saved /settings/queue")).toBeTruthy();
    expect(asked.some((one) => one.startsWith("POST /settings/stalls"))).toBe(false);
    release();
    expect(await within(stuck).findByText("Saved /settings/stalls")).toBeTruthy();
    expect(save.getAttribute("aria-busy")).toBeNull();
  });

  it("shows everyone else a job read-only, with no Save or Run now", async () => {
    await opened(false);
    const job = within(screen.getByRole("region", { name: "Jobs" })).getByRole("form", { name: "Backlog grooming" });
    expect((within(job).getByLabelText("Runs on its schedule") as HTMLSelectElement).disabled).toBe(true);
    expect(within(job).queryByRole("button", { name: "Run now" })).toBeNull();
    expect(within(job).getByText("Only the owner changes or runs a job.")).toBeTruthy();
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
