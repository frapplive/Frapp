import { act, create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  claimLaunchJump,
  launchedFromSignIn,
  resetChatLaunchForTests,
} from "@/lib/chat/last-channel";
import { landInApp, landingThenPath, useLandingThen } from "./land-in-app";
import { calendarDayPath, channelPath, HOME_PATH, TABS } from "./places";

function fakeRouter() {
  return { replace: vi.fn() };
}

describe("landInApp", () => {
  it("opens Chat home carrying the page, for the tab to push over itself", () => {
    const router = fakeRouter();
    const page = channelPath("ch-general");
    landInApp(router, page);
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith(landingThenPath(page));
    expect(landingThenPath(page)).toBe(
      `${HOME_PATH}?then=${encodeURIComponent(page)}`,
    );
  });

  it("goes to a tab straight", () => {
    const router = fakeRouter();
    landInApp(router, TABS.notifications.path);
    expect(router.replace).toHaveBeenLastCalledWith(TABS.notifications.path);
    landInApp(router, calendarDayPath("2026-12-12"));
    expect(router.replace).toHaveBeenLastCalledWith("/calendar?day=2026-12-12");
  });

  it("is Chat home with no page", () => {
    const router = fakeRouter();
    landInApp(router);
    landInApp(router, null);
    expect(router.replace).toHaveBeenCalledTimes(2);
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
  });

  // Joining takes longer than the launch window, and stopped at the channel
  // list, while web went on to the chapter's channel.
  it("goes on to the chapter's channel with no page, however late", () => {
    vi.useFakeTimers();
    try {
      resetChatLaunchForTests();
      vi.advanceTimersByTime(60_000);
      landInApp(fakeRouter(), channelPath("ch-general"));
      expect(launchedFromSignIn()).toBe(false);
      landInApp(fakeRouter());
      expect(launchedFromSignIn()).toBe(true);
      expect(claimLaunchJump()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

function Tab({ push }: { push: (path: string) => void }) {
  useLandingThen(push);
  return null;
}

describe("useLandingThen, the Chat tab's half", () => {
  const router = vi.mocked(useRouter)();
  beforeEach(() => {
    vi.clearAllMocks();
    resetChatLaunchForTests();
  });

  it("pushes the carried page once, drops the param, and stands the launch jump aside", () => {
    vi.mocked(useLocalSearchParams).mockReturnValue({
      then: "/channel?channel=ch-general",
    });
    const push = vi.fn();
    act(() => {
      create(<Tab push={push} />);
    });
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/channel?channel=ch-general");
    expect(router.setParams).toHaveBeenCalledWith({ then: undefined });
    expect(claimLaunchJump()).toBe(false);
  });

  it("follows nothing outside the app, but still drops the param", () => {
    for (const then of [
      "https://elsewhere.example/x",
      "//elsewhere.example",
      "/\\elsewhere.example",
    ]) {
      vi.mocked(useLocalSearchParams).mockReturnValue({ then });
      const push = vi.fn();
      act(() => {
        create(<Tab push={push} />);
      });
      expect(push).not.toHaveBeenCalled();
      expect(router.setParams).toHaveBeenCalledWith({ then: undefined });
    }
  });

  it("opens the page once while the param is still carried, as on a return to Chat", async () => {
    vi.mocked(useLocalSearchParams).mockReturnValue({
      then: "/event?id=e1",
    });
    const push = vi.fn();
    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(<Tab push={push} />);
    });
    // Back from the page: the tab is in front again, its param not yet gone.
    const { __blur, __refocus } = (await import("expo-router")) as unknown as {
      __blur: () => void;
      __refocus: () => void;
    };
    act(() => __blur());
    act(() => __refocus());
    act(() => tree.update(<Tab push={push} />));
    expect(push).toHaveBeenCalledTimes(1);
  });

  it("does nothing on a plain visit to Chat", () => {
    vi.mocked(useLocalSearchParams).mockReturnValue({});
    const push = vi.fn();
    act(() => {
      create(<Tab push={push} />);
    });
    expect(push).not.toHaveBeenCalled();
    expect(router.setParams).not.toHaveBeenCalled();
  });
});
