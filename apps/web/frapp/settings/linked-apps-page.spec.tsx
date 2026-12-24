import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const google = vi.hoisted(() => ({
  status: {
    data: undefined as unknown,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  },
  connect: vi.fn(),
  disconnect: vi.fn(),
  connecting: false,
  disconnecting: false,
}));
const calendar = vi.hoisted(() => ({
  link: {
    data: undefined as { url: string } | undefined,
    isError: false,
    isFetching: false,
  },
  apps: null,
  want: vi.fn(),
  copy: vi.fn(),
  copyShown: null as "copied" | "failed" | null,
  reset: vi.fn(),
  resetting: false,
}));
const discord = vi.hoisted(() => ({
  chapterId: "c1" as string | null,
  link: {
    data: undefined as unknown,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  },
  start: vi.fn(),
  unlink: vi.fn(),
  confirming: false,
  busy: false,
}));

vi.mock("./linked-apps-actions", () => ({
  useGoogleCalendarRow: () => google,
  useCalendarLinkRow: () => calendar,
  useDiscordRow: () => discord,
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useCurrentChapter: () => ({ data: { name: "Northfield" } }),
  };
});

import { LinkedAppsPage } from "./linked-apps-page";

function row(name: string) {
  return screen
    .getByText(name)
    .closest("[class*='fr:min-h-row']")! as HTMLElement;
}

/** Settings › Linked apps in the new look (3F3, #7445; R15Settings). */
describe("Linked apps", () => {
  beforeEach(() => {
    google.status.data = {
      available: true,
      connected: false,
      status: null,
      google_email: null,
    };
    google.status.isError = false;
    discord.chapterId = "c1";
    discord.link.data = { linked: false, available: true };
    discord.link.isError = false;
    calendar.link.isError = false;
    for (const fn of [
      google.connect,
      google.disconnect,
      calendar.copy,
      calendar.reset,
      discord.start,
      discord.unlink,
    ]) {
      fn.mockReset();
    }
  });

  it("puts the three under the chapter's name, in the phone's order", () => {
    render(<LinkedAppsPage />);
    expect(screen.getByText("Northfield")).toBeInTheDocument();
    const names = ["Google Calendar", "Calendar apps", "Discord"].map((name) =>
      screen.getByText(name),
    );
    for (let index = 1; index < names.length; index++) {
      expect(
        names[index - 1]!.compareDocumentPosition(names[index]!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it("draws one never linked with a grey circle and Connect", async () => {
    render(<LinkedAppsPage />);
    const gcal = within(row("Google Calendar"));
    expect(gcal.getByRole("button", { name: "Not connected" })).toHaveAttribute(
      "data-status",
      "excused",
    );
    await userEvent.click(gcal.getByRole("button", { name: "Connect" }));
    expect(google.connect).toHaveBeenCalled();
    await userEvent.click(
      within(row("Discord")).getByRole("button", { name: "Connect" }),
    );
    expect(discord.start).toHaveBeenCalled();
  });

  it("draws an ended sign-in in red with Reconnect", async () => {
    google.status.data = {
      available: true,
      connected: true,
      status: "needs_reconnect",
      google_email: "maya@example.edu",
    };
    render(<LinkedAppsPage />);
    const gcal = within(row("Google Calendar"));
    expect(gcal.getByText("Sign-in ended")).toBeInTheDocument();
    expect(gcal.getByRole("button", { name: "Expired" })).toHaveAttribute(
      "data-status",
      "absent",
    );
    await userEvent.click(gcal.getByRole("button", { name: "Reconnect" }));
    expect(google.connect).toHaveBeenCalled();
  });

  it("draws a link with a green check and the account; Disconnect asks first", async () => {
    google.status.data = {
      available: true,
      connected: true,
      status: "active",
      google_email: "maya@example.edu",
    };
    render(<LinkedAppsPage />);
    const gcal = within(row("Google Calendar"));
    expect(gcal.getByText("maya@example.edu")).toBeInTheDocument();
    expect(gcal.getByRole("button", { name: "Connected" })).toHaveAttribute(
      "data-status",
      "done",
    );
    expect(gcal.queryByRole("button", { name: "Connect" })).toBeNull();
    await userEvent.click(
      gcal.getByRole("button", { name: "More for Google Calendar" }),
    );
    expect(
      screen.getByRole("menuitem", { name: "Open Google Calendar" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "Disconnect" }));
    expect(google.disconnect).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", {
      name: "Disconnect Google Calendar?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Disconnect" }),
    );
    expect(google.disconnect).toHaveBeenCalled();
  });

  it("leaves Google Calendar out where the server doesn't offer it", () => {
    google.status.data = {
      available: false,
      connected: false,
      status: null,
      google_email: null,
    };
    render(<LinkedAppsPage />);
    expect(screen.queryByText("Google Calendar")).toBeNull();
  });

  it("says a failed read and offers to read again, never 'Not connected'", async () => {
    google.status.isError = true;
    render(<LinkedAppsPage />);
    const gcal = within(row("Google Calendar"));
    expect(
      gcal.getByText("Couldn't load your Google Calendar connection"),
    ).toBeInTheDocument();
    await userEvent.click(gcal.getByRole("button", { name: "Try again" }));
    expect(google.status.refetch).toHaveBeenCalled();
  });

  it("copies the calendar link, and a new link asks first", async () => {
    calendar.link.data = { url: "webcal://x" };
    render(<LinkedAppsPage />);
    const apps = within(row("Calendar apps"));
    await userEvent.click(apps.getByRole("button", { name: "Copy link" }));
    expect(calendar.copy).toHaveBeenCalled();
    await userEvent.click(
      apps.getByRole("button", { name: "More for Calendar apps" }),
    );
    await userEvent.click(
      screen.getByRole("menuitem", { name: "Make a new link" }),
    );
    expect(calendar.reset).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Reset link" }));
    expect(calendar.reset).toHaveBeenCalled();
  });

  it("offers Unlink as Discord's button once linked, and asks first", async () => {
    discord.link.data = {
      linked: true,
      available: true,
      discord_username: "maya",
    };
    render(<LinkedAppsPage />);
    const row_ = within(row("Discord"));
    expect(row_.getByText("maya")).toBeInTheDocument();
    // No one-item menu (#7900).
    expect(
      row_.queryByRole("button", { name: "More for Discord" }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      row_.getByRole("button", { name: "Unlink: Discord" }),
    );
    expect(discord.unlink).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: "Unlink Discord?" });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Unlink" }),
    );
    expect(discord.unlink).toHaveBeenCalled();
  });
});
