import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import { useRouter } from "expo-router";
import { Alert } from "react-native";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  modules: {} as Record<string, boolean>,
  setModule: vi.fn(),
  channels: [] as unknown[] | undefined,
  reports: {} as Record<string, unknown[] | undefined>,
  resolve: vi.fn(),
  remove: vi.fn(),
  patch: vi.fn(),
  offline: false,
  setTier: vi.fn(),
  categories: [] as { id: string; name: string; display_order: number }[],
  createCategory: vi.fn(() => true),
  removeCategory: vi.fn(async () => true),
  saveChannel: vi.fn(),
  moveCategory: vi.fn(),
  reportsAsked: [] as { status: string; enabled: boolean }[],
  permissionsLoaded: true,
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
const shareNamedFile = vi.hoisted(() => vi.fn(async () => true));
vi.mock("@/lib/more/document-file", () => ({ shareNamedFile }));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/chat-core/reported-message-reads", () => ({
  reportedMessageTimeline: {},
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  const { chapterChatHookMocks } =
    await import("@repo/hooks/chapter-chat-fixtures");
  return {
    ...actual,
    ...chapterChatHookMocks(state, vi.fn),
    useChannelTree: () => ({
      loaded: state.channels !== undefined,
      failed: false,
      retry: vi.fn(),
      channels: state.channels ?? [],
      categories: state.categories,
      sections: actual.channelTree(
        (state.channels ?? []) as never[],
        state.categories,
      ),
    }),
    useCategoryActions: () => ({
      waiting: false,
      create: state.createCategory,
      rename: vi.fn(async () => true),
      remove: state.removeCategory,
    }),
    useArrangeChannels: () => ({
      waiting: false,
      moveChannel: vi.fn(),
      moveCategory: state.moveCategory,
    }),
    useNewChannelForm: () => ({
      name: "study",
      setName: vi.fn(),
      categoryId: "none",
      setCategoryId: vi.fn(),
      problem: null,
      unmet: null,
      sending: false,
      categoryOptions: [{ value: "none", label: "No category" }],
      save: state.saveChannel,
    }),
    useChapterAccent: () => null,
  };
});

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

import { modulePermissions } from "@repo/hooks/module-settings";
import {
  ChannelsScreen,
  ChapterChatScreen,
  ReportQueueScreen,
} from "@/frapp/settings/chapter-chat-screen";
import {
  ANNOUNCEMENTS_CHANNEL as ANNOUNCE,
  GENERAL_CHANNEL as GENERAL,
  chatReportFixture as report,
} from "@repo/hooks/chapter-chat-fixtures";
import { AskHost } from "@/frapp/ui/ask-host";
import { tellOpenedAgain } from "@/frapp/ui/opened-again";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { viewWord } from "@/test/view-word";

/** Settings › Chapter › Chat on the phone (3F7, #7449; R12Phones). */
describe("the phone's Chapter › Chat", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["*"];
    state.modules = {};
    state.channels = [GENERAL, ANNOUNCE];
    state.reports = { open: [report()] };
    state.offline = false;
    state.categories = [];
    state.reportsAsked = [];
    state.permissionsLoaded = true;
    state.setModule.mockResolvedValue(null);
    state.resolve.mockResolvedValue({});
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (screen: React.ReactNode) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          {screen}
          <AskHost />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const named = (label: string) =>
    tree!.root.findAll((node) => {
      const name = node.props.accessibilityLabel as string | undefined;
      return (
        (node.type as unknown) === "Pressable" &&
        (name === label || name?.startsWith(`${label}, `) === true)
      );
    });
  const press = async (label: string) => {
    const node = named(label)[0];
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };
  const switchNamed = (label: string) =>
    tree!.root.find(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onValueChange === "function",
    );

  it("draws web's Chat tab in web's order", async () => {
    await draw(<ChapterChatScreen />);
    const said = screenText(tree!);
    const order = [
      "Always on",
      "Tools",
      "Channels",
      "2 channels",
      "Reports",
      "1 open",
      "Birthday posts",
    ].map((word) => said.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("opens the report queue and the channels as screens of their own", async () => {
    await draw(<ChapterChatScreen />);
    await press("Reports");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=chapter-chat&view=reports",
    );
  });

  it("shows only the switch while Polls is off", async () => {
    state.modules = { polls: false };
    await draw(<ChapterChatScreen tab="polls" />);
    expect(switchNamed("Polls").props.value).toBe(false);
    expect(screenText(tree!)).toContain("Nothing was deleted.");
    expect(screenText(tree!)).not.toContain("Who can");
  });

  it("turns Polls off at once and says only a failure", async () => {
    state.setModule.mockResolvedValue(new TypeError("Network request failed"));
    await draw(<ChapterChatScreen tab="polls" />);
    await act(async () => switchNamed("Polls").props.onValueChange(false));
    expect(state.setModule).toHaveBeenCalledWith(false);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't turn Polls off. No connection.",
      }),
    );
  });

  it("opens one permission's Who can as its own screen", async () => {
    await draw(<ChapterChatScreen tab="polls" />);
    const first = modulePermissions("polls")[0]!;
    await press(first.label);
    expect(router.push).toHaveBeenCalledWith(
      `/settings-page?page=chapter-chat&tab=polls&can=${encodeURIComponent(first.permission)}`,
    );
  });

  it("switches a tier on a permission's screen", async () => {
    const first = modulePermissions("polls")[0]!;
    await draw(<ChapterChatScreen tab="polls" can={first.permission} />);
    await act(async () => switchNamed("Exec board").props.onValueChange(false));
    expect(state.setTier).toHaveBeenCalled();
  });

  it("shows a config reader the birthday channel as a fact (#2571)", async () => {
    state.permissions = ["members:view", "chapter-config:view"];
    await draw(<ChapterChatScreen />);
    expect(screenText(tree!)).toContain("Birthday posts");
    expect(screenText(tree!)).toContain("View only");
    expect(screenText(tree!)).toContain("Off");
    // The row is a fact: it opens no channel sheet.
    const birthday = tree!.root.findAll(
      (node) =>
        typeof node.type !== "string" &&
        (node.props as Record<string, unknown>).setting === "birthday-posts",
    );
    expect(birthday.length).toBeGreaterThan(0);
    expect(birthday.every((node) => node.props.onOpen === undefined)).toBe(
      true,
    );
  });

  it("gives a viewer without chat admin no tools", async () => {
    state.permissions = ["members:view"];
    await draw(<ChapterChatScreen />);
    expect(screenText(tree!)).not.toContain("Reports");
    expect(screenText(tree!)).not.toContain("Birthday posts");
    // Nor counts the reports it can't see.
    expect(state.reportsAsked.every((asked) => !asked.enabled)).toBe(true);
  });

  it("lists the channels, each opening its details (#7899 row 8)", async () => {
    await draw(<ChannelsScreen />);
    await press("general");
    expect(router.push).toHaveBeenCalledWith("/channel-details?channel=c1");
  });

  it("shows one channel's reports when its details opened the queue (#7899 row 14)", async () => {
    await draw(<ReportQueueScreen channelId="c9" />);
    expect(state.reportsAsked).toContainEqual({
      status: "open",
      enabled: true,
      channel: "c9",
    });
  });

  it("moves a category a place, saving the chapter's whole order", async () => {
    state.categories = [
      { id: "k1", name: "Social", display_order: 0 },
      { id: "k2", name: "Committees", display_order: 1 },
    ];
    await draw(<ChannelsScreen />);
    const row = tree!.root.findAll(
      ({ props }) =>
        props.accessibilityActions && props.accessibilityLabel === "Social",
    )[0]!;
    await act(async () =>
      row.props.onAccessibilityAction({
        nativeEvent: { actionName: "moveDown" },
      }),
    );
    expect(state.moveCategory).toHaveBeenCalledWith(
      state.categories,
      expect.objectContaining({ ids: ["k2", "k1"] }),
    );
  });

  it("puts each channel under its category, with the categories to arrange", async () => {
    state.categories = [{ id: "k1", name: "Social", display_order: 0 }];
    state.channels = [GENERAL, { ...ANNOUNCE, category_id: "k1" }];
    await draw(<ChannelsScreen />);
    const said = screenText(tree!);
    expect(said).toContain("Categories");
    expect(said.indexOf("Social")).toBeLessThan(said.indexOf("announcements"));
    expect(said).toContain("No category");
  });

  it("opens New channel and creates it", async () => {
    await draw(<ChannelsScreen />);
    await press("New channel");
    await press("Create channel");
    expect(state.saveChannel).toHaveBeenCalled();
  });

  it("opens Arrange channels for who manages channels, and offers it to no one else (#7696)", async () => {
    await draw(<ChannelsScreen />);
    await press("Arrange channels");
    expect(router.push).toHaveBeenCalledWith("/arrange-channels");
    act(() => tree?.unmount());
    state.permissions = ["channels:create"];
    await draw(<ChannelsScreen />);
    expect(named("Arrange channels")).toHaveLength(0);
  });

  it("offers no New channel without channels:create", async () => {
    state.permissions = ["channels:manage"];
    await draw(<ChannelsScreen />);
    expect(named("New channel")).toHaveLength(0);
  });

  describe("the report queue (#6104)", () => {
    it("shows the evidence the report kept", async () => {
      await draw(<ReportQueueScreen />);
      const said = screenText(tree!);
      expect(said).toContain("Devin Okafor");
      expect(said).toContain("Spam");
      expect(said).toContain("buy my crypto");
    });

    it("lists a report's files and hands one to the share sheet once loaded", async () => {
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
      await draw(<ReportQueueScreen />);
      expect(screenText(tree!)).toContain("1 attachment");
      await press(
        "Show attachments: message from Devin Okafor, “buy my crypto” (Spam)",
      );
      await press("flyer.pdf");
      expect(shareNamedFile).toHaveBeenCalledWith(
        expect.objectContaining({
          url: "https://files.example/flyer.pdf",
          fileName: "flyer.pdf",
        }),
        expect.any(Function),
      );
    });

    it("marks a report reviewed", async () => {
      await draw(<ReportQueueScreen />);
      await press("Mark reviewed: report on message from Devin Okafor");
      expect(state.resolve).toHaveBeenCalledWith({
        id: "r1",
        status: "reviewed",
      });
    });

    it("asks in the app's own dialog before removing (#7947)", async () => {
      const alert = vi.spyOn(Alert, "alert").mockImplementation(() => {});
      state.remove.mockResolvedValue({ message_already_deleted: true });
      await draw(<ReportQueueScreen />);
      await press("Remove message from Devin Okafor");
      expect(state.remove).not.toHaveBeenCalled();
      expect(alert).not.toHaveBeenCalled();
      expect(screenText(tree!)).toContain(
        "Remove the message from Devin Okafor?",
      );
      await press("Remove message");
      expect(state.remove).toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "This message was already removed. The report is marked actioned.",
        }),
      );
    });

    it("offers Mark actioned, not Remove, once the message is gone", async () => {
      state.reports = { open: [report({ message_id: null })] };
      await draw(<ReportQueueScreen />);
      expect(named("Remove message from Devin Okafor")).toHaveLength(0);
      expect(
        named("Mark actioned: report on message from Devin Okafor").length,
      ).toBeGreaterThan(0);
    });

    it("holds every action offline, with the reason", async () => {
      state.offline = true;
      await draw(<ReportQueueScreen />);
      await press("Mark reviewed: report on message from Devin Okafor");
      expect(state.resolve).not.toHaveBeenCalled();
    });

    it("keeps a report held through a status switch while its write is in flight", async () => {
      let finish: (value: unknown) => void = () => {};
      state.resolve.mockReturnValue(
        new Promise((done) => {
          finish = done;
        }),
      );
      state.reports = { open: [report()], dismissed: [] };
      await draw(<ReportQueueScreen />);
      await press("Mark reviewed: report on message from Devin Okafor");
      await viewWord(() => tree!).pick("Dismissed");
      await viewWord(() => tree!).pick("Open");
      const button = named(
        "Mark reviewed: report on message from Devin Okafor",
      )[0]!;
      await act(async () => button.props.onPress());
      expect(state.resolve).toHaveBeenCalledTimes(1);
      await act(async () => finish({}));
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: "Report marked reviewed." }),
      );
    });

    it("says a role without the queue can't review it, and asks nothing", async () => {
      state.permissions = ["channels:manage"];
      await draw(<ReportQueueScreen />);
      const said = screenText(tree!);
      expect(said).toContain("Your role can't review reported messages.");
      expect(said).not.toContain("buy my crypto");
      expect(state.reportsAsked.every((asked) => !asked.enabled)).toBe(true);
    });

    it("says nothing until the permissions are known", async () => {
      state.permissionsLoaded = false;
      await draw(<ReportQueueScreen />);
      expect(screenText(tree!)).not.toContain("can't review");
    });

    it("goes back to Open when a notice opens it where it is", async () => {
      state.reports = { open: [report()], dismissed: [] };
      await draw(<ReportQueueScreen />);
      await viewWord(() => tree!).pick("Dismissed");
      expect(screenText(tree!)).not.toContain("Devin Okafor");
      await act(async () => tellOpenedAgain());
      expect(screenText(tree!)).toContain("Devin Okafor");
    });

    it("says an empty status", async () => {
      state.reports = { open: [] };
      await draw(<ReportQueueScreen />);
      expect(screenText(tree!)).toContain(EMPTY_PLACES.reports.line);
    });
  });
});
