import { act, create, type ReactTestRenderer } from "react-test-renderer";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppState, Platform, Text, View } from "react-native";
import { usePathname } from "expo-router";
import * as Sentry from "@sentry/react-native";
import { OUTBOX_ANALYTICS_EVENTS } from "@repo/chat-core/outbox-analytics";

const me = vi.hoisted(() => ({
  data: undefined as Record<string, unknown> | undefined,
}));
const captured = vi.hoisted(() => vi.fn());
const store = vi.hoisted(() => ({
  isAvailableAsync: vi.fn(async () => true),
  requestReview: vi.fn(async () => undefined),
}));
const build = vi.hoisted(() => ({ hasPrompt: true }));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/hooks", async () => {
  const { currentUserIdOf } =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    currentUserIdOf,
    useChapterAccent: () => null,
    useCurrentUser: () => me,
  };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/rating/store-rating", () => ({
  storeRating: () => (build.hasPrompt ? store : null),
}));
vi.mock("@repo/observability/identified-posthog", async (actual) => ({
  ...(await actual<object>()),
  captureUiEvent: captured,
}));

import { GateOpenProvider } from "@repo/hooks/kept-gate";
import { Sheet } from "@repo/ui/phone/sheet";
import { dismissToast, errorToast } from "@repo/ui/phone/toast";
import { FrappUi } from "@/frapp/ui/provider";
import {
  RATING_STORAGE_KEY,
  noteLeftApp,
  noteOpenedByNotification,
  noteOutboxStep,
  resetRatingRecordForTests,
} from "@/lib/rating/rating-record";
import { RATING_RULE } from "@/lib/rating/rating-rule";
import { HOME_PATH } from "./places";
import { RatingHost, resetRatingHostForTests } from "./rating-host";

const RATING_QUIET_MS = RATING_RULE.quietMs;
const storage = vi.mocked(AsyncStorage);
const READY = {
  userId: "me",
  days: ["1", "2", "3", "4", "5"],
  messages: 5,
  failedAt: null,
  crashedAt: null,
  askedAt: null,
};

/** The rating prompt's moment on the phone (#9409). */
describe("RatingHost", () => {
  let tree: ReactTestRenderer | undefined;
  let values: Map<string, string>;
  let path: string;
  let appState: Set<(next: string) => void>;
  let sheet: boolean;
  let gateOpen: boolean;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-20T18:00:00"));
    resetRatingRecordForTests();
    resetRatingHostForTests();
    captured.mockClear();
    store.isAvailableAsync.mockReset().mockResolvedValue(true);
    store.requestReview.mockReset().mockResolvedValue(undefined);
    vi.mocked(Sentry.crashedLastRun).mockReset().mockResolvedValue(false);
    vi.mocked(Sentry.captureException).mockReset();
    build.hasPrompt = true;
    Platform.OS = "ios";
    me.data = { id: "me", created_at: "2026-12-01T00:00:00Z" };
    values = new Map([[RATING_STORAGE_KEY, JSON.stringify(READY)]]);
    storage.getItem.mockImplementation(async (key) => values.get(key) ?? null);
    storage.setItem.mockImplementation(async (key, value) => {
      values.set(key, value);
    });
    path = HOME_PATH;
    vi.mocked(usePathname).mockImplementation(() => path);
    sheet = false;
    gateOpen = true;
    appState = new Set();
    (AppState as { currentState: string }).currentState = "active";
    vi.mocked(AppState.addEventListener).mockImplementation(((
      _: string,
      listener: (next: string) => void,
    ) => {
      appState.add(listener);
      return { remove: () => appState.delete(listener) };
    }) as never);
  });
  afterEach(() => {
    act(() => {
      dismissToast();
      tree?.unmount();
    });
    tree = undefined;
    vi.mocked(usePathname).mockImplementation(() => "/");
    vi.mocked(AppState.addEventListener).mockImplementation(
      () => ({ remove: vi.fn() }) as never,
    );
    vi.useRealTimers();
  });

  const ui = () => (
    <FrappUi>
      <GateOpenProvider value={gateOpen}>
        <RatingHost />
        {sheet ? (
          <Sheet open onClose={() => undefined} title="A sheet">
            <Text>Over the list</Text>
          </Sheet>
        ) : null}
      </GateOpenProvider>
    </FrappUi>
  );
  const settle = (ms = 0) =>
    act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  const mount = async () => {
    await act(async () => {
      tree = create(ui());
    });
    await settle();
  };
  const redraw = async () => {
    await act(async () => tree!.update(ui()));
  };
  const go = async (to: string) => {
    path = to;
    await redraw();
  };
  const send = () =>
    act(async () => noteOutboxStep(OUTBOX_ANALYTICS_EVENTS.confirmed, "me"));
  const touch = () =>
    act(async () => {
      tree!.root
        .findAllByType(View)
        .find((view) => view.props.onStartShouldSetResponderCapture)!
        .props.onStartShouldSetResponderCapture();
    });
  const appGoes = (next: string) =>
    act(async () => {
      (AppState as { currentState: string }).currentState = next;
      for (const listener of [...appState]) listener(next);
    });
  /** Opens a chat, sends a message, and comes back to the list. */
  const sendAndComeBack = async () => {
    await go("/channel");
    await send();
    await go(HOME_PATH);
  };
  const results = () =>
    captured.mock.calls
      .filter(([event]) => event === "rating-moment")
      .map(([, { result }]) => result as string);
  const kept = () =>
    JSON.parse(values.get(RATING_STORAGE_KEY)!) as typeof READY;

  it("asks once, two seconds after they come back from sending, and keeps the date", async () => {
    await mount();
    await sendAndComeBack();
    await settle(RATING_QUIET_MS - 1);
    expect(store.requestReview).not.toHaveBeenCalled();
    await settle(1);
    expect(store.requestReview).toHaveBeenCalledTimes(1);
    expect(kept().askedAt).toBe(Date.now());
    expect(captured).toHaveBeenCalledWith("rating-moment", {
      result: "asked",
      days: 5,
      messages: 5,
    });

    await sendAndComeBack();
    await settle(RATING_QUIET_MS);
    expect(store.requestReview).toHaveBeenCalledTimes(1);
    expect(results()).toEqual(["asked", "asked"]);
  });

  it("never asks in the chat, on opening the app, or after only looking at a chat", async () => {
    await mount();
    await settle(60_000);
    await go("/channel");
    await settle(60_000);
    await go(HOME_PATH);
    await settle(60_000);
    await go("/channel");
    await send();
    await settle(60_000);
    expect(results()).toEqual([]);
    expect(store.requestReview).not.toHaveBeenCalled();
  });

  it("waits again at each touch", async () => {
    await mount();
    await sendAndComeBack();
    await settle(RATING_QUIET_MS - 100);
    await touch();
    await settle(RATING_QUIET_MS - 100);
    expect(store.requestReview).not.toHaveBeenCalled();
    await settle(100);
    expect(store.requestReview).toHaveBeenCalledTimes(1);
  });

  it("lets the moment go when they open something else first", async () => {
    await mount();
    await sendAndComeBack();
    await settle(RATING_QUIET_MS - 100);
    await go("/channel");
    await settle(60_000);
    await go(HOME_PATH);
    await settle(60_000);
    expect(store.requestReview).not.toHaveBeenCalled();
  });

  it("asks nothing over a sheet, and waits again once it is closed", async () => {
    await mount();
    await sendAndComeBack();
    sheet = true;
    await redraw();
    await settle(RATING_QUIET_MS);
    expect(results()).toEqual([]);
    await touch();
    sheet = false;
    await redraw();
    await settle(RATING_QUIET_MS);
    expect(store.requestReview).toHaveBeenCalledTimes(1);
  });

  it("counts a message that is only answered once they are back", async () => {
    await mount();
    await go("/channel");
    await go(HOME_PATH);
    await settle(500);
    await send();
    await settle(RATING_QUIET_MS);
    expect(store.requestReview).toHaveBeenCalledTimes(1);
  });

  it("makes nothing of a kept message that goes out as the app opens", async () => {
    await mount();
    await send();
    await settle(60_000);
    expect(results()).toEqual([]);
  });

  it("lets the moment go when the app leaves the front", async () => {
    await mount();
    await sendAndComeBack();
    await appGoes("background");
    await settle(60_000);
    await appGoes("active");
    await settle(60_000);
    expect(results()).toEqual([]);
  });

  it("lets a day pass when a message or anything else failed on it", async () => {
    await mount();
    await act(async () => {
      errorToast({ line: "Couldn't save." });
    });
    await sendAndComeBack();
    await settle(RATING_QUIET_MS);
    expect(results()).toEqual(["failed-today"]);
    vi.setSystemTime(new Date("2027-01-21T09:00:00"));
    await sendAndComeBack();
    await settle(RATING_QUIET_MS);
    expect(results()).toEqual(["failed-today", "asked"]);
  });

  it("holds back for the week after a crash", async () => {
    vi.mocked(Sentry.crashedLastRun).mockResolvedValue(true);
    await mount();
    await sendAndComeBack();
    await settle(RATING_QUIET_MS);
    expect(results()).toEqual(["crash"]);
  });

  it("holds back while the app is open from a notification, and not the next time", async () => {
    await mount();
    noteOpenedByNotification();
    await sendAndComeBack();
    await settle(RATING_QUIET_MS);
    expect(results()).toEqual(["notification"]);
    noteLeftApp();
    await sendAndComeBack();
    await settle(RATING_QUIET_MS);
    expect(results()).toEqual(["notification", "asked"]);
  });

  it("never asks the team's own accounts", async () => {
    me.data = { ...me.data, team_account: true };
    await mount();
    await sendAndComeBack();
    await settle(RATING_QUIET_MS);
    expect(results()).toEqual(["team"]);
  });

  it("asks nobody on Android while Google Play takes no reviews", async () => {
    Platform.OS = "android";
    await mount();
    await sendAndComeBack();
    await settle(RATING_QUIET_MS);
    expect(results()).toEqual(["no-store"]);
    expect(store.requestReview).not.toHaveBeenCalled();
  });

  it.each([
    ["no-prompt", () => (build.hasPrompt = false)],
    ["test-build", () => store.isAvailableAsync.mockResolvedValue(false)],
    [
      "failed",
      () => store.requestReview.mockRejectedValue(new Error("no window")),
    ],
  ])(
    "uses up nobody's six months when nothing can show (%s)",
    async (result, set) => {
      set();
      await mount();
      await sendAndComeBack();
      await settle(RATING_QUIET_MS);
      expect(results()).toEqual([result]);
      expect(kept().askedAt).toBeNull();
    },
  );

  it("reports a prompt that threw", async () => {
    const error = new Error("no window");
    store.requestReview.mockRejectedValue(error);
    await mount();
    await sendAndComeBack();
    await settle(RATING_QUIET_MS);
    expect(Sentry.captureException).toHaveBeenCalledWith(error, {
      tags: { feature: "rating-prompt" },
    });
  });

  it("asks nothing when they touch the screen while the store is answering", async () => {
    let answer!: (can: boolean) => void;
    store.isAvailableAsync.mockReturnValue(
      new Promise<boolean>((resolve) => (answer = resolve)),
    );
    await mount();
    await sendAndComeBack();
    await settle(RATING_QUIET_MS);
    await touch();
    await act(async () => answer(true));
    expect(store.requestReview).not.toHaveBeenCalled();
    expect(kept().askedAt).toBeNull();
  });

  it("counts today as a day of use, and does nothing until the gate opens", async () => {
    values.set(RATING_STORAGE_KEY, JSON.stringify({ ...READY, days: ["1"] }));
    gateOpen = false;
    await mount();
    expect(kept().days).toHaveLength(1);
    gateOpen = true;
    await redraw();
    await settle();
    expect(kept().days).toHaveLength(2);
  });
});
