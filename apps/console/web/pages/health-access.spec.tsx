import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { AccessData, ShellData } from "../routes.js";
import { answer, drawApp, hold, liveStream } from "../testing/render.js";

const SHELL: ShellData = { login: "octo-owner", work: 0, incident: false, agents: [], moreAgents: 0 };

const ACCESS: AccessData = {
  rows: [
    {
      key: "gaps-host-api-example-com",
      title: "Cannot reach api.example.com",
      detail: "2 accounts hit it · host · Needed for: Its API. · 3 reports, the newest 4m ago",
      place: "Allow the host in that account's environment network settings.",
      href: "/issues/11",
      grant: [4, 3],
    },
    { key: "gaps-secret-sentry-auth-token", title: "Cannot reach SENTRY_AUTH_TOKEN", detail: "Account B · secret · Needed for: Reading errors. · 1h ago", place: "The owner sets it where it is read.", href: null, grant: [] },
  ],
  empty: "Every agent reached what it asked for.",
};

async function opened(at: string, data: AccessData = ACCESS) {
  const asked = answer({ "/shell.json": SHELL, "/health/access.json": data, "/work.json": { sections: [] } }, 200, (path) => (path === "/gaps/granted" ? { status: 200, body: { notice: "Marked granted" } } : undefined));
  liveStream();
  drawApp(at);
  await screen.findByRole("navigation", { name: "Health views" });
  return asked;
}

describe("Health › Access (#7600)", () => {
  it("lists each missing thing agents went on without once, with where it is put right, its issue, and Granted only for who may grant it", async () => {
    await opened("/health/access");
    const host = (await screen.findByText("Cannot reach api.example.com")).closest(".r") as HTMLElement;
    expect(host.id).toBe("gaps-host-api-example-com");
    expect(within(host).getByRole("img", { name: "Went on without it" })).toBeTruthy();
    expect(host.textContent).toContain("2 accounts hit it");
    expect(host.textContent).toContain("Allow the host in that account's environment network settings.");
    expect(within(host).getByRole("link", { name: "Cannot reach api.example.com" }).getAttribute("href")).toBe("/issues/11");
    const secret = screen.getByText("Cannot reach SENTRY_AUTH_TOKEN").closest(".r") as HTMLElement;
    // Nothing the reader may grant: no button at all.
    expect(within(secret).queryByRole("button")).toBeNull();
    expect(within(screen.getByRole("navigation", { name: "Health views" })).getByRole("link", { name: "Access" }).getAttribute("aria-current")).toBe("page");
  });

  it("marks every gap of a row with one press, and says what came of it in its toast", async () => {
    const asked = await opened("/health/access");
    fireEvent.click(await screen.findByRole("button", { name: "Granted: Cannot reach api.example.com" }));
    const toasts = screen.getByRole("log", { name: "Presses" });
    expect(await within(toasts).findByText("Marked granted")).toBeTruthy();
    expect(within(toasts).getByText("Sent: Granted: Cannot reach api.example.com")).toBeTruthy();
    expect(asked.filter((one) => one.startsWith("POST ")).map((one) => one.replace(/&?csrf=.*$/, "").replace(/&?once=[^&]*/, "").trim())).toEqual(["POST /gaps/granted ids=4%2C3"]);
  });

  it("keeps every other Granted live while one is on its way (#7647)", async () => {
    const two: AccessData = { ...ACCESS, rows: [ACCESS.rows[0]!, { ...ACCESS.rows[0]!, key: "gaps-host-b", title: "Cannot reach b.example.com", href: null, grant: [9] }] };
    const asked = await opened("/health/access", two);
    const release = hold("/gaps/granted");
    const first = await screen.findByRole("button", { name: "Granted: Cannot reach api.example.com" });
    fireEvent.click(first);
    const second = screen.getByRole("button", { name: "Granted: Cannot reach b.example.com" }) as HTMLButtonElement;
    expect([first.getAttribute("aria-busy"), second.disabled, second.getAttribute("aria-busy")]).toEqual(["true", false, null]);
    fireEvent.click(second);
    // Both are on their way at once: each its own press, each its own toast.
    const toasts = screen.getByRole("log", { name: "Presses" });
    expect(second.getAttribute("aria-busy")).toBe("true");
    expect(within(toasts).getByText("Sending: Granted: Cannot reach api.example.com")).toBeTruthy();
    expect(within(toasts).getByText("Sending: Granted: Cannot reach b.example.com")).toBeTruthy();
    release();
    await waitFor(() => expect(asked.filter((one) => one.startsWith("POST "))).toHaveLength(2));
    expect(await within(screen.getByRole("log", { name: "Presses" })).findAllByText("Marked granted")).toHaveLength(2);
  });

  it("says so when nothing is missing", async () => {
    await opened("/health/access", { rows: [], empty: "Every agent reached what it asked for." });
    expect(await screen.findByText("Every agent reached what it asked for.")).toBeTruthy();
  });
});
