/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import type React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  decide: vi.fn<(vars: unknown) => Promise<unknown>>(async () => ({})),
  dismissed: [] as string[],
  activeChapterId: "chap-1" as string | null,
  selectChapter: vi.fn<
    (
      chapterId: string,
      options?: { onRefused?: () => void },
    ) => Promise<boolean>
  >(async () => true),
  /** What a parent's effect last pointed `x-chapter-id` at (FrappProvider). */
  headerChapterId: null as string | null,
  pathname: "/",
  searchParams: {} as Record<string, string>,
  /** The account's look (#8023): the previous one unless a test says. */
  preview: { isPending: false, fetchStatus: "idle", data: { on: false } } as {
    isPending: boolean;
    fetchStatus: "fetching" | "paused" | "idle";
    data?: { on: boolean };
  },
  remembered: false as boolean | null,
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

vi.mock("../use-is-api-authenticated", () => ({
  useIsApiAuthenticated: () => mockState.isAuthenticated,
}));

vi.mock("@repo/hooks", async () => ({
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
  useNewFrappPreview: () => mockState.preview,
  useMeeting: (id: string | null) => {
    mockState.meetingIds.push(id);
    return id
      ? { ...mockState.meeting, refetch: mockState.refetchMeeting }
      : { fetchStatus: "idle", refetch: mockState.refetchMeeting };
  },
}));

vi.mock("@/frapp/onboarding/join/new-frapp-memory", async () => ({
  phoneNewFrappOf: (
    await vi.importActual<
      typeof import("@/frapp/onboarding/join/new-frapp-memory")
    >("@/frapp/onboarding/join/new-frapp-memory")
  ).phoneNewFrappOf,
  useNewFrappMemory: () => ({
    remembered: mockState.remembered,
    latched: false,
  }),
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
  hasLaunchNotificationTap: () => mockState.launchResponse !== null,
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
const { Alert } = await import("react-native");
const { notifyPushPermissionGranted } = await import("./push-token-lifecycle");
const {
  claimChatLaunch,
  claimNewFrappLaunch,
  resetChatLaunchForTests,
  takeChatLaunch,
} = await import("@/lib/chat/last-channel");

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
  mockState.preview = {
    isPending: false,
    fetchStatus: "idle",
    data: { on: false },
  };
  mockState.remembered = false;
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
      { token: "ExponentPushToken[abc]", device_name: "android 15 · Pixel 9" },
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

describe("usePushRuntime and the chat launch jump", () => {
  beforeEach(() => resetChatLaunchForTests());

  it("a tap that launched the app settles the jump before chat home can claim it", () => {
    /*
      `takeLastNotificationResponse` clears the launch response, so by the time
      chat home's list answers, `hasLaunchNotificationTap` already reads false.
      The settle in `handleResponse` is then the only thing keeping the last
      channel from opening on top of the tap's own target.
    */
    mockState.launchResponse = {
      notification: { request: { content: { data: {} } } },
    };
    renderHook(() => usePushRuntime());
    expect(mockState.launchResponse).toBeNull();
    expect(claimChatLaunch()).toBe(false);
  });

  it("a tap that launched the app also keeps the new Frapp from jumping, even when launch moves there after it (#7153)", () => {
    mockState.launchResponse = {
      notification: { request: { content: { data: {} } } },
    };
    renderHook(() => usePushRuntime());
    // The switch's read answers after the tap was taken.
    takeChatLaunch();
    expect(claimNewFrappLaunch()).toBe(false);
  });

  it("leaves the jump to chat home when no tap launched the app", () => {
    renderHook(() => usePushRuntime());
    expect(claimChatLaunch()).toBe(true);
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
      ["/chat-thread?channelId=c1"],
      ["/chat-thread?channelId=c1&threadRootId=m1"],
    ]);
  });

  it("stays on the thread when the tap is for the one already open", () => {
    mockState.pathname = "/chat-thread";
    mockState.searchParams = { channelId: "c1", threadRootId: "m1" };
    mockState.launchResponse = threadTap("m1");
    renderHook(() => usePushRuntime());

    expect(mockState.router.push).not.toHaveBeenCalled();
    expect(mockState.router.replace).not.toHaveBeenCalled();
    // It was still seen, so it is still marked read.
    expect(mockState.markRead).toHaveBeenCalledWith("n-thread");
  });

  it("stacks another thread's reply over the open one", () => {
    mockState.pathname = "/chat-thread";
    mockState.searchParams = { channelId: "c1", threadRootId: "m0" };
    mockState.launchResponse = threadTap("m1");
    renderHook(() => usePushRuntime());

    expect(mockState.router.push.mock.calls).toEqual([
      ["/chat-thread?channelId=c1"],
      ["/chat-thread?channelId=c1&threadRootId=m1"],
    ]);
  });
});

/**
 * #3805, Paul's option (a). Push tokens are per user, so a push can come from
 * a chapter that isn't the phone's active one. Its tap switches there first,
 * then marks the row read and opens the target in that chapter.
 */
describe("usePushRuntime opens a push from another chapter (#3805)", () => {
  const tap = (chapterId: string | undefined) => ({
    notification: {
      request: {
        content: {
          data: {
            notificationId: "notif-x",
            target: { screen: "chat", channelId: "c-x" },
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
    expect(mockState.router.push).toHaveBeenCalledWith(
      "/chat-thread?channelId=c-x",
    );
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
    mockState.pathname = "/event-details";
    mockState.launchResponse = tap("chap-x");
    const { rerender } = renderHook(() => usePushRuntime());
    await waitFor(() =>
      expect(mockState.selectChapter).toHaveBeenCalledTimes(1),
    );
    mockState.activeChapterId = "chap-x";
    rerender();

    await waitFor(() =>
      expect(mockState.router.push).toHaveBeenCalledWith(
        "/chat-thread?channelId=c-x",
      ),
    );
    expect(mockState.router.dismissTo).toHaveBeenCalledWith("/");
    expect(mockState.router.dismissTo.mock.invocationCallOrder[0]).toBeLessThan(
      mockState.router.push.mock.invocationCallOrder[0]!,
    );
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
    expect(JSON.stringify(opened)).toContain("evt-1");
    // Marked as from outside the app, so it can open the new Frapp's event
    // page for an account previewing it (#7412).
    expect(JSON.stringify(opened)).toContain(
      "/event-details?id=evt-1&from=link",
    );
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
 * The new look by default (#8023): an account on it opens a tapped push in
 * the new Frapp's screen, from the background or while the app runs.
 */
describe("usePushRuntime opens the new look's screen (#8023)", () => {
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
    mockState.preview = {
      isPending: false,
      fetchStatus: "idle",
      data: { on: true },
    };
  });

  it("opens a chat push at its message in the new channel, pushed over today's tabs", () => {
    mockState.launchResponse = tapOf(
      { screen: "chat", channelId: "c1" },
      { messageId: "m9" },
    );
    renderHook(() => usePushRuntime());
    expect(mockState.router.push.mock.calls).toEqual([
      ["/x/channel?channel=c1&message=m9"],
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
      ["/x/channel?channel=c1"],
      ["/x/thread?channel=c1&thread=r1"],
    ]);
  });

  it("goes down to a tab from inside the new Frapp, rather than stacking it", () => {
    mockState.pathname = "/x/channel";
    mockState.launchResponse = tapOf({ screen: "points" });
    renderHook(() => usePushRuntime());
    expect(mockState.router.dismissTo).toHaveBeenCalledWith(
      "/x/profile?open=points",
    );
    expect(mockState.router.push).not.toHaveBeenCalled();
  });

  it("a tap while the app runs opens the same way", () => {
    renderHook(() => usePushRuntime());
    act(() => {
      for (const listener of mockState.responseListeners) {
        listener(tapOf({ screen: "members" }));
      }
    });
    expect(mockState.router.push).toHaveBeenCalledWith("/x/directory");
  });

  it.each([
    [{ screen: "events", eventId: "e1" }, "/x/event?id=e1"],
    [{ screen: "tasks", taskId: "t1" }, "/x/task?id=t1"],
    [{ screen: "tasks", taskId: "t1", view: "review" }, "/x/task?id=t1"],
    [{ screen: "tasks", taskId: "t1", view: "extension" }, "/x/task?id=t1"],
  ])(
    "opens %o straight on the new screen, never today's first (#8046)",
    (target, path) => {
      mockState.launchResponse = tapOf(target);
      renderHook(() => usePushRuntime());
      expect(mockState.router.push.mock.calls).toEqual([[path]]);
    },
  );

  it("goes down to Calendar's Tasks for Activity's pushes from inside the new Frapp", () => {
    mockState.pathname = "/x/channel";
    mockState.launchResponse = tapOf({ screen: "activity" });
    renderHook(() => usePushRuntime());
    expect(mockState.router.dismissTo).toHaveBeenCalledWith(
      "/x/calendar?view=tasks",
    );
    expect(mockState.router.push).not.toHaveBeenCalled();
  });

  /**
   * Paul's "Minutes drafted" tap, 2026-12-15 (#8046): it landed on today's
   * minutes screen and stayed there. The minutes are read in the runtime,
   * then opened where they stand.
   */
  it("reads drafted minutes, then opens them in the editor", async () => {
    mockState.pathname = "/x/channel";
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
    expect(mockState.router.push.mock.calls).toEqual([["/x/minutes?id=m1"]]);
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
    expect(mockState.router.push.mock.calls).toEqual([["/x/event?id=e1"]]);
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
    expect(mockState.router.push.mock.calls).toEqual([["/x/event?id=e1"]]);
  });

  it("opens today's minutes screen when the minutes don't read", async () => {
    mockState.meeting = { fetchStatus: "idle", isError: true };
    mockState.launchResponse = tapOf({
      screen: "events",
      eventId: "e1",
      meetingId: "m1",
    });
    renderHook(() => usePushRuntime());
    await act(async () => {});
    expect(mockState.router.push).toHaveBeenCalledWith(
      "/minutes-details?id=m1&from=link",
    );
  });

  it("opens a new report's push on the report queue", () => {
    mockState.launchResponse = tapOf({ screen: "chat_reports" });
    renderHook(() => usePushRuntime());
    const [[path]] = mockState.router.push.mock.calls as [[string]];
    expect(path.startsWith("/x/settings")).toBe(true);
  });

  it("waits for the account's answer rather than a memory another device may have left", () => {
    mockState.preview = { isPending: true, fetchStatus: "fetching" };
    mockState.remembered = true;
    mockState.launchResponse = tapOf({ screen: "service" });
    const { rerender } = renderHook(() => usePushRuntime());
    expect(mockState.router.push).not.toHaveBeenCalled();
    // The account picked the previous look elsewhere: today's screen.
    mockState.preview = {
      isPending: false,
      fetchStatus: "idle",
      data: { on: false },
    };
    rerender();
    expect(mockState.router.push).toHaveBeenCalledWith("/service-hours");
  });

  it("goes by the phone's memory offline", () => {
    mockState.preview = { isPending: true, fetchStatus: "paused" };
    mockState.remembered = true;
    mockState.launchResponse = tapOf({ screen: "service" });
    renderHook(() => usePushRuntime());
    expect(mockState.router.push).toHaveBeenCalledWith(
      "/x/profile?open=service",
    );
  });

  it("holds the tap offline while the memory is unread", () => {
    mockState.preview = { isPending: true, fetchStatus: "paused" };
    mockState.remembered = null;
    mockState.launchResponse = tapOf({ screen: "members" });
    const { rerender } = renderHook(() => usePushRuntime());
    expect(mockState.router.push).not.toHaveBeenCalled();
    mockState.remembered = true;
    rerender();
    expect(mockState.router.push).toHaveBeenCalledWith("/x/directory");
  });

  it("stays on the new thread screen when the tap is for the one already open", () => {
    mockState.pathname = "/x/thread";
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

  it("opens today's screen for an account on the previous look", () => {
    mockState.preview = {
      isPending: false,
      fetchStatus: "idle",
      data: { on: false },
    };
    mockState.launchResponse = tapOf({ screen: "members" });
    renderHook(() => usePushRuntime());
    expect(mockState.router.push).toHaveBeenCalledWith("/directory");
  });

  it("lands on the new notification list when the switch to the push's chapter is refused", async () => {
    mockState.selectChapter.mockImplementation(async (_id, options) => {
      options?.onRefused?.();
      return false;
    });
    mockState.launchResponse = tapOf(
      { screen: "chat", channelId: "c-x" },
      { chapterId: "chap-x" },
    );
    renderHook(() => usePushRuntime());
    await waitFor(() =>
      expect(mockState.router.push).toHaveBeenCalledWith("/x/notifications"),
    );
    expect(mockState.router.push).not.toHaveBeenCalledWith("/notifications");
  });
});
