import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { inSettings } from "@/tests/in-settings";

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

const claude = vi.hoisted(() => ({
  link: {
    allowed: false,
    connected: undefined as boolean | undefined,
    addUrl: undefined as string | undefined,
    apps: { isLoading: false, isError: false, error: null, refetch: vi.fn() },
  },
  disconnect: vi.fn(),
}));
vi.mock("@repo/hooks/ai-connections", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useClaudeLink: () => claude.link,
  useClaudeQuestions: () => ["What's on my plate this week?"],
  useDisconnectAiApp: () => ({ isPending: false, mutate: claude.disconnect }),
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
  return screen.getByText(name).closest(".ui-row-row")! as HTMLElement;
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
    claude.link.allowed = false;
    claude.link.connected = undefined;
    claude.link.apps.isError = false;
    claude.disconnect.mockReset();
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

  describe("Claude", () => {
    beforeEach(() => {
      claude.link.allowed = true;
      claude.link.connected = false;
      claude.link.addUrl = "https://claude.ai/customize/connectors?x=1";
    });
    const openClaude = () => {
      inSettings("/settings/linked-apps", (level) => (
        <LinkedAppsPage {...level} />
      ));
      return userEvent.click(screen.getByRole("button", { name: "Claude" }));
    };

    it("is a row only for whoever may connect one", () => {
      claude.link.allowed = false;
      // An address opened on it falls back to the page.
      render(<LinkedAppsPage view="claude" />);
      expect(screen.queryByText("Claude")).toBeNull();
      expect(screen.getByText("Discord")).toBeInTheDocument();
    });

    it("shows what it could answer, and Connect goes to Claude's page", async () => {
      await openClaude();
      expect(screen.getByText("Exec meeting")).toBeInTheDocument();
      const connect = screen.getByRole("link", { name: "Connect Claude" });
      expect(connect).toHaveAttribute("href", claude.link.addUrl);
      expect(connect).toHaveAttribute("target", "_blank");
      await userEvent.click(
        screen.getByRole("button", { name: /Linked apps/ }),
      );
      expect(await screen.findByText("Discord")).toBeInTheDocument();
    });

    it("offers what to ask once connected, and asks before it disconnects", async () => {
      claude.link.connected = true;
      await openClaude();
      expect(screen.queryByText("Exec meeting")).toBeNull();
      expect(screen.getByText("Northfield")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /on my plate/ })).toHaveAttribute(
        "href",
        "https://claude.ai/new?q=What%27s+on+my+plate+this+week%3F",
      );
      await userEvent.click(
        screen.getByRole("button", { name: "More for Claude" }),
      );
      await userEvent.click(
        screen.getByRole("menuitem", { name: "Disconnect" }),
      );
      expect(claude.disconnect).not.toHaveBeenCalled();
      await userEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Disconnect",
        }),
      );
      expect(claude.disconnect).toHaveBeenCalledWith(
        "claude",
        expect.anything(),
      );
    });

    it("says its read failed, never 'Not connected'", async () => {
      claude.link.connected = undefined;
      claude.link.apps.isError = true;
      render(<LinkedAppsPage />);
      const claudeRow = within(row("Claude"));
      expect(
        claudeRow.queryByRole("button", { name: "Not connected" }),
      ).toBeNull();
      await userEvent.click(
        claudeRow.getByRole("button", { name: "Try again" }),
      );
      expect(claude.link.apps.refetch).toHaveBeenCalled();
    });
  });
});
