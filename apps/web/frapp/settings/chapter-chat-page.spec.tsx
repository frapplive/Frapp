import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  tab: null as string | null,
  permissions: ["*"] as string[],
  modules: {} as Record<string, boolean>,
  setModule: vi.fn(),
  channels: [] as unknown[] | undefined,
  reports: {} as Record<string, unknown[] | undefined>,
  reportsError: false,
  resolve: vi.fn(),
  remove: vi.fn(),
  birthday: null as string | null,
  patch: vi.fn(),
  replace: vi.fn(),
  offline: false,
  setTier: vi.fn(),
  reportsAsked: [] as { status: string; enabled: boolean; channel?: string }[],
  goTo: vi.fn(),
  askDetails: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: state.replace, push: vi.fn() }),
  usePathname: () => "/settings/chapter/chat",
  useSearchParams: () =>
    new URLSearchParams(state.tab ? `tab=${state.tab}` : ""),
}));
// The Channels view has its own spec (`chapter-channels.spec.tsx`).
vi.mock("./chapter-channels", () => ({
  ChannelsView: ({
    onOpenChannel,
  }: {
    onOpenChannel: (channelId: string) => void;
  }) => (
    <button type="button" onClick={() => onOpenChannel("c1")}>
      general
    </button>
  ),
}));
vi.mock("../shell/open-channel", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOpenChannel: () => ({ askDetails: state.askDetails }),
  useGoToConversation: () => state.goTo,
}));
// The import has its own specs (`discord-import/*.spec.tsx`).
vi.mock("./discord-import/discord-import-view", () => ({
  DiscordImportView: () => <p>The import</p>,
  DiscordImportGate: ({ reason }: { reason: string }) => (
    <p>{`Gate: ${reason}`}</p>
  ),
  useDiscordReturn: () => ({ handshake: null, resumeBot: false, page: null }),
}));
vi.mock("./discord-import/states", () => ({
  DiscordImportRowValue: () => "Not started",
}));
// `useReportQueueActions` reads its siblings at their own paths.
vi.mock("@repo/hooks/use-chat-reports", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useResolveChatReport: () => ({ mutateAsync: state.resolve }),
  useRemoveReportedMessage: () => ({ mutateAsync: state.remove }),
}));
vi.mock("@repo/hooks/use-chat", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChannels: () => ({ data: state.channels }),
}));
vi.mock("@repo/chat-core/reported-message-reads", () => ({
  reportedMessageTimeline: {},
}));
const readNotices = vi.hoisted(() => vi.fn());

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  const { chapterChatHookMocks } =
    await import("@repo/hooks/chapter-chat-fixtures");
  return {
    ...actual,
    ...chapterChatHookMocks(state, vi.fn),
    useMarkNotificationScreensSeen: readNotices,
    useChannelTree: () => ({
      loaded: state.channels !== undefined,
      channels: state.channels ?? [],
    }),
  };
});

import { modulePermissions } from "@repo/hooks/module-settings";
import { SYSTEM_SENDER_ID } from "@repo/validation";
import {
  ANNOUNCEMENTS_CHANNEL as ANNOUNCE,
  GENERAL_CHANNEL as GENERAL,
  chatReportFixture as report,
} from "@repo/hooks/chapter-chat-fixtures";
import { ChapterChatPage } from "./chapter-chat-page";

const pollsPermissions = () => modulePermissions("polls");

const AUDIT = { id: "c3", name: "audit-log", type: "text", is_audit_log: true };

/** Settings › Chapter › Chat in the new look (3F7, #7449; R12Chapter). */
describe("Chapter › Chat", () => {
  beforeEach(() => {
    state.askDetails = vi.fn();
    state.goTo = vi.fn();
    state.tab = null;
    state.permissions = ["*"];
    state.modules = {};
    state.channels = [GENERAL, ANNOUNCE, AUDIT];
    state.reports = { open: [report()] };
    state.reportsError = false;
    state.birthday = null;
    state.offline = false;
    state.reportsAsked = [];
    for (const fn of [
      state.setModule,
      state.resolve,
      state.remove,
      state.patch,
      state.replace,
      state.setTier,
      toast,
    ]) {
      fn.mockReset();
    }
    state.setModule.mockResolvedValue(null);
    state.resolve.mockResolvedValue({});
    state.patch.mockResolvedValue({});
  });

  it("opens on the Chat tab: always on, its tools, then birthday posts", () => {
    render(<ChapterChatPage />);
    expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("Always on")).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Chat" })).toBeNull();
    expect(screen.getByText("3 channels")).toBeInTheDocument();
    expect(screen.getByText("1 open")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Discord import/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Birthday posts" }),
    ).toBeInTheDocument();
  });

  it("keeps the tab in the address, in place: the web server isn't asked (#7605)", async () => {
    window.history.replaceState(null, "", "/settings/chapter/chat");
    render(<ChapterChatPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Polls" }));
    expect(state.replace).not.toHaveBeenCalled();
    expect(`${window.location.pathname}${window.location.search}`).toBe(
      "/settings/chapter/chat?tab=polls",
    );
    window.history.replaceState(null, "", "/");
  });

  it("hands the tab to the router where the page isn't the one in the address", async () => {
    render(<ChapterChatPage />);
    await userEvent.click(screen.getByRole("tab", { name: "Polls" }));
    expect(state.replace).toHaveBeenCalledWith(
      "/settings/chapter/chat?tab=polls",
    );
  });

  it("shows only the switch and what turning it on adds while Polls is off", () => {
    state.tab = "polls";
    state.modules = { polls: false };
    render(<ChapterChatPage />);
    expect(screen.getByRole("switch", { name: "Polls" })).not.toBeChecked();
    expect(
      screen.getByText(/No one can post a new poll in chat\./),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Who can" })).toBeNull();
  });

  it("turns Polls off at once, and says so only when it fails", async () => {
    state.tab = "polls";
    state.setModule.mockResolvedValue(new TypeError("Failed to fetch"));
    render(<ChapterChatPage />);
    await userEvent.click(screen.getByRole("switch", { name: "Polls" }));
    expect(state.setModule).toHaveBeenCalledWith(false);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't turn Polls off. No connection.",
      }),
    );
  });

  it("shows the switch as a fact with a lock, its word why, for a role that can't turn it", () => {
    state.tab = "polls";
    state.permissions = ["channels:manage", "members:view"];
    render(<ChapterChatPage />);
    // A fact, never a greyed switch or a sentence under it.
    expect(screen.queryByRole("switch", { name: "Polls" })).toBeNull();
    const lock = screen.getByRole("button", {
      name: "Locked for your role",
    });
    expect(lock.parentElement).toHaveTextContent(/^On$/);
    expect(screen.queryByText(/Your role can't/)).toBeNull();
  });

  it("opens a Who can row's tiers as switches inside the window", async () => {
    state.tab = "polls";
    render(<ChapterChatPage />);
    const whoCan = screen.getByRole("heading", { name: "Who can" });
    expect(whoCan).toBeInTheDocument();
    const first = pollsPermissions()[0]!;
    await userEvent.click(screen.getByRole("button", { name: first.label }));
    const tier = screen.getByRole("switch", { name: "Exec board" });
    expect(tier).toBeChecked();
    await userEvent.click(tier);
    expect(state.setTier).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Polls" }));
    expect(
      screen.getByRole("heading", { name: "Who can" }),
    ).toBeInTheDocument();
  });

  it("lists the channels, each opening its Details in Chat (#7899 row 8)", async () => {
    render(<ChapterChatPage />);
    await userEvent.click(screen.getByText("Channels"));
    await userEvent.click(screen.getByRole("button", { name: /general/ }));
    expect(state.askDetails).toHaveBeenCalledWith("c1");
    expect(state.goTo).toHaveBeenCalledWith("/chat?channel=c1");
    expect(
      screen.queryByText(/open where they are today/),
    ).not.toBeInTheDocument();
  });

  it("opens the channels straight from today's Chat admin address", () => {
    render(<ChapterChatPage view="channels" />);
    expect(screen.getByRole("button", { name: /general/ })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Chat" })).toBeNull();
  });

  it("opens the page, not the channels, for a role that can't manage them", () => {
    state.permissions = ["members:view"];
    render(<ChapterChatPage view="channels" />);
    expect(screen.queryByRole("button", { name: /general/ })).toBeNull();
    expect(screen.getByRole("tab", { name: "Chat" })).toBeInTheDocument();
  });

  it("opens Discord import from its row, with the way back to Chat", async () => {
    render(<ChapterChatPage />);
    await userEvent.click(screen.getByText("Discord import"));
    expect(screen.getByText("The import")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Import from Discord" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chat" })).toBeInTheDocument();
  });

  it("opens Discord import straight from its address, for who manages channels", () => {
    render(<ChapterChatPage view="discord-import" />);
    expect(screen.getByText("The import")).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Chat" })).toBeNull();
    expect(readNotices).toHaveBeenCalledWith(["discord_import"], {
      enabled: true,
    });
  });

  it("says why, rather than dropping the view, for a role that can't manage channels", () => {
    state.permissions = ["members:view"];
    render(<ChapterChatPage view="discord-import" />);
    expect(screen.queryByText("The import")).toBeNull();
    expect(screen.getByText("Gate: denied")).toBeInTheDocument();
  });

  it("shows the Discord import row's state", () => {
    render(<ChapterChatPage />);
    expect(screen.getByText("Not started")).toBeInTheDocument();
  });

  it("gives a viewer without chat admin no tools and no birthday posts", () => {
    state.permissions = ["members:view"];
    render(<ChapterChatPage />);
    expect(screen.queryByText("Channels")).toBeNull();
    expect(screen.queryByText("Reports")).toBeNull();
    expect(
      screen.queryByRole("heading", { name: "Birthday posts" }),
    ).toBeNull();
  });

  it("shows a config reader the birthday channel as a fact (#2571)", () => {
    state.permissions = ["members:view", "chapter-config:view"];
    render(<ChapterChatPage />);
    expect(
      screen.getByRole("heading", { name: "Birthday posts" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "View only. Locked for your role" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Off")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Birthday posts/ })).toBeNull();
  });

  it("saves a birthday channel the moment it's picked", async () => {
    render(<ChapterChatPage />);
    await userEvent.click(
      screen.getByRole("button", { name: /Birthday posts/ }),
    );
    await userEvent.click(
      await screen.findByRole("option", { name: "#general" }),
    );
    expect(state.patch).toHaveBeenCalledWith({ birthday_channel_id: "c1" });
  });

  it("shows the announcements channel on Announcements, opening its Details", async () => {
    state.tab = "announcements";
    render(<ChapterChatPage />);
    expect(screen.getByText("#announcements")).toBeInTheDocument();
    expect(
      screen.queryByText("Who can post is set on the channel."),
    ).toBeNull();
    await userEvent.click(screen.getByText("Announcements channel"));
    expect(state.askDetails).toHaveBeenCalled();
    expect(state.goTo).toHaveBeenCalled();
  });

  describe("the report queue", () => {
    it("opens straight from a new report's address", () => {
      render(<ChapterChatPage view="reports" />);
      expect(screen.getByText("buy my crypto")).toBeInTheDocument();
      expect(screen.getByText("Devin Okafor")).toBeInTheDocument();
      expect(screen.getByText("Spam")).toBeInTheDocument();
      // The queue reads the report notices while it is open.
      expect(readNotices).toHaveBeenCalledWith(["chat_reports"], {
        enabled: true,
      });
    });

    it("shows one channel's reports when its Details opened the queue (#7899 row 14)", () => {
      render(<ChapterChatPage view="reports" item="c9" />);
      expect(state.reportsAsked).toContainEqual({
        status: "open",
        enabled: true,
        channel: "c9",
      });
    });

    it("opens the page, not the queue, for a role that can't review reports", () => {
      state.permissions = ["channels:manage"];
      render(<ChapterChatPage view="reports" />);
      expect(screen.queryByText("buy my crypto")).toBeNull();
      expect(screen.getByRole("tab", { name: "Chat" })).toBeInTheDocument();
      expect(state.reportsAsked.every((asked) => !asked.enabled)).toBe(true);
    });

    it("keeps a report held through a status switch while its write is in flight", async () => {
      let finish: (value: unknown) => void = () => {};
      state.resolve.mockReturnValue(
        new Promise((done) => {
          finish = done;
        }),
      );
      state.reports = { open: [report()], dismissed: [] };
      render(<ChapterChatPage view="reports" />);
      await userEvent.click(
        screen.getByRole("button", { name: /^Mark reviewed/ }),
      );
      await userEvent.click(screen.getByRole("radio", { name: "Dismissed" }));
      await userEvent.click(screen.getByRole("radio", { name: "Open" }));
      expect(
        screen.getByRole("button", { name: /^Mark reviewed/ }),
      ).toBeDisabled();
      await act(async () => finish({}));
      expect(
        screen.getByRole("button", { name: /^Mark reviewed/ }),
      ).toBeEnabled();
    });

    it("lists a report's attachments and loads them only when asked", async () => {
      state.reports = {
        open: [
          report({
            reported_attachments: [
              {
                filename: "flyer.pdf",
                byte_size: 2048,
                content_type: "application/pdf",
              },
            ],
          }),
        ],
      };
      render(<ChapterChatPage view="reports" />);
      expect(screen.getByText("1 attachment")).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /flyer\.pdf/ })).toBeNull();
      await userEvent.click(
        screen.getByRole("button", { name: /^Show attachments/ }),
      );
      expect(
        screen.getByRole("link", { name: /flyer\.pdf/ }).getAttribute("href"),
      ).toBe("https://files.example/flyer.pdf");
    });

    it("marks a report reviewed and says so", async () => {
      render(<ChapterChatPage view="reports" />);
      await userEvent.click(
        screen.getByRole("button", { name: /^Mark reviewed/ }),
      );
      expect(state.resolve).toHaveBeenCalledWith({
        id: "r1",
        status: "reviewed",
      });
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: "Report marked reviewed." }),
      );
    });

    it("removes a message only after asking", async () => {
      state.remove.mockResolvedValue({ message_already_deleted: false });
      render(<ChapterChatPage view="reports" />);
      await userEvent.click(screen.getByRole("button", { name: /^Remove/ }));
      expect(state.remove).not.toHaveBeenCalled();
      await userEvent.click(
        screen.getByRole("button", { name: "Remove message" }),
      );
      expect(state.remove).toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Message removed. The report is marked actioned.",
        }),
      );
    });

    it("says an unknown outcome as one, never as a server's 500", async () => {
      state.remove.mockRejectedValue(new TypeError("Failed to fetch"));
      render(<ChapterChatPage view="reports" />);
      await userEvent.click(screen.getByRole("button", { name: /^Remove/ }));
      await userEvent.click(
        screen.getByRole("button", { name: "Remove message" }),
      );
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: expect.stringMatching(/^Couldn't confirm the removal/),
        }),
      );
    });

    it("offers Mark actioned, not Remove, once the message is gone", () => {
      state.reports = { open: [report({ message_id: null })] };
      render(<ChapterChatPage view="reports" />);
      expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
      expect(
        screen.getByRole("button", { name: /^Mark actioned/ }),
      ).toBeInTheDocument();
    });

    it("offers no Remove on one of Frapp's audit log entries", () => {
      state.reports = {
        open: [
          report({ channel_id: "c3", reported_sender_id: SYSTEM_SENDER_ID }),
        ],
      };
      render(<ChapterChatPage view="reports" />);
      expect(screen.queryByRole("button", { name: /^Remove/ })).toBeNull();
    });

    it("holds every action offline", () => {
      state.offline = true;
      render(<ChapterChatPage view="reports" />);
      expect(
        screen.getByRole("button", { name: /^Mark reviewed/ }),
      ).toBeDisabled();
    });

    it("reads the other statuses, each with its empty line", async () => {
      state.reports = { open: [report()], dismissed: [] };
      render(<ChapterChatPage view="reports" />);
      await userEvent.click(screen.getByRole("radio", { name: "Dismissed" }));
      expect(screen.getByText("No dismissed reports.")).toBeInTheDocument();
    });

    it("says a failed read with a retry", () => {
      state.reports = {};
      state.reportsError = true;
      render(<ChapterChatPage view="reports" />);
      expect(screen.getByText("Couldn't load reports")).toBeInTheDocument();
      expect(
        within(document.body).getByRole("button", { name: "Try again" }),
      ).toBeInTheDocument();
    });
  });
});
