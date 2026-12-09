import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useRouter } from "expo-router";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  council: false,
  chapterId: "ch-1" as string | null,
  quietOn: true,
  categories: {
    events: true,
    points: false,
    billing: true,
    tasks: true,
    service: true,
    members: true,
    recap: true,
  } as Record<string, boolean>,
  setQuietOn: vi.fn(),
  setWindow: vi.fn(),
  setCategory: vi.fn(),
  saveLevel: vi.fn(),
  channelPrefs: [] as {
    channel_id: string;
    level: string;
    set_on_channel?: boolean;
  }[],
  pickConversation: vi.fn(),
  push: { granted: true } as object | null,
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
  const actual = await vi.importActual<
    typeof import("@repo/hooks/settings-notifications")
  >("@repo/hooks/settings-notifications");
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  return {
    ...actual,
    conversationTitle: names.conversationTitle,
    useChapterAccent: () => null,
    usePermissionList: () => state.permissions,
    useCurrentChapter: () => ({ data: { name: "Northfield" } }),
    useChapterChatLevel: () => ({ data: "every" }),
    useSetChapterChatLevel: () => ({ mutateAsync: state.saveLevel }),
    useActivityNudgeSettings: () => ({ data: { enabled: true } }),
    useSetActivityNudgesEnabled: () => ({ mutate: vi.fn() }),
    useChannelNotificationPreferences: () => ({ data: state.channelPrefs }),
    useChannels: () => ({
      data: [
        { id: "a", name: "house", type: "PUBLIC" },
        { id: "b", name: "cabinet", type: "PUBLIC" },
      ],
    }),
    useViewerUserId: () => "me",
    useMemberDisplayNames: () => ({ byId: {} }),
    useNotificationLevel: () => ({
      known: true,
      picked: "off",
      nowLabel: "Muted",
      levels: [
        { value: "follow", label: "Follow my setting" },
        { value: "off", label: "Muted" },
      ],
      pick: state.pickConversation,
    }),
  };
});
vi.mock("@/lib/use-notification-preferences-sync", () => ({
  deviceTimeZone: () => "America/New_York",
  useNotificationPreferencesSync: () => ({
    quietHoursEnabled: state.quietOn,
    setQuietHoursEnabled: state.setQuietOn,
    quietHoursWindow: { start: "23:00", end: "08:00", tz: "America/New_York" },
    setQuietHoursWindow: state.setWindow,
    categories: state.categories,
    setCategory: state.setCategory,
    categoriesEditable: true,
    chapterId: state.chapterId,
    quietHoursSync: "idle",
    categorySync: "idle",
    persistenceFailed: false,
    storedZoneMissing: false,
  }),
}));
vi.mock("@/lib/tenant-kind", () => ({
  COUNCIL_NOTIFICATION_CATEGORIES: new Set(["members"]),
  useIsCouncil: () => state.council,
  useServesChapterFeatures: () => !state.council,
}));
vi.mock("@/lib/use-latest-track", () => ({ useLatestTrack: () => vi.fn() }));
vi.mock("@/lib/notifications/primer", () => ({ acceptPrimer: vi.fn() }));
vi.mock("@/lib/notifications/push-analytics", () => ({
  PUSH_PROMPT_ANSWERED_EVENT: "push",
  pushPromptAnsweredProperties: () => ({}),
}));
vi.mock("@/lib/notifications/push", () => ({
  pushUnavailableReason: () => null,
}));
vi.mock("@/lib/notifications/push-state", () => ({
  pushIsOn: (push: { granted: boolean }) => push.granted,
  pushTapAsks: () => false,
  readPushState: vi.fn(async () => state.push),
}));
vi.mock("@/lib/notifications/use-push-state", () => ({
  usePushState: () => [state.push, vi.fn()],
}));

import {
  ConversationsYouChangedScreen,
  NotificationsScreen,
} from "@/frapp/settings/notifications-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/** Settings › Notifications on the phone (3F2, #7444; R12Phones). */
describe("the phone's Notifications", () => {
  const router = vi.mocked(useRouter)();
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["*"];
    state.council = false;
    state.chapterId = "ch-1";
    state.quietOn = true;
    state.channelPrefs = [
      { channel_id: "a", level: "off", set_on_channel: true },
    ];
    state.push = { granted: true };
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
  const switchNamed = (label: string) =>
    tree!.root.find(
      (node) =>
        node.props.accessibilityRole === "switch" &&
        node.props.accessibilityLabel === label &&
        typeof node.props.onValueChange === "function",
    );
  const press = async (label: string) => {
    const node = tree!.root
      .findAll((each) => (each.type as unknown) === "Pressable")
      .find((each) => {
        const name = each.props.accessibilityLabel as string | undefined;
        return name === label || name?.startsWith(`${label}, `);
      });
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };

  it("puts the phone's own switch on top, then web's rows in web's order", async () => {
    await draw(<NotificationsScreen />);
    const said = screenText(tree!);
    const order = [
      "Push notifications on this phone",
      "Quiet hours",
      "11:00 PM to 8:00 AM",
      "Northfield",
      "Chat messages",
      "Every message",
      "Conversations you changed",
      "1 muted",
      "Event reminders and changes",
      "Weekly recap on Sunday morning",
      "Nudges on Activity",
    ].map((word) => said.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(switchNamed("Push notifications on this phone").props.value).toBe(
      true,
    );
  });

  it("reads Off and hides the times while quiet hours are off", async () => {
    state.quietOn = false;
    await draw(<NotificationsScreen />);
    const said = screenText(tree!);
    expect(said).toContain("Off");
    expect(said).not.toContain("From");
  });

  it("saves a switch at once", async () => {
    await draw(<NotificationsScreen />);
    await act(async () =>
      switchNamed("Points you earn or lose").props.onValueChange(true),
    );
    expect(state.setCategory).toHaveBeenCalledWith("points", true);
    await act(async () =>
      switchNamed("Quiet hours").props.onValueChange(false),
    );
    expect(state.setQuietOn).toHaveBeenCalledWith(false);
  });

  it("gives a council only the switch it has (#5933)", async () => {
    state.council = true;
    await draw(<NotificationsScreen />);
    const said = screenText(tree!);
    expect(said).toContain("Someone joins the chapter");
    expect(said).not.toContain("Event reminders and changes");
  });

  it("opens Conversations you changed as its own screen", async () => {
    await draw(<NotificationsScreen />);
    await press("Conversations you changed");
    expect(router.push).toHaveBeenCalledWith(
      "/x/settings-page?page=notifications&view=conversations",
    );
  });

  it("asks for a chapter with none picked", async () => {
    state.chapterId = null;
    await draw(<NotificationsScreen />);
    expect(screenText(tree!)).toContain(
      "Pick a chapter to set its notifications.",
    );
  });

  it("lists each changed conversation with its level", async () => {
    await draw(<ConversationsYouChangedScreen />);
    const said = screenText(tree!);
    expect(said).toContain("house");
    expect(said).toContain("Muted");
    expect(said).not.toContain("cabinet");
  });

  it("says so with none changed", async () => {
    state.channelPrefs = [];
    await draw(<ConversationsYouChangedScreen />);
    expect(screenText(tree!)).toContain("You haven't changed any.");
  });
});
