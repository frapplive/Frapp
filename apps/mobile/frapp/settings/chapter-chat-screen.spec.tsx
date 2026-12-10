import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  reportsAsked: [] as { status: string; enabled: boolean }[],
  permissionsLoaded: true,
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  toast,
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
  const { modulePermissions } = await vi.importActual<
    typeof import("@repo/hooks/module-settings")
  >("@repo/hooks/module-settings");
  const tiers = [
    { id: "t1", name: "Exec board", permissions: ["polls:create"] },
    { id: "t2", name: "Members", permissions: [] },
  ];
  return {
    ...actual,
    useChatReportAttachments: (_id: string, enabled: boolean) =>
      enabled
        ? {
            isPending: false,
            isError: false,
            data: [
              {
                filename: "flyer.pdf",
                content_type: "application/pdf",
                byte_size: 2048,
                download_url: "https://files.example/flyer.pdf",
              },
            ],
            refetch: vi.fn(),
          }
        : {
            isPending: true,
            isError: false,
            data: undefined,
            refetch: vi.fn(),
          },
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
      move: vi.fn(),
    }),
    useNewChannelForm: () => ({
      name: "study",
      setName: vi.fn(),
      categoryId: "none",
      setCategoryId: vi.fn(),
      isPrivate: false,
      setPrivate: vi.fn(),
      problem: null,
      unmet: null,
      sending: false,
      categoryOptions: [{ value: "none", label: "No category" }],
      save: state.saveChannel,
    }),
    useChapterAccent: () => null,
    useFeatureModule: (module?: { key: string }) => ({
      ready: true,
      on: module ? state.modules[module.key] !== false : true,
      canManage: state.permissions.includes("*"),
      pending: false,
      set: state.setModule,
    }),
    useWhoCan: () => ({
      loading: false,
      failed: false,
      retry: vi.fn(),
      hues: new Map(),
      rowsFor: (key: string) =>
        modulePermissions(key).map((entry) => ({
          permission: entry.permission,
          label: entry.label,
          description: entry.description,
          value: "Exec board",
        })),
      viewOf: () => ({
        canEdit: true,
        tiers: tiers.map((tier) => ({
          tier,
          held: tier.permissions.length > 0,
          reason: null,
          pending: false,
        })),
        rolesApart: [],
        addable: [],
        tierHeading: "Tiers",
        keptNote: "",
        setTier: state.setTier,
        takeAway: vi.fn(),
        add: vi.fn(),
      }),
    }),
    useMyPermissions: () => ({
      data: state.permissionsLoaded
        ? { permissions: state.permissions }
        : undefined,
    }),
    usePermissionList: () =>
      state.permissionsLoaded ? state.permissions : [],
    useChannels: () => ({
      data: state.channels,
      isError: false,
      refetch: vi.fn(),
    }),
    useChatReports: (status: string, _channel?: string, enabled = true) => {
      state.reportsAsked.push({ status, enabled });
      return {
        data: enabled ? state.reports[status] : undefined,
      isError: false,
      isPaused: false,
        error: null,
        refetch: vi.fn(),
      };
    },
    useResolveChatReport: () => ({ mutateAsync: state.resolve }),
    useRemoveReportedMessage: () => ({ mutateAsync: state.remove }),
    useMemberDisplayNames: () => ({
      nameFor: (id: string) => ({ u1: "Devin Okafor" })[id] ?? null,
    }),
    useNow: () => Date.parse("2026-12-09T12:00:00Z"),
    useOrgConfig: () => ({
      data: { birthday_channel_id: null },
      isError: false,
    }),
    usePatchOrgConfig: () => ({ mutateAsync: state.patch }),
    usePendingConfigKeys: () => new Set(),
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
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const GENERAL = { id: "c1", name: "general", type: "PUBLIC" };
const ANNOUNCE = {
  id: "c2",
  name: "announcements",
  type: "PUBLIC",
  is_read_only: true,
};

function report(overrides: Record<string, unknown> = {}) {
  return {
    id: "r1",
    chapter_id: "ch",
    message_id: "m1",
    channel_id: "c1",
    reported_content: "buy my crypto",
    reported_sender_id: "u1",
    reported_author_name: null,
    reason: "spam",
    details: null,
    status: "open",
    created_at: "2026-12-09T11:00:00Z",
    resolved_at: null,
    resolved_by: null,
    reported_attachments: [],
    ...overrides,
  };
}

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
    state.setModule.mockResolvedValue(true);
    state.resolve.mockResolvedValue({});
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (screen: React.ReactNode) => {
    await act(async () => {
      tree = create(<FrappUi>{screen}</FrappUi>);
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
      "Discord import",
      "On the web",
      "Birthday posts",
    ].map((word) => said.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("opens the report queue and the channels as screens of their own", async () => {
    await draw(<ChapterChatScreen />);
    await press("Reports");
    expect(router.push).toHaveBeenCalledWith(
      "/x/settings-page?page=chapter-chat&view=reports",
    );
  });

  it("shows only the switch while Polls is off", async () => {
    state.modules = { polls: false };
    await draw(<ChapterChatScreen tab="polls" />);
    expect(switchNamed("Polls").props.value).toBe(false);
    expect(screenText(tree!)).toContain("No one can post a new poll in chat.");
    expect(screenText(tree!)).not.toContain("Who can");
  });

  it("turns Polls off at once and says only a failure", async () => {
    state.setModule.mockResolvedValue(false);
    await draw(<ChapterChatScreen tab="polls" />);
    await act(async () => switchNamed("Polls").props.onValueChange(false));
    expect(state.setModule).toHaveBeenCalledWith(false);
    expect(toast).toHaveBeenCalledWith({
      line: "Couldn't turn Polls off. Try again in a moment.",
    });
  });

  it("opens one permission's Who can as its own screen", async () => {
    await draw(<ChapterChatScreen tab="polls" />);
    const first = modulePermissions("polls")[0]!;
    await press(first.label);
    expect(router.push).toHaveBeenCalledWith(
      `/x/settings-page?page=chapter-chat&tab=polls&can=${encodeURIComponent(first.permission)}`,
    );
  });

  it("switches a tier on a permission's screen", async () => {
    const first = modulePermissions("polls")[0]!;
    await draw(<ChapterChatScreen tab="polls" can={first.permission} />);
    await act(async () => switchNamed("Exec board").props.onValueChange(false));
    expect(state.setTier).toHaveBeenCalled();
  });

  it("gives a viewer without chat admin no tools", async () => {
    state.permissions = ["members:view"];
    await draw(<ChapterChatScreen />);
    expect(screenText(tree!)).not.toContain("Reports");
    expect(screenText(tree!)).not.toContain("Birthday posts");
    // Nor counts the reports it can't see.
    expect(state.reportsAsked.every((asked) => !asked.enabled)).toBe(true);
  });

  it("lists the channels, each opening its settings where they are today", async () => {
    await draw(<ChannelsScreen />);
    await press("general");
    expect(router.push).toHaveBeenCalledWith("/channel-settings?channelId=c1");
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

    it("asks with the platform alert before removing", async () => {
      const alert = vi.spyOn(Alert, "alert").mockImplementation(() => {});
      state.remove.mockResolvedValue({ message_already_deleted: true });
      await draw(<ReportQueueScreen />);
      await press("Remove message from Devin Okafor");
      expect(state.remove).not.toHaveBeenCalled();
      const buttons = alert.mock.calls[0]![2]!;
      const confirm = buttons.find((button) => button.style === "destructive")!;
      await act(async () => confirm.onPress?.());
      expect(state.remove).toHaveBeenCalled();
      expect(toast).toHaveBeenCalledWith({
        line: "This message was already removed. The report is marked actioned.",
      });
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
      await press("Dismissed");
      await press("Open");
      const button = named(
        "Mark reviewed: report on message from Devin Okafor",
      )[0]!;
      await act(async () => button.props.onPress());
      expect(state.resolve).toHaveBeenCalledTimes(1);
      await act(async () => finish({}));
      expect(toast).toHaveBeenCalledWith({ line: "Report marked reviewed." });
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

    it("says an empty status", async () => {
      state.reports = { open: [] };
      await draw(<ReportQueueScreen />);
      expect(screenText(tree!)).toContain("No open reports.");
    });
  });
});
