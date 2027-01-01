import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { TimeField } from "@repo/ui/phone/time-field";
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
  openSettings: vi.fn(async () => undefined),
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
  hydrated: true,
  levelPending: false,
  says: {} as { onNotSaved?: (failed: object) => void },
  quietHoursSync: "idle",
  toast: vi.fn(),
}));

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return {
    ...reactNativeStub,
    Linking: { openSettings: state.openSettings },
  };
});
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
  const actual = await vi.importActual<
    typeof import("@repo/hooks/settings-notifications")
  >("@repo/hooks/settings-notifications");
  return {
    ...actual,
    useChapterAccent: () => null,
    usePermissionList: () => state.permissions,
    useCurrentChapter: () => ({ data: { name: "Northfield" } }),
    useChapterChatLevel: () => ({ data: "every" }),
    useSetChapterChatLevel: () => ({
      mutateAsync: state.saveLevel,
      isPending: state.levelPending,
      variables: state.levelPending ? "mentions" : undefined,
    }),
    useChangedConversations: () => ({
      known: true,
      failed: false,
      retry: vi.fn(),
      changed: actual.conversationsYouChanged(
        state.channelPrefs as Parameters<
          typeof actual.conversationsYouChanged
        >[0],
        [
          { id: "a", name: "house", type: "PUBLIC" },
          { id: "b", name: "cabinet", type: "PUBLIC" },
        ],
        (channel) => channel.name,
      ),
    }),
    useNotificationLevel: () => ({
      known: true,
      picked: "off",
      nowLabel: "Muted",
      shownLabel: "Muted",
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
  useNotificationPreferencesSync: (says: typeof state.says) => {
    state.says = says;
    return {
      quietHoursEnabled: state.quietOn,
      setQuietHoursEnabled: state.setQuietOn,
      quietHoursWindow: {
        start: "23:00",
        end: "08:00",
        tz: "America/New_York",
      },
      setQuietHoursWindow: state.setWindow,
      categories: state.categories,
      setCategory: state.setCategory,
      categoriesEditable: true,
      isHydrated: state.hydrated,
      hydrationRecovered: false,
      isAuthenticated: true,
      chapterId: state.chapterId,
      quietHoursSync: state.quietHoursSync,
      categorySync: "idle",
      persistenceFailed: false,
      storedZoneMissing: false,
    };
  },
}));
vi.mock("@repo/hooks/tenant-kind", () => ({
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
import { NOTIFICATION_PAGE_WORDS } from "@repo/hooks/settings-notifications";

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
    state.says = {};
    state.quietHoursSync = "idle";
    state.channelPrefs = [
      { channel_id: "a", level: "off", set_on_channel: true },
    ];
    state.push = { granted: true };
    state.hydrated = true;
    state.levelPending = false;
    state.saveLevel.mockResolvedValue(undefined);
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
        return (
          name === label ||
          name?.startsWith(`${label}, `) ||
          name?.startsWith(`${label}. `)
        );
      });
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };

  it("puts the phone's own permission on top, then web's rows in web's order", async () => {
    await draw(<NotificationsScreen />);
    const said = screenText(tree!);
    const order = [
      "Push notifications",
      "On",
      "Quiet hours",
      "From",
      "Chat",
      "Messages",
      "Every message",
      "Conversations you changed",
      "1 muted",
      "Reactions",
      "Northfield",
      "Events",
      "Weekly recap",
      "Sunday morning",
    ].map((word) => said.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // Member nudges were taken out (#8258): no switch for them.
    expect(said).not.toContain("Nudges on Activity");
  });

  it("opens the phone's settings from Push notifications, which Frapp can't change itself", async () => {
    state.push = { granted: false };
    await draw(<NotificationsScreen />);
    expect(screenText(tree!)).toContain("Push notifications\nOff");
    await press("Push notifications");
    expect(state.openSettings).toHaveBeenCalledOnce();
  });

  it("reads Off and hides the times while quiet hours are off", async () => {
    state.quietOn = false;
    await draw(<NotificationsScreen />);
    const said = screenText(tree!);
    expect(switchNamed("Quiet hours").props.value).toBe(false);
    expect(said).not.toContain("From");
  });

  it("saves a switch at once", async () => {
    await draw(<NotificationsScreen />);
    await act(async () => switchNamed("Points").props.onValueChange(true));
    expect(state.setCategory).toHaveBeenCalledWith("points", true);
    await act(async () =>
      switchNamed("Quiet hours").props.onValueChange(false),
    );
    expect(state.setQuietOn).toHaveBeenCalledWith(false);
  });

  it("says a switch that didn't save in the error toast, with Try again", async () => {
    const again = vi.fn();
    await draw(<NotificationsScreen />);
    state.says.onNotSaved?.({
      category: { key: "points", on: true },
      error: new TypeError("Network request failed"),
      again,
    });
    expect(state.toast).toHaveBeenCalledOnce();
    const said = state.toast.mock.calls[0]![0];
    expect(said).toMatchObject({
      tone: "error",
      line: "Couldn't turn on points notifications. No connection.",
    });
    said.retry();
    expect(again).toHaveBeenCalledOnce();
    // Said once: nothing about it on the page.
    expect(screenText(tree!)).not.toContain("Couldn't turn on");
  });

  it("says quiet hours that didn't save the same way", async () => {
    await draw(<NotificationsScreen />);
    state.says.onNotSaved?.({ error: { statusCode: 403 }, again: vi.fn() });
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't save quiet hours. Your role can't do this.",
        retry: undefined,
      }),
    );
  });

  it("keeps settings that couldn't be read on the page", async () => {
    state.quietHoursSync = "unread";
    await draw(<NotificationsScreen />);
    expect(state.toast).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain(
      `${NOTIFICATION_PAGE_WORDS.loadFailed}.`,
    );
  });

  it("gives a council only the switches it has (#5933)", async () => {
    state.council = true;
    await draw(<NotificationsScreen />);
    const said = screenText(tree!);
    expect(said).toContain("New members");
    expect(said).not.toContain("Events");
  });

  it("draws no empty group for a council member with no switch of its own", async () => {
    state.council = true;
    state.permissions = ["members:view"];
    await draw(<NotificationsScreen />);
    const said = screenText(tree!);
    expect(said).toContain("Reactions");
    expect(said).not.toContain("New members");
    expect(said).not.toContain("Northfield");
  });

  it("opens Conversations you changed as its own screen", async () => {
    await draw(<NotificationsScreen />);
    await press("Conversations you changed");
    expect(router.push).toHaveBeenCalledWith(
      "/settings-page?page=notifications&view=conversations",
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

  it("holds every switch, and says so, until the saved preferences are read", async () => {
    state.hydrated = false;
    await draw(<NotificationsScreen />);
    expect(screenText(tree!)).toContain("Loading your saved preferences…");
    expect(switchNamed("Quiet hours").props.disabled).toBe(true);
    expect(switchNamed("Points").props.disabled).toBe(true);
  });

  it("leaves out a switch only an officer gets, for a member", async () => {
    state.permissions = [];
    await draw(<NotificationsScreen />);
    expect(screenText(tree!)).not.toContain("New members");
  });

  it("picks a chat level from its sheet, and shows the pick while it saves", async () => {
    await draw(<NotificationsScreen />);
    await press("Messages");
    await press("Mentions and DMs only");
    expect(state.saveLevel).toHaveBeenCalledWith("mentions");
    act(() => tree!.unmount());
    state.levelPending = true;
    await draw(<NotificationsScreen />);
    expect(screenText(tree!)).toContain("Mentions and DMs only");
  });

  it("saves an iPhone wheel's time once it has rested 700 ms, not on every tick", async () => {
    vi.useFakeTimers();
    try {
      await draw(<NotificationsScreen />);
      const from = tree!.root
        .findAllByType(TimeField)
        .find((field) => field.props.label === "From")!;
      await act(async () => from.props.onChange("23:15"));
      await act(async () => from.props.onChange("23:30"));
      await act(async () => {
        vi.advanceTimersByTime(699);
      });
      expect(state.setWindow).not.toHaveBeenCalled();
      await act(async () => {
        vi.advanceTimersByTime(1);
      });
      expect(state.setWindow).toHaveBeenCalledTimes(1);
      expect(state.setWindow).toHaveBeenCalledWith(
        expect.objectContaining({ start: "23:30", end: "08:00" }),
      );
    } finally {
      vi.useRealTimers();
    }
  });
});
