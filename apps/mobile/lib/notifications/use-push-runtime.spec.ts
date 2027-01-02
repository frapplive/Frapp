/** @vitest-environment jsdom */
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { NavigationContainerRefContext } from "expo-router/react-navigation";
import { type ComponentProps, createElement, useEffect } from "react";
import type React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Sentry from "@sentry/react-native";
import { setRecorder } from "@repo/observability/identified-posthog";
import { moveScreenFor } from "@/frapp/shell/move-screen";
import { isLayerOpen, Layer } from "@repo/ui/phone/layer";
import { useOpenedAgain } from "@/frapp/ui/opened-again";
import { noteLeftApp, openedByNotification } from "@/lib/rating/rating-record";
import { fakePages } from "@/test/fake-screen";
import { PHONE_OPENS } from "@repo/validation";
import { recordRows } from "@repo/observability/testing/recorded-rows";
import type { PushTokenRow } from "./push-registration";

const mockRegisterCategories = vi.hoisted(() => vi.fn());

const mockState = vi.hoisted(() => ({
  isAuthenticated: false,
  status: "unauthenticated" as
    "hydrating" | "authenticated" | "unauthenticated",
  isChapterResolving: false,
  pushAvailable: true,
  token: "ExponentPushToken[abc]",
  deviceName: undefined as string | undefined,
  stored: null as PushTokenRow | null,
  register: vi.fn(async (body: { token: string }) => ({
    id: `row-${body.token}`,
    token: body.token,
  })),
  remove: vi.fn(async () => undefined),
  tokenListeners: [] as Array<() => void>,
  launchResponse: null as unknown,
  responseListeners: [] as Array<(response: unknown) => void>,
  markRead: vi.fn(),
  readTappedChat: vi.fn<(...args: unknown[]) => boolean>(() => false),
  queryClient: { refetchQueries: vi.fn(async () => undefined) },
  decide: vi.fn<(vars: unknown) => Promise<unknown>>(async () => ({})),
  dismissed: [] as string[],
  activeChapterId: "chap-1" as string | null,
  selectChapter: vi.fn<
    (
      chapterId: string,
      options?: { onRefused?: () => void },
    ) => Promise<boolean>
  >(async () => true),
  confirmDrop: vi.fn(async () => true),
  /** What a parent's effect last pointed `x-chapter-id` at (FrappProvider). */
  headerChapterId: null as string | null,
  pathname: "/",
  searchParams: {} as Record<string, string>,
  /** The minutes a tap names, as `useMeeting` reads them (#8046). */
  meeting: { fetchStatus: "idle" } as {
    fetchStatus: "fetching" | "paused" | "idle";
    data?: { event_id: string | null; status: "draft" | "posted" };
    isError?: boolean;
  },
  meetingIds: [] as (string | null)[],
  /** The fresh read a minutes tap asks for; resolves at once unless a test holds it. */
  refetchMeeting: vi.fn(() => Promise.resolve()),
  router: {
    push: vi.fn(),
    replace: vi.fn(),
    navigate: vi.fn(),
    dismissTo: vi.fn(),
  },
}));

vi.mock("expo-router", () => ({
  useRouter: () => mockState.router,
  usePathname: () => mockState.pathname,
  useGlobalSearchParams: () => mockState.searchParams,
  useFocusEffect: (effect: () => undefined | (() => void)) =>
    useEffect(effect, [effect]),
}));

vi.mock("../auth-session", () => ({
  useAuthSession: () => ({
    status: mockState.status,
    isChapterResolving: mockState.isChapterResolving,
  }),
}));

vi.mock("../select-chapter", () => ({
  useSelectChapter: () => mockState.selectChapter,
}));

vi.mock("@/lib/backwork/session", () => ({
  confirmDropUploads: mockState.confirmDrop,
}));

vi.mock("../use-is-api-authenticated", () => ({
  useIsApiAuthenticated: () => mockState.isAuthenticated,
}));

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => mockState.queryClient,
}));

vi.mock("@/lib/chat/tapped-chat", () => ({
  readTappedChat: mockState.readTappedChat,
}));

vi.mock("@repo/hooks", async () => ({
  useFrappClient: () => "api-client",
  minutesOpening: (
    await vi.importActual<typeof import("@repo/hooks/resources-minutes")>(
      "@repo/hooks/resources-minutes",
    )
  ).minutesOpening,
  useRegisterPushToken: () => ({ mutateAsync: mockState.register }),
  useRemovePushToken: () => ({ mutateAsync: mockState.remove }),
  useMarkNotificationRead: () => ({ mutate: mockState.markRead }),
  useDecideEventExcuse: () => ({ mutateAsync: mockState.decide }),
  useActiveChapterId: () => mockState.activeChapterId,
  useMeeting: (id: string | null) => {
    mockState.meetingIds.push(id);
    return id
      ? { ...mockState.meeting, refetch: mockState.refetchMeeting }
      : { fetchStatus: "idle", refetch: mockState.refetchMeeting };
  },
}));

vi.mock("./push", () => ({
  isPushAvailable: () => mockState.pushAvailable,
  getExpoPushToken: async () => mockState.token,
  addPushTokenListener: (listener: () => void) => {
    if (!mockState.pushAvailable) return null;
    mockState.tokenListeners.push(listener);
    return {
      remove: () => {
        mockState.tokenListeners = mockState.tokenListeners.filter(
          (l) => l !== listener,
        );
      },
    };
  },
  addNotificationResponseListener: (listener: (response: unknown) => void) => {
    mockState.responseListeners.push(listener);
    return {
      remove: () => {
        mockState.responseListeners = mockState.responseListeners.filter(
          (l) => l !== listener,
        );
      },
    };
  },
  takeLastNotificationResponse: () => {
    const response = mockState.launchResponse;
    mockState.launchResponse = null;
    return response;
  },
  configureForegroundPresentation: vi.fn(),
  ensureAndroidChannel: vi.fn(),
  registerPushActionCategories: mockRegisterCategories,
  clearLocalNotification: async (identifier: string) => {
    mockState.dismissed.push(identifier);
  },
}));

vi.mock("./push-device-name", () => ({
  readPushDeviceName: () => mockState.deviceName,
}));

vi.mock("./push-registration", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./push-registration")>();
  return {
    ...actual,
    readStoredPushTokenRow: async () => mockState.stored,
    writeStoredPushTokenRow: async (row: PushTokenRow) => {
      mockState.stored = row;
    },
    clearStoredPushTokenRow: async () => {
      mockState.stored = null;
    },
  };
});

const { usePushRuntime } = await import("./use-push-runtime");
const { useTapTiming } = await import("./tap-timing");
const { Alert, AppState } = await import("react-native");
const { notifyPushPermissionGranted } = await import("./push-token-lifecycle");

beforeEach(() => {
  mockState.isAuthenticated = false;
  mockState.status = "unauthenticated";
  mockState.isChapterResolving = false;
  mockState.pushAvailable = true;
  mockState.token = "ExponentPushToken[abc]";
  mockState.deviceName = undefined;
  mockState.stored = null;
  mockState.tokenListeners = [];
  mockState.launchResponse = null;
  mockState.responseListeners = [];
  mockState.markRead.mockClear();
  mockState.decide.mockReset();
  mockState.decide.mockResolvedValue({});
  mockState.dismissed = [];
  mockState.activeChapterId = "chap-1";
  mockState.selectChapter.mockReset();
  mockState.selectChapter.mockResolvedValue(true);
  mockState.headerChapterId = null;
  mockState.meeting = { fetchStatus: "idle" };
  mockState.meetingIds = [];
  mockState.refetchMeeting = vi.fn(() => Promise.resolve());
  mockState.markRead.mockReset();
  mockState.pathname = "/";
  mockState.searchParams = {};
  mockState.register.mockClear();
  mockState.remove.mockClear();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("usePushRuntime token lifecycle", () => {
  it("registers on the authenticated edge", async () => {
    mockState.isAuthenticated = true;
    mockState.status = "authenticated";
    renderHook(() => usePushRuntime());

    await waitFor(() => {
      expect(mockState.register).toHaveBeenCalledWith({
        token: "ExponentPushToken[abc]",
        opens_shared_chats: true,
        opens_shared_direct: true,
        opens: [...PHONE_OPENS],
      });
    });
  });

  it("sends the token and this device's platform label to the register route (#4563)", async () => {
    mockState.isAuthenticated = true;
    mockState.status = "authenticated";
    mockState.deviceName = "android 15 · Pixel 9";
    renderHook(() => usePushRuntime());

    await waitFor(() => {
      expect(mockState.register).toHaveBeenCalledTimes(1);
    });
    expect(mockState.register.mock.calls[0]).toEqual([
      {
        token: "ExponentPushToken[abc]",
        opens_shared_chats: true,
        opens_shared_direct: true,
        opens: [...PHONE_OPENS],
        device_name: "android 15 · Pixel 9",
      },
    ]);
  });

  it("subscribes to token rotation and re-registers a rotated token", async () => {
    mockState.isAuthenticated = true;
    mockState.status = "authenticated";
    mockState.stored = {
      id: "row-ExponentPushToken[abc]",
      token: "ExponentPushToken[abc]",
    };
    renderHook(() => usePushRuntime());

    await waitFor(() => expect(mockState.tokenListeners).toHaveLength(1));
    // The sign-in register POSTs too (#2617); let it settle first.
    await waitFor(() => expect(mockState.register).toHaveBeenCalled());
    await act(async () => {});
    mockState.register.mockClear();

    mockState.token = "ExponentPushToken[rotated]";
    await act(async () => {
      mockState.tokenListeners[0]?.();
    });

    await waitFor(() => {
      expect(mockState.register).toHaveBeenCalledWith({
        token: "ExponentPushToken[rotated]",
        opens_shared_chats: true,
        opens_shared_direct: true,
        opens: [...PHONE_OPENS],
      });
    });
    expect(mockState.remove).toHaveBeenCalledWith("row-ExponentPushToken[abc]");
  });

  it("does not POST when a rotation fires while signed out", async () => {
    mockState.isAuthenticated = false;
    mockState.status = "unauthenticated";
    renderHook(() => usePushRuntime());

    await waitFor(() => expect(mockState.tokenListeners).toHaveLength(1));
    mockState.register.mockClear();
    mockState.remove.mockClear();

    await act(async () => {
      mockState.tokenListeners[0]?.();
    });

    expect(mockState.register).not.toHaveBeenCalled();
  });

  it("registers again when the member grants permission mid-session (#2617)", async () => {
    mockState.isAuthenticated = true;
    mockState.status = "authenticated";
    renderHook(() => usePushRuntime());

    await waitFor(() => expect(mockState.register).toHaveBeenCalled());
    await act(async () => {});
    mockState.register.mockClear();

    await act(async () => {
      notifyPushPermissionGranted();
    });

    await waitFor(() => {
      expect(mockState.register).toHaveBeenCalledWith({
        token: "ExponentPushToken[abc]",
        opens_shared_chats: true,
        opens_shared_direct: true,
        opens: [...PHONE_OPENS],
      });
    });
  });

  it("does not POST on a grant while signed out", async () => {
    renderHook(() => usePushRuntime());
    await act(async () => {
      notifyPushPermissionGranted();
    });
    expect(mockState.register).not.toHaveBeenCalled();
  });

  it("does not subscribe a rotation listener when push is unavailable", () => {
    mockState.pushAvailable = false;
    mockState.isAuthenticated = true;
    mockState.status = "authenticated";
    renderHook(() => usePushRuntime());
    expect(mockState.tokenListeners).toHaveLength(0);
  });
});

/**
 * #3788. Opening a notification from a push tap marks its in-app row read,
 * whether the tap launched the app or arrived while it was running, and only
 * once the session can authenticate the write.
 */
describe("usePushRuntime marks a tapped notification read", () => {
  const tap = (notificationId: string) => ({
    notification: {
      request: {
        content: {
          data: { notificationId, target: { screen: "events" } },
        },
      },
    },
  });

  function signIn() {
    mockState.isAuthenticated = true;
    mockState.status = "authenticated";
  }

  it("on a tap that launched the app", () => {
    signIn();
    mockState.launchResponse = tap("notif-cold");
    renderHook(() => usePushRuntime());
    expect(mockState.markRead).toHaveBeenCalledWith("notif-cold");
  });

  it("on a tap while the app is running", () => {
    signIn();
    renderHook(() => usePushRuntime());
    expect(mockState.markRead).not.toHaveBeenCalled();

    act(() => {
      for (const listener of mockState.responseListeners) {
        listener(tap("notif-warm"));
      }
    });

    expect(mockState.markRead).toHaveBeenCalledWith("notif-warm");
  });

  it("holds the receipt until the session is restored, then sends it", () => {
    mockState.status = "hydrating";
    mockState.launchResponse = tap("notif-held");
    const { rerender } = renderHook(() => usePushRuntime());
    expect(mockState.markRead).not.toHaveBeenCalled();

    signIn();
    rerender();

    expect(mockState.markRead).toHaveBeenCalledTimes(1);
    expect(mockState.markRead).toHaveBeenCalledWith("notif-held");
  });

  it("keeps the launch logo up until the held tap has opened its screen (#5449)", async () => {
    const { launchGate } = await import("@/lib/launch/launch-gate");
    const hold = vi.spyOn(launchGate, "hold");
    const released = vi.fn();
    hold.mockImplementation(() => released);
    mockState.status = "hydrating";
    mockState.launchResponse = tap("notif-held");
    const { rerender } = renderHook(() => usePushRuntime());
    expect(hold).toHaveBeenCalledTimes(1);
    expect(released).not.toHaveBeenCalled();

    signIn();
    rerender();

    expect(released).toHaveBeenCalledTimes(1);
    hold.mockRestore();
  });
});

describe("usePushRuntime starts reading the tapped chat (#8982)", () => {
  const tap = (target: Record<string, string>, extra = {}) => ({
    notification: {
      request: {
        content: { data: { notificationId: "n1", target, ...extra } },
      },
    },
  });
  const chatTap = tap(
    { screen: "chat", channelId: "c1" },
    { messageId: "m9", chapterId: "chap-1" },
  );
  const reads = () =>
    mockState.readTappedChat.mock.calls.map(([, , chat]) => chat);

  beforeEach(() => {
    mockState.readTappedChat.mockReset();
    mockState.readTappedChat.mockReturnValue(false);
    mockState.isAuthenticated = true;
    mockState.status = "authenticated";
  });

  it("before anything else the tap sends, and before its screen opens", () => {
    mockState.launchResponse = chatTap;
    renderHook(() => usePushRuntime());

    expect(mockState.readTappedChat.mock.calls).toEqual([
      [
        mockState.queryClient,
        "api-client",
        { channelId: "c1", threadRootId: null, messageId: "m9" },
      ],
    ]);
    const [read] = mockState.readTappedChat.mock.invocationCallOrder;
    expect(read).toBeLessThan(mockState.markRead.mock.invocationCallOrder[0]!);
    expect(read).toBeLessThan(
      mockState.router.push.mock.invocationCallOrder[0]!,
    );
  });

  it("only once the session is back", () => {
    mockState.status = "hydrating";
    mockState.launchResponse = chatTap;
    const { rerender } = renderHook(() => usePushRuntime());
    expect(reads()).toEqual([]);
    mockState.status = "authenticated";
    rerender();
    expect(reads()).toEqual([
      { channelId: "c1", threadRootId: null, messageId: "m9" },
    ]);
  });

  it("only once the phone has moved to the push's chapter", async () => {
    mockState.activeChapterId = "chap-y";
    mockState.launchResponse = chatTap;
    const { rerender } = renderHook(() => usePushRuntime());
    await waitFor(() => expect(mockState.selectChapter).toHaveBeenCalled());
    expect(reads()).toEqual([]);
    mockState.activeChapterId = "chap-1";
    rerender();
    await waitFor(() => expect(reads()).toHaveLength(1));
  });

  it("reads nothing for another screen", () => {
    renderHook(() => usePushRuntime());
    deliver(tap({ screen: "events", eventId: "e1" }, { messageId: "m9" }));
    expect(reads()).toEqual([]);
  });

  it("reads the thread a reply is in, that thread on screen already or not", () => {
    const { rerender } = renderHook(() => usePushRuntime());
    const replyTap = tap(
      { screen: "chat", channelId: "c1", threadRootId: "r1" },
      { messageId: "m9" },
    );
    const thread = { channelId: "c1", threadRootId: "r1", messageId: "m9" };
    deliver(replyTap);
    expect(reads()).toEqual([thread]);

    mockState.searchParams = { thread: "r1" };
    rerender();
    deliver(replyTap);
    expect(reads()).toEqual([thread, thread]);
  });

  const deliver = (response: unknown) =>
    act(() => {
      for (const listener of mockState.responseListeners) listener(response);
    });
});

describe("usePushRuntime opens a tapped thread reply (#4054)", () => {
  const threadTap = (threadRootId: string) => ({
    notification: {
      request: {
        content: {
          data: {
            notificationId: "n-thread",
            target: { screen: "chat", channelId: "c1", threadRootId },
          },
        },
      },
    },
  });

  beforeEach(() => {
    mockState.isAuthenticated = true;
    mockState.status = "authenticated";
  });

  it("pushes the thread's channel, then the thread over it", () => {
    mockState.launchResponse = threadTap("m1");
    renderHook(() => usePushRuntime());

    expect(mockState.router.push.mock.calls).toEqual([
      ["/channel?channel=c1"],
      ["/thread?channel=c1&thread=m1"],
    ]);
  });

  it("stays on the thread when the tap is for the one already open", () => {
    mockState.pathname = "/thread";
    mockState.searchParams = { channel: "c1", thread: "m1" };
    mockState.launchResponse = threadTap("m1");
    renderHook(() => usePushRuntime());

    expect(mockState.router.push).not.toHaveBeenCalled();
    expect(mockState.router.replace).not.toHaveBeenCalled();
    // It was still seen, so it is still marked read.
    expect(mockState.markRead).toHaveBeenCalledWith("n-thread");
  });

  it("stacks another thread's reply over the open one", () => {
    mockState.pathname = "/thread";
    mockState.searchParams = { channel: "c1", thread: "m0" };
    mockState.launchResponse = threadTap("m1");
    renderHook(() => usePushRuntime());

    expect(mockState.router.push.mock.calls).toEqual([
      ["/channel?channel=c1"],
      ["/thread?channel=c1&thread=m1"],
    ]);
  });
});

/**
 * #3805, Paul's option (a). Push tokens are per user, so a push can come from
 * a chapter that isn't the phone's active one. Its tap switches there first,
 * then marks the row read and opens the target in that chapter.
 */
describe("usePushRuntime opens a push from another chapter (#3805)", () => {
  const tap = (
    chapterId: string | undefined,
    target: Record<string, string> = { screen: "chat", channelId: "c-x" },
  ) => ({
    notification: {
      request: {
        content: {
          data: {
            notificationId: "notif-x",
            target,
            ...(chapterId ? { chapterId } : {}),
          },
        },
      },
    },
  });

  beforeEach(() => {
    mockState.isAuthenticated = true;
    mockState.status = "authenticated";
    mockState.activeChapterId = "chap-y";
  });

  it("switches to the push's chapter, then marks the row read and opens it", async () => {
    mockState.launchResponse = tap("chap-x");
    const { rerender } = renderHook(() => usePushRuntime());

    await waitFor(() =>
      expect(mockState.selectChapter).toHaveBeenCalledWith(
        "chap-x",
        expect.anything(),
      ),
    );
    // Nothing goes out under the chapter the phone is leaving.
    expect(mockState.markRead).not.toHaveBeenCalled();
    expect(mockState.router.push).not.toHaveBeenCalled();

    // The refreshed token carries the push's chapter.
    mockState.activeChapterId = "chap-x";
    rerender();

    await waitFor(() =>
      expect(mockState.markRead).toHaveBeenCalledWith("notif-x"),
    );
    expect(mockState.markRead).toHaveBeenCalledTimes(1);
    expect(mockState.router.push).toHaveBeenCalledWith("/channel?channel=c-x");
    expect(mockState.selectChapter).toHaveBeenCalledTimes(1);
  });

  it("asks for the switch once while it is out", async () => {
    mockState.selectChapter.mockReturnValue(new Promise(() => {}));
    mockState.launchResponse = tap("chap-x");
    const { rerender } = renderHook(() => usePushRuntime());
    rerender();
    rerender();

    await waitFor(() =>
      expect(mockState.selectChapter).toHaveBeenCalledTimes(1),
    );
    expect(mockState.markRead).not.toHaveBeenCalled();
  });

  it("leaves them where they are when they keep an upload the switch would drop", async () => {
    mockState.confirmDrop.mockResolvedValueOnce(false);
    mockState.launchResponse = tap("chap-x");
    const { rerender } = renderHook(() => usePushRuntime());

    await waitFor(() =>
      expect(mockState.confirmDrop).toHaveBeenCalledWith("switch"),
    );
    rerender();
    await act(async () => undefined);
    expect(mockState.confirmDrop).toHaveBeenCalledTimes(1);
    expect(mockState.selectChapter).not.toHaveBeenCalled();
    expect(mockState.router.push).not.toHaveBeenCalled();
    expect(mockState.markRead).not.toHaveBeenCalled();
  });

  it("marks nothing and lands on the notification list when the switch is refused", async () => {
    const { launchGate } = await import("@/lib/launch/launch-gate");
    const hold = vi.spyOn(launchGate, "hold");
    const released = vi.fn();
    hold.mockImplementation(() => released);
    mockState.selectChapter.mockImplementation(async (_id, options) => {
      options?.onRefused?.();
      return false;
    });
    mockState.launchResponse = tap("chap-left");
    renderHook(() => usePushRuntime());

    await waitFor(() =>
      expect(mockState.router.push).toHaveBeenCalledWith("/notifications"),
    );
    expect(mockState.markRead).not.toHaveBeenCalled();
    expect(mockState.router.push).toHaveBeenCalledTimes(1);
    // A refusal can't change on a retry.
    expect(mockState.selectChapter).toHaveBeenCalledTimes(1);
    // The held tap is let go, so the launch logo lifts.
    expect(released).toHaveBeenCalled();
    hold.mockRestore();
  });

  it("tries a switch that didn't answer once more (#3747's resume drop)", async () => {
    mockState.selectChapter
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);
    mockState.launchResponse = tap("chap-x");
    const { rerender } = renderHook(() => usePushRuntime());

    await waitFor(() =>
      expect(mockState.selectChapter).toHaveBeenCalledTimes(2),
    );
    mockState.activeChapterId = "chap-x";
    rerender();

    await waitFor(() =>
      expect(mockState.markRead).toHaveBeenCalledWith("notif-x"),
    );
    expect(mockState.router.push).not.toHaveBeenCalledWith("/notifications");
  });

  it("lands on the notification list when the switch fails twice", async () => {
    mockState.selectChapter.mockResolvedValue(false);
    mockState.launchResponse = tap("chap-x");
    renderHook(() => usePushRuntime());

    await waitFor(() =>
      expect(mockState.router.push).toHaveBeenCalledWith("/notifications"),
    );
    expect(mockState.selectChapter).toHaveBeenCalledTimes(2);
    expect(mockState.markRead).not.toHaveBeenCalled();
  });

  it("stays on the notification list when the switch fails with it in front", async () => {
    mockState.pathname = "/notifications";
    mockState.selectChapter.mockResolvedValue(false);
    mockState.launchResponse = tap("chap-x");
    renderHook(() => usePushRuntime());

    await waitFor(() =>
      expect(mockState.selectChapter).toHaveBeenCalledTimes(2),
    );
    await act(async () => {});
    expect(mockState.router.push).not.toHaveBeenCalled();
    // The tap is done with: the next one opens.
    act(() => {
      for (const listener of mockState.responseListeners) {
        listener(tap("chap-y", { screen: "members" }));
      }
    });
    expect(mockState.router.push).toHaveBeenCalledWith("/directory");
  });

  it("sends the receipt only once the provider points requests at the new chapter", async () => {
    // FrappProvider is the parent: on the commit that changes the chapter its
    // effect runs after this hook's, so a receipt sent on that commit would
    // still go out under the chapter being left.
    mockState.headerChapterId = "chap-y";
    const headerAtReceipt: Array<string | null> = [];
    mockState.markRead.mockImplementation(() => {
      headerAtReceipt.push(mockState.headerChapterId);
    });
    function Provider({ children }: { children: React.ReactNode }) {
      const chapter = mockState.activeChapterId;
      useEffect(() => {
        mockState.headerChapterId = chapter;
      }, [chapter]);
      return children;
    }
    mockState.launchResponse = tap("chap-x");
    const { rerender } = renderHook(() => usePushRuntime(), {
      wrapper: Provider,
    });
    await waitFor(() =>
      expect(mockState.selectChapter).toHaveBeenCalledTimes(1),
    );

    mockState.activeChapterId = "chap-x";
    rerender();

    await waitFor(() => expect(mockState.markRead).toHaveBeenCalled());
    expect(headerAtReceipt).toEqual(["chap-x"]);
  });

  it("opens the target over the tabs, off the left chapter's screens", async () => {
    mockState.pathname = "/event";
    mockState.launchResponse = tap("chap-x");
    const { rerender } = renderHook(() => usePushRuntime());
    await waitFor(() =>
      expect(mockState.selectChapter).toHaveBeenCalledTimes(1),
    );
    mockState.activeChapterId = "chap-x";
    rerender();

    await waitFor(() =>
      expect(mockState.router.push).toHaveBeenCalledWith(
        "/channel?channel=c-x",
      ),
    );
    expect(mockState.router.dismissTo).toHaveBeenCalledWith("/chat");
    expect(mockState.router.dismissTo.mock.invocationCallOrder[0]).toBeLessThan(
      mockState.router.push.mock.invocationCallOrder[0]!,
    );
  });

  it("opens a conversation between chapters in the one the push was for", async () => {
    mockState.launchResponse = tap("chap-x", {
      screen: "chat",
      channelId: "s-presidents",
      between: "true",
    });
    const { rerender } = renderHook(() => usePushRuntime());
    await waitFor(() =>
      expect(mockState.selectChapter).toHaveBeenCalledWith(
        "chap-x",
        expect.anything(),
      ),
    );
    expect(mockState.router.push).not.toHaveBeenCalled();
    mockState.activeChapterId = "chap-x";
    rerender();

    await waitFor(() =>
      expect(mockState.router.push).toHaveBeenCalledWith(
        "/channel?channel=s-presidents",
      ),
    );
  });

  it("opens the target the switch took away, though its address was in front", async () => {
    mockState.pathname = "/directory";
    mockState.launchResponse = tap("chap-x", { screen: "members" });
    const { rerender } = renderHook(() => usePushRuntime());
    await waitFor(() =>
      expect(mockState.selectChapter).toHaveBeenCalledTimes(1),
    );
    mockState.activeChapterId = "chap-x";
    rerender();

    await waitFor(() =>
      expect(mockState.router.push).toHaveBeenCalledWith("/directory"),
    );
    expect(mockState.router.dismissTo).toHaveBeenCalledWith("/chat");
  });

  it("holds a newer tap from the active chapter until the switch out has answered", async () => {
    let answer: (switched: boolean) => void = () => {};
    mockState.selectChapter.mockReturnValueOnce(
      new Promise<boolean>((resolve) => {
        answer = resolve;
      }),
    );
    mockState.launchResponse = tap("chap-x");
    renderHook(() => usePushRuntime());
    await waitFor(() =>
      expect(mockState.selectChapter).toHaveBeenCalledTimes(1),
    );

    const newer = {
      notification: {
        request: {
          content: {
            data: {
              notificationId: "notif-y",
              target: { screen: "chat", channelId: "c-y" },
              chapterId: "chap-y",
            },
          },
        },
      },
    };
    act(() => {
      for (const listener of mockState.responseListeners) listener(newer);
    });
    // Nothing opens in a chapter the phone may be about to leave.
    expect(mockState.markRead).not.toHaveBeenCalled();

    // The older switch didn't take; the phone stayed in chap-y.
    mockState.selectChapter.mockResolvedValue(false);
    await act(async () => {
      answer(false);
    });

    await waitFor(() =>
      expect(mockState.markRead).toHaveBeenCalledWith("notif-y"),
    );
    // The replaced tap's failure doesn't send the member to the list.
    expect(mockState.router.push).not.toHaveBeenCalledWith("/notifications");
  });

  it("opens in place for a push from the active chapter", () => {
    mockState.launchResponse = tap("chap-y");
    renderHook(() => usePushRuntime());

    expect(mockState.selectChapter).not.toHaveBeenCalled();
    expect(mockState.markRead).toHaveBeenCalledWith("notif-x");
  });

  it("opens in place for a push that names no chapter", () => {
    mockState.launchResponse = tap(undefined);
    renderHook(() => usePushRuntime());

    expect(mockState.selectChapter).not.toHaveBeenCalled();
    expect(mockState.markRead).toHaveBeenCalledWith("notif-x");
  });
});

describe("usePushRuntime acts on Approve / Decline on an excuse push (#4686)", () => {
  let pressCount = 0;
  const press = (actionIdentifier: string) => ({
    actionIdentifier,
    notification: {
      request: {
        identifier: `excuse-push-${++pressCount}`,
        content: {
          data: {
            notificationId: "notif-excuse",
            target: { screen: "events", eventId: "evt-1" },
            excuseUserId: "user-sam",
            chapterId: "chap-1",
          },
        },
      },
    },
  });

  function signIn() {
    mockState.isAuthenticated = true;
    mockState.status = "authenticated";
  }

  it("decides from the launch press once the session is back, and opens the event", async () => {
    mockState.status = "hydrating";
    mockState.launchResponse = press("excuse-approve");
    const { rerender } = renderHook(() => usePushRuntime());
    expect(mockState.decide).not.toHaveBeenCalled();

    signIn();
    rerender();

    expect(mockState.decide).toHaveBeenCalledWith({
      eventId: "evt-1",
      userId: "user-sam",
      decision: "APPROVED",
    });
    expect(mockState.markRead).toHaveBeenCalledWith("notif-excuse");
    expect(mockState.dismissed).toEqual([`excuse-push-${pressCount}`]);
    const opened = [
      ...mockState.router.push.mock.calls,
      ...mockState.router.navigate.mock.calls,
      ...mockState.router.replace.mock.calls,
    ];
    expect(JSON.stringify(opened)).toContain('"/event?id=evt-1"');
  });

  it("declines from a press while the app runs", () => {
    signIn();
    renderHook(() => usePushRuntime());

    act(() => {
      for (const listener of mockState.responseListeners) {
        listener(press("excuse-decline"));
      }
    });

    expect(mockState.decide).toHaveBeenCalledWith(
      expect.objectContaining({ decision: "DECLINED" }),
    );
  });

  it("registers the action buttons once, at startup", async () => {
    // A fresh copy of the module: its once-per-process boot flag has
    // already been spent by the suites above.
    vi.resetModules();
    const fresh = await import("./use-push-runtime");
    mockRegisterCategories.mockClear();

    const first = renderHook(() => fresh.usePushRuntime());
    first.rerender();
    renderHook(() => fresh.usePushRuntime());

    expect(mockRegisterCategories).toHaveBeenCalledTimes(1);
  });

  // iOS can hand the launch press to the listener too, while the session is
  // still restoring: the repeat must not erase the held decision.
  it("keeps the decision when the press is handed over again before the session is back", () => {
    mockState.status = "hydrating";
    const same = press("excuse-decline");
    mockState.launchResponse = same;
    const { rerender } = renderHook(() => usePushRuntime());
    act(() => {
      for (const listener of mockState.responseListeners) listener(same);
    });
    expect(mockState.decide).not.toHaveBeenCalled();

    signIn();
    rerender();

    expect(mockState.decide).toHaveBeenCalledTimes(1);
    expect(mockState.decide).toHaveBeenCalledWith(
      expect.objectContaining({ decision: "DECLINED" }),
    );
  });

  it("switches to the press's chapter, then decides there (#3805)", async () => {
    signIn();
    mockState.activeChapterId = "chap-2";
    mockState.launchResponse = press("excuse-approve");
    const { rerender } = renderHook(() => usePushRuntime());

    await waitFor(() =>
      expect(mockState.selectChapter).toHaveBeenCalledWith(
        "chap-1",
        expect.anything(),
      ),
    );
    expect(mockState.decide).not.toHaveBeenCalled();

    mockState.activeChapterId = "chap-1";
    rerender();

    await waitFor(() =>
      expect(mockState.decide).toHaveBeenCalledWith({
        eventId: "evt-1",
        userId: "user-sam",
        decision: "APPROVED",
      }),
    );
  });

  it("says the officer left that chapter when the switch is refused", async () => {
    signIn();
    mockState.activeChapterId = "chap-2";
    mockState.selectChapter.mockImplementation(async (_id, options) => {
      options?.onRefused?.();
      return false;
    });
    const alert = vi.mocked(Alert.alert);
    alert.mockClear();
    mockState.launchResponse = press("excuse-approve");
    renderHook(() => usePushRuntime());

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        "Not in that chapter",
        expect.any(String),
      ),
    );
    expect(mockState.decide).not.toHaveBeenCalled();
  });

  it("sends nothing when the switch to the press's chapter fails, and says to switch", async () => {
    signIn();
    mockState.activeChapterId = "chap-2";
    mockState.selectChapter.mockResolvedValue(false);
    const alert = vi.mocked(Alert.alert);
    alert.mockClear();
    mockState.launchResponse = press("excuse-approve");
    renderHook(() => usePushRuntime());

    await waitFor(() =>
      expect(alert).toHaveBeenCalledWith(
        "In another chapter",
        expect.any(String),
      ),
    );
    expect(mockState.decide).not.toHaveBeenCalled();
    expect(mockState.markRead).not.toHaveBeenCalled();
  });

  it("decides once when the same press is handed over twice", () => {
    signIn();
    const same = press("excuse-approve");
    mockState.launchResponse = same;
    renderHook(() => usePushRuntime());
    act(() => {
      for (const listener of mockState.responseListeners) listener(same);
    });

    expect(mockState.decide).toHaveBeenCalledTimes(1);
  });

  it("says a 409 was already handled", async () => {
    signIn();
    mockState.decide.mockRejectedValue({ status: 409 });
    const alert = vi.mocked(Alert.alert);
    alert.mockClear();
    mockState.launchResponse = press("excuse-approve");
    renderHook(() => usePushRuntime());

    await waitFor(() => {
      expect(alert).toHaveBeenCalledWith("Already handled", expect.any(String));
    });
  });

  it("only opens the event on a plain tap", () => {
    signIn();
    mockState.launchResponse = press(
      "expo.modules.notifications.actions.DEFAULT",
    );
    renderHook(() => usePushRuntime());

    expect(mockState.decide).not.toHaveBeenCalled();
    expect(mockState.dismissed).toEqual([]);
  });
});

/**
 * A tapped push opens its screen (#8023; since the flip, #6460, the only
 * screens there are), from the background or while the app runs, by the
 * flip map's rules for the route the payload names (`frapp/flip-map.ts`).
 */
describe("usePushRuntime opens the push's screen (#8023)", () => {
  const tapOf = (target: Record<string, string>, extra = {}) => ({
    notification: {
      request: {
        content: { data: { notificationId: "n1", target, ...extra } },
      },
    },
  });

  beforeEach(() => {
    mockState.isAuthenticated = true;
    mockState.status = "authenticated";
  });

  it("opens a chat push at its message in the channel, pushed over the tabs", () => {
    mockState.launchResponse = tapOf(
      { screen: "chat", channelId: "c1" },
      { messageId: "m9" },
    );
    renderHook(() => usePushRuntime());
    expect(mockState.router.push.mock.calls).toEqual([
      ["/channel?channel=c1&message=m9"],
    ]);
  });

  it("opens a thread reply over its channel", () => {
    mockState.launchResponse = tapOf({
      screen: "chat",
      channelId: "c1",
      threadRootId: "r1",
    });
    renderHook(() => usePushRuntime());
    expect(mockState.router.push.mock.calls).toEqual([
      ["/channel?channel=c1"],
      ["/thread?channel=c1&thread=r1"],
    ]);
  });

  it("stays on the screen it names when that is in front, and reads it again", () => {
    mockState.pathname = "/event";
    mockState.searchParams = { id: "e1" };
    renderHook(() => usePushRuntime());
    const deliver = (response: unknown) =>
      act(() => {
        for (const listener of mockState.responseListeners) listener(response);
      });
    deliver(tapOf({ screen: "events", eventId: "e1" }));
    expect(mockState.router.push).not.toHaveBeenCalled();
    expect(mockState.markRead).toHaveBeenCalledWith("n1");
    // Every read on screen, one already out joined rather than sent again.
    expect(mockState.queryClient.refetchQueries.mock.calls).toEqual([
      [{ type: "active" }, { cancelRefetch: false }],
    ]);

    // Another record of the same screen is another place.
    deliver(tapOf({ screen: "events", eventId: "e2" }));
    expect(mockState.router.push.mock.calls).toEqual([["/event?id=e2"]]);
    expect(mockState.queryClient.refetchQueries).toHaveBeenCalledTimes(1);
  });

  it.each<[string, Record<string, string>, Record<string, string>]>([
    [
      "Plan and billing, opened in its list's place",
      { page: "billing", straight: "1" },
      { screen: "billing" },
    ],
    [
      "the report queue, opened from Chat's row",
      { page: "chapter-chat", view: "reports" },
      { screen: "chat_reports" },
    ],
    [
      "Waiting for review, opened from its row",
      { page: "points-and-hours", view: "service-review" },
      { screen: "activity", view: "hours", entryId: "h1" },
    ],
    [
      "an event, opened on People",
      { id: "e1", tab: "people" },
      { screen: "events", eventId: "e1" },
    ],
    [
      "an event, opened to ask to be excused",
      { id: "e1", excuse: "1" },
      { screen: "events", eventId: "e1" },
    ],
    [
      "a suggestion, opened to edit",
      { id: "s1", edit: "1" },
      { screen: "suggestions", suggestionId: "s1" },
    ],
  ])(
    "stacks no copy of %s, and has it go back to what it first shows",
    (_what, params, target) => {
      mockState.pathname =
        "page" in params
          ? "/settings-page"
          : target.screen === "events"
            ? "/event"
            : "/suggestion";
      mockState.searchParams = params;
      const again = vi.fn();
      renderHook(() => useOpenedAgain(again));
      mockState.launchResponse = tapOf(target);
      renderHook(() => usePushRuntime());
      expect(mockState.router.push).not.toHaveBeenCalled();
      expect(again).toHaveBeenCalledTimes(1);
      expect(mockState.queryClient.refetchQueries).toHaveBeenCalledTimes(1);
    },
  );

  it("opens the channel in front at its newest messages, in its place", () => {
    mockState.pathname = "/channel";
    mockState.searchParams = { channel: "c1" };
    mockState.launchResponse = tapOf({ screen: "chat", channelId: "c1" });
    renderHook(() => usePushRuntime());
    expect(mockState.router.replace.mock.calls).toEqual([
      ["/channel?channel=c1"],
    ]);
    expect(mockState.router.push).not.toHaveBeenCalled();
  });

  describe("with a sheet open over the page in front (#9064)", () => {
    const deliver = (response: unknown) =>
      act(() => {
        for (const listener of mockState.responseListeners) listener(response);
      });
    type LayerProps = ComponentProps<typeof Layer>;
    const empty: LayerProps = { children: null };
    const sheet = (props: Partial<LayerProps>) =>
      createElement(Layer, { ...empty, onBack: vi.fn(), ...props });

    it.each<[string, string, Record<string, string>, object, string[]]>([
      [
        "that page over itself",
        "/event",
        { id: "e1" },
        tapOf({ screen: "events", eventId: "e1" }),
        ["/event?id=e1"],
      ],
      [
        "the channel in front over itself",
        "/channel",
        { channel: "c1" },
        tapOf({ screen: "chat", channelId: "c1" }, { messageId: "m9" }),
        ["/channel?channel=c1&message=m9"],
      ],
      [
        "another channel over the one in front",
        "/channel",
        { channel: "c1" },
        tapOf({ screen: "chat", channelId: "c2" }),
        ["/channel?channel=c2"],
      ],
      [
        "a thread over its channel, which is there",
        "/channel",
        { channel: "c1" },
        tapOf({ screen: "chat", channelId: "c1", threadRootId: "r1" }),
        ["/thread?channel=c1&thread=r1"],
      ],
      [
        "the open thread over itself",
        "/thread",
        { channel: "c1", thread: "r1" },
        tapOf(
          { screen: "chat", channelId: "c1", threadRootId: "r1" },
          { messageId: "m9" },
        ),
        ["/thread?channel=c1&thread=r1&message=m9"],
      ],
      [
        "another channel's thread over that channel",
        "/channel",
        { channel: "c1" },
        tapOf({ screen: "chat", channelId: "c2", threadRootId: "r2" }),
        ["/channel?channel=c2", "/thread?channel=c2&thread=r2"],
      ],
    ])("opens %s, and swaps nothing away", (_what, path, params, tap, to) => {
      mockState.pathname = path;
      mockState.searchParams = params;
      const again = vi.fn();
      renderHook(() => useOpenedAgain(again));
      renderHook(() => usePushRuntime());
      render(sheet({}));
      deliver(tap);
      expect(mockState.router.push.mock.calls).toEqual(to.map((at) => [at]));
      expect(mockState.router.replace).not.toHaveBeenCalled();
      // Its first tab may not hold what the sheet stands on.
      expect(again).not.toHaveBeenCalled();
    });

    it("piles up no copies: the next one finds the first in front", () => {
      const pages = fakePages("event-1");
      mockState.pathname = "/event";
      mockState.searchParams = { id: "e1" };
      mockState.router.push.mockImplementationOnce(() => pages.push("event-2"));
      renderHook(() => usePushRuntime());
      const closed = vi.fn();
      render(
        createElement(
          NavigationContainerRefContext.Provider,
          { value: pages.container as never },
          sheet({ onBack: closed }),
        ),
      );
      deliver(tapOf({ screen: "events", eventId: "e1" }));
      deliver(tapOf({ screen: "events", eventId: "e1" }));
      expect(mockState.router.push.mock.calls).toEqual([["/event?id=e1"]]);
      // Each reads it again.
      expect(mockState.queryClient.refetchQueries).toHaveBeenCalledTimes(2);

      act(() => pages.back());
      expect(closed).not.toHaveBeenCalled();
      expect(isLayerOpen()).toBe(true);
    });

    it.each([
      ["a toast", { passive: true }],
      ["the app's own question", { stays: true }],
    ])("stays on it under %s, which no page comes up over", (_what, props) => {
      mockState.pathname = "/event";
      mockState.searchParams = { id: "e1" };
      renderHook(() => usePushRuntime());
      render(sheet(props));
      deliver(tapOf({ screen: "events", eventId: "e1" }));
      expect(mockState.router.push).not.toHaveBeenCalled();
    });

    it("stays on a tab, which is never pushed", () => {
      mockState.pathname = "/profile";
      mockState.searchParams = { open: "points" };
      renderHook(() => usePushRuntime());
      render(sheet({}));
      deliver(tapOf({ screen: "points" }));
      expect(mockState.router.push).not.toHaveBeenCalled();
      expect(mockState.router.push).not.toHaveBeenCalled();
      expect(mockState.queryClient.refetchQueries).toHaveBeenCalledTimes(1);
    });
  });

  it.each([
    ["points", "/profile?open=points"],
    // A role they have now, whose page they can't open (#6598).
    ["roles", "/profile"],
  ])("goes down to a tab for %s, rather than stacking it", (target, path) => {
    mockState.pathname = "/channel";
    mockState.launchResponse = tapOf({ screen: target });
    renderHook(() => usePushRuntime());
    expect(mockState.router.dismissTo).toHaveBeenCalledWith(path);
    expect(mockState.router.push).not.toHaveBeenCalled();
  });

  it("a tap while the app runs opens the same way", () => {
    renderHook(() => usePushRuntime());
    act(() => {
      for (const listener of mockState.responseListeners) {
        listener(tapOf({ screen: "members" }));
      }
    });
    expect(mockState.router.push).toHaveBeenCalledWith("/directory");
  });

  it.each([
    [{ screen: "events", eventId: "e1" }, "/event?id=e1"],
    [{ screen: "tasks", taskId: "t1" }, "/task?id=t1"],
    [{ screen: "tasks", taskId: "t1", view: "review" }, "/task?id=t1"],
    [{ screen: "tasks", taskId: "t1", view: "extension" }, "/task?id=t1"],
    // These name the new screen already, so the flip map has no line for them.
    [{ screen: "billing" }, "/settings-page?page=billing"],
    [
      { screen: "roles", roleId: "r1" },
      "/settings-page?page=roles&view=role&item=r1",
    ],
    [{ screen: "suggestions", suggestionId: "s1" }, "/suggestion?id=s1"],
    [{ screen: "bid_vote", voteId: "v1" }, "/bid-vote?vote=v1"],
  ])(
    "opens %o straight on the new screen, never today's first (#8046)",
    (target, path) => {
      mockState.launchResponse = tapOf(target);
      renderHook(() => usePushRuntime());
      expect(mockState.router.push.mock.calls).toEqual([[path]]);
    },
  );

  it("opens Tasks for Activity's pushes", () => {
    mockState.pathname = "/channel";
    mockState.launchResponse = tapOf({ screen: "activity" });
    renderHook(() => usePushRuntime());
    expect(mockState.router.push).toHaveBeenCalledWith("/tasks");
  });

  /**
   * Paul's "Minutes drafted" tap, 2026-12-15 (#8046): it landed on today's
   * minutes screen and stayed there. The minutes are read in the runtime,
   * then opened where they stand.
   */
  it("reads drafted minutes, then opens them in the editor", async () => {
    mockState.pathname = "/channel";
    mockState.meeting = { fetchStatus: "fetching" };
    let finishRead = () => {};
    mockState.refetchMeeting = vi.fn(
      () => new Promise<void>((resolve) => (finishRead = resolve)),
    );
    const { rerender } = renderHook(() => usePushRuntime());
    act(() => {
      for (const listener of mockState.responseListeners) {
        listener(tapOf({ screen: "events", eventId: "e1", meetingId: "m1" }));
      }
    });
    expect(mockState.meetingIds).toContain("m1");
    expect(mockState.router.push).not.toHaveBeenCalled();
    mockState.meeting = {
      fetchStatus: "idle",
      data: { event_id: "e1", status: "draft" },
    };
    await act(async () => finishRead());
    rerender();
    expect(mockState.router.push.mock.calls).toEqual([["/minutes?id=m1"]]);
  });

  /**
   * Minutes cached as a draft may have been posted since: a "Minutes posted"
   * tap waits for a fresh read rather than opening the editor on the cache.
   */
  it("reads cached minutes again before deciding where they open", async () => {
    mockState.meeting = {
      fetchStatus: "idle",
      data: { event_id: "e1", status: "draft" },
    };
    let finishRead = () => {};
    mockState.refetchMeeting = vi.fn(
      () => new Promise<void>((resolve) => (finishRead = resolve)),
    );
    mockState.launchResponse = tapOf({
      screen: "events",
      eventId: "e1",
      meetingId: "m1",
    });
    const { rerender } = renderHook(() => usePushRuntime());
    expect(mockState.refetchMeeting).toHaveBeenCalled();
    expect(mockState.router.push).not.toHaveBeenCalled();
    mockState.meeting = {
      fetchStatus: "idle",
      data: { event_id: "e1", status: "posted" },
    };
    await act(async () => finishRead());
    rerender();
    expect(mockState.router.push.mock.calls).toEqual([["/event?id=e1"]]);
  });

  it("opens posted minutes on their meeting's screen", async () => {
    mockState.meeting = {
      fetchStatus: "idle",
      data: { event_id: "e1", status: "posted" },
    };
    mockState.launchResponse = tapOf({
      screen: "events",
      eventId: "e1",
      meetingId: "m1",
    });
    renderHook(() => usePushRuntime());
    await act(async () => {});
    expect(mockState.router.push.mock.calls).toEqual([["/event?id=e1"]]);
  });

  it("opens the minutes' own screen when they don't read, which reads them again", async () => {
    mockState.meeting = { fetchStatus: "idle", isError: true };
    mockState.launchResponse = tapOf({
      screen: "events",
      eventId: "e1",
      meetingId: "m1",
    });
    renderHook(() => usePushRuntime());
    await act(async () => {});
    expect(mockState.router.push).toHaveBeenCalledWith("/meeting?id=m1");
  });

  it("opens a new report's push on the report queue", () => {
    mockState.launchResponse = tapOf({ screen: "chat_reports" });
    renderHook(() => usePushRuntime());
    const [[path]] = mockState.router.push.mock.calls as [[string]];
    expect(path.startsWith("/settings")).toBe(true);
  });

  it("stays on the thread screen when the tap is for the one already open, by its own names", () => {
    mockState.pathname = "/thread";
    mockState.searchParams = { channel: "c1", thread: "r1" };
    mockState.launchResponse = tapOf({
      screen: "chat",
      channelId: "c1",
      threadRootId: "r1",
    });
    renderHook(() => usePushRuntime());
    expect(mockState.router.push).not.toHaveBeenCalled();
    expect(mockState.router.replace).not.toHaveBeenCalled();
  });
});

/**
 * What the recorder hears of a push (#8969), by the app's own recorder: the
 * screens are the ones the runtime sent the router to, and only the router
 * itself is a stand-in.
 */
describe("usePushRuntime tells what became of each push", () => {
  let rows: ReturnType<typeof recordRows>;
  const spans = vi.mocked(Sentry.startInactiveSpan);
  /** What the router was sent to since, the last of which is in front. */
  let sentTo: string[] = [];
  /** The app comes to where the router was sent, and has its content. */
  const arrive = () => {
    const path = sentTo.splice(0).pop();
    if (path === undefined) return;
    const [pathname = "", query] = path.split("?");
    const params = Object.fromEntries(new URLSearchParams(query));
    const { screen } = moveScreenFor([pathname.slice(1)], pathname, params);
    vi.advanceTimersByTime(300);
    rows.recorder.screenOpened(screen, 0);
    rows.recorder.screenShown();
  };
  const opened = async () => {
    const found = await rows.rows();
    expect(rows.broke).not.toHaveBeenCalled();
    return found
      .filter((row) => row.name === "notification-opened")
      .map(({ facts, outcome, code, screen, ms }) => ({
        ...facts,
        outcome,
        ...(code && { code }),
        ...(screen && { screen }),
        ms,
      }));
  };
  let pushes = 0;
  const push = (
    category: string | null,
    target: Record<string, string> | null,
    extra: Record<string, string> = {},
  ) => ({
    notification: {
      request: {
        identifier: `push-${(pushes += 1)}`,
        content: {
          title: "Chapter meeting tonight",
          body: "7:00 PM",
          data: {
            notificationId: "n1",
            ...(category && { category }),
            ...(target && { target }),
            ...extra,
          },
        },
      },
    },
  });
  const deliver = (response: unknown) =>
    act(() => {
      for (const listener of mockState.responseListeners) listener(response);
    });
  const appState = (next: string) =>
    act(() => {
      for (const [, listener] of vi.mocked(AppState.addEventListener).mock
        .calls) {
        listener(next as never);
      }
    });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.advanceTimersByTime(60_000);
    rows = recordRows();
    rows.recorder.screenOpened("chat", 0);
    rows.recorder.screenShown();
    sentTo = [];
    for (const go of ["push", "replace", "dismissTo"] as const) {
      mockState.router[go].mockImplementation((path: string) => {
        sentTo.push(path);
      });
    }
    mockState.isAuthenticated = true;
    mockState.status = "authenticated";
  });
  afterEach(() => {
    setRecorder(null);
    vi.useRealTimers();
    for (const go of ["push", "replace", "dismissTo"] as const) {
      mockState.router[go].mockReset();
    }
  });

  it.each<
    [string | null, Record<string, string> | null, string | undefined, object?]
  >([
    ["announcements", { screen: "chat", channelId: "c1" }, "channel"],
    [
      "chat",
      { screen: "chat", channelId: "c1", threadRootId: "r1" },
      "thread/channel",
    ],
    ["events", { screen: "events", eventId: "e1" }, "event/id"],
    // "Minutes drafted" opens their editor, not the event it also names.
    [
      "events",
      { screen: "events", eventId: "e1", meetingId: "m1" },
      "minutes/id",
      { event_id: "e1", status: "draft" },
    ],
    [
      "events",
      { screen: "events", eventId: "e1", meetingId: "m1" },
      "event/id",
      { event_id: "e1", status: "posted" },
    ],
    // They didn't read: their own screen reads them again.
    ["events", { screen: "events", meetingId: "m1" }, "meeting/id"],
    ["tasks", { screen: "tasks", taskId: "t1" }, "task/id"],
    ["tasks", { screen: "tasks", taskId: "t1", view: "review" }, "task/id"],
    [
      "tasks",
      { screen: "ai_suggestions", sourceType: "meeting", sourceId: "m1" },
      "event/id",
      { event_id: "e1", status: "posted" },
    ],
    [
      "tasks",
      { screen: "ai_suggestions", sourceType: "event", sourceId: "e0" },
      "tasks",
    ],
    ["points", { screen: "points" }, "profile/open"],
    ["service", { screen: "service" }, "profile/open"],
    ["service", { screen: "service", view: "study" }, "profile/open"],
    ["members", { screen: "members" }, "directory"],
    // An approver's review of hours is in Settings.
    [
      "service",
      { screen: "activity", view: "hours", entryId: "h1" },
      "settings-page/points-and-hours/view",
    ],
    ["billing", { screen: "billing" }, "settings-page/billing"],
    [
      "admin",
      { screen: "roles", roleId: "r1" },
      "settings-page/roles/item/view",
    ],
    [
      "council",
      { screen: "council_link" },
      "settings-page/chapter-profile/view",
    ],
    ["council", { screen: "council_chapters" }, "council-chapters"],
    [
      "suggestions",
      { screen: "suggestions", suggestionId: "s1" },
      "suggestion/id",
    ],
    // It promises no screen, and opens Tasks.
    ["recap", { screen: "activity" }, "tasks"],
    // From before they said their category.
    [null, { screen: "events", eventId: "e1" }, "event/id"],
  ])(
    "opened what %s %o promised, %s",
    async (category, target, screen, minutes) => {
      if (minutes) {
        mockState.meeting = { fetchStatus: "idle", data: minutes as never };
      }
      renderHook(() => usePushRuntime());
      deliver(push(category, target));
      // Minutes are read before they open.
      await act(async () => {});
      arrive();
      expect(await opened()).toEqual([
        {
          category: category ?? "unknown",
          was: "open",
          outcome: "ok",
          screen,
          ms: 300,
        },
      ]);
    },
  );

  it("opened the wrong screen for a push a later version names", async () => {
    renderHook(() => usePushRuntime());
    deliver(push("events", { screen: "something-new" }));
    arrive();
    expect(await opened()).toEqual([
      expect.objectContaining({
        category: "events",
        outcome: "failed",
        code: "wrong-screen",
        screen: "chat",
      }),
    ]);
  });

  it("opened the wrong screen when the router comes out somewhere else", async () => {
    renderHook(() => usePushRuntime());
    deliver(push("events", { screen: "events", eventId: "e1" }));
    rows.recorder.screenOpened("home", 0);
    rows.recorder.screenShown();
    expect(await opened()).toEqual([
      expect.objectContaining({ code: "wrong-screen", screen: "home" }),
    ]);
  });

  it("names nobody on a quiet feature's", async () => {
    renderHook(() => usePushRuntime());
    deliver(push("admin", { screen: "chat_reports" }));
    arrive();
    deliver(push("rush", { screen: "rush", candidateId: "p1" }));
    arrive();
    deliver(push("rush", { screen: "bid_vote", voteId: "v1" }));
    arrive();
    // Muted in chat, or no longer: it names nothing, and opens nothing.
    deliver(push("moderation", null));
    const found = (await rows.rows()).filter(
      (row) => row.name === "notification-opened",
    );
    expect(found).toHaveLength(4);
    for (const row of found) {
      expect(row).toMatchObject({
        quiet: true,
        outcome: "ok",
        screen: undefined,
        facts: undefined,
      });
    }
  });

  it("takes the address in front for the one it opens, and an open thread for its reply", async () => {
    mockState.pathname = "/event";
    mockState.searchParams = { id: "e1" };
    const { rerender } = renderHook(() => usePushRuntime());
    rows.recorder.screenOpened("event/id", 0);
    rows.recorder.screenShown();
    deliver(push("events", { screen: "events", eventId: "e1" }));

    mockState.pathname = "/thread";
    mockState.searchParams = { channel: "c1", thread: "r1" };
    rerender();
    rows.recorder.screenOpened("thread/channel", 0);
    rows.recorder.screenShown();
    deliver(
      push(
        "chat",
        { screen: "chat", channelId: "c1", threadRootId: "r1" },
        { messageId: "m9" },
      ),
    );
    expect(await opened()).toEqual([
      {
        category: "events",
        was: "open",
        outcome: "ok",
        screen: "event/id",
        ms: 0,
      },
      {
        category: "chat",
        was: "open",
        outcome: "ok",
        screen: "thread/channel",
        ms: 0,
      },
    ]);
    expect(spans).not.toHaveBeenCalled();
    expect(sentTo).toEqual([]);
  });

  it("follows one push once, however often the phone hands it over, from the first", async () => {
    mockState.status = "hydrating";
    const response = push("events", { screen: "events", eventId: "e1" });
    mockState.launchResponse = response;
    const { rerender } = renderHook(() => usePushRuntime());
    vi.advanceTimersByTime(700);
    deliver(response);
    mockState.status = "authenticated";
    rerender();
    arrive();
    expect(await opened()).toEqual([
      {
        category: "events",
        was: "closed",
        outcome: "ok",
        screen: "event/id",
        ms: 1_000,
      },
    ]);
  });

  it("says whether the app was behind another, by how soon after it came back", async () => {
    renderHook(() => usePushRuntime());
    const open = (state: string | null, waits: number) => {
      if (state) appState(state);
      vi.advanceTimersByTime(waits);
      deliver(push("events", { screen: "events", eventId: "e1" }));
      arrive();
    };
    // The tap is heard before the app is said to be back, or just after.
    open("background", 5_000);
    // The rating prompt sits out an open a notification made (#9409).
    expect(openedByNotification()).toBe(true);
    appState("active");
    vi.advanceTimersByTime(5_000);
    appState("background");
    expect(openedByNotification()).toBe(false);
    open("active", 40);
    expect(openedByNotification()).toBe(true);
    noteLeftApp();
    // Control Center, or the shade, is no other app.
    vi.advanceTimersByTime(5_000);
    appState("inactive");
    open("active", 40);
    expect(openedByNotification()).toBe(false);
    expect(await opened()).toMatchObject([
      { was: "behind" },
      { was: "behind" },
      { was: "open" },
    ]);
  });

  it("was left when the member signs out before it opens", async () => {
    mockState.status = "hydrating";
    const { rerender } = renderHook(() => usePushRuntime());
    deliver(push("events", { screen: "events", eventId: "e1" }));
    vi.advanceTimersByTime(400);
    mockState.status = "unauthenticated";
    rerender();
    expect(await opened()).toEqual([
      expect.objectContaining({ outcome: "abandoned", ms: 400 }),
    ]);
  });

  it.each([
    ["is refused", true, "/chat"],
    ["isn't answered", false, "/chat"],
    ["is refused with the list in front", true, "/notifications"],
  ])(
    "opened the wrong screen when their chapter's switch %s",
    async (_what, refuses, pathname) => {
      mockState.pathname = pathname;
      mockState.selectChapter.mockImplementation(async (_id, options) => {
        if (refuses) options?.onRefused?.();
        return false;
      });
      renderHook(() => usePushRuntime());
      const listed = pathname === "/notifications";
      if (listed) {
        rows.recorder.screenOpened("notifications", 0);
        rows.recorder.screenShown();
      }
      const theirs = { chapterId: "chap-left" };
      deliver(push("events", { screen: "events", eventId: "e1" }, theirs));
      await act(async () => {});
      expect(sentTo).toEqual(listed ? [] : ["/notifications"]);
      // Already there, so no screen comes up.
      if (!listed) {
        arrive();
        vi.advanceTimersByTime(1_000);
      }
      expect(await opened()).toEqual([
        expect.objectContaining({
          outcome: "failed",
          code: "wrong-screen",
          screen: "notifications",
        }),
      ]);
    },
  );

  it("couldn't be reached when the app says why nothing was decided", async () => {
    mockState.selectChapter.mockResolvedValue(false);
    renderHook(() => usePushRuntime());
    deliver({
      ...push(
        "events",
        { screen: "events", eventId: "e1" },
        { chapterId: "chap-left", excuseUserId: "u2" },
      ),
      actionIdentifier: "excuse-approve",
    });
    await act(async () => {});
    arrive();
    expect(await opened()).toEqual([
      expect.objectContaining({ outcome: "refused", screen: "chat" }),
    ]);
  });

  it("times a chat's until its message, and sends that wait as its span too", async () => {
    mockState.readTappedChat.mockReturnValue(true);
    spans.mockClear();
    renderHook(() => usePushRuntime());
    deliver(
      push("chat", { screen: "chat", channelId: "c1" }, { messageId: "m9" }),
    );
    // The conversation is there from the last visit, without the message yet.
    arrive();
    const conversation = renderHook(() =>
      useTapTiming(
        "m9",
        { landing: null, notice: null, sought: "m9" },
        new Set(),
      ),
    );
    vi.advanceTimersByTime(900);
    conversation.unmount();
    renderHook(() =>
      useTapTiming(
        "m9",
        { landing: { id: "m9", key: 1 }, notice: null, sought: "m9" },
        new Set(["m9"]),
      ),
    );
    expect(await opened()).toEqual([
      {
        category: "chat",
        was: "open",
        outcome: "ok",
        screen: "channel/message",
        ms: 1_200,
      },
    ]);
    expect(spans.mock.calls.map(([span]) => span.attributes)).toEqual([
      {
        "notification_open.outcome": "shown",
        "notification_open.wait_ms": 1_200,
        "notification_open.held_before": true,
        "notification_open.launched_app": false,
        "notification_open.in_thread": false,
      },
    ]);
  });

  it("opens a push as ever where no recorder runs", () => {
    setRecorder(null);
    renderHook(() => usePushRuntime());
    deliver(
      push("chat", { screen: "chat", channelId: "c1" }, { messageId: "m9" }),
    );
    expect(sentTo).toEqual(["/channel?channel=c1&message=m9"]);
  });
});
