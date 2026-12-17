import { act, create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  claimLaunchJump,
  resetChatLaunchForTests,
} from "@/lib/chat/last-channel";
import { landInApp, landingThenPath, useLandingThen } from "./land-in-app";
import { CALENDAR_TASKS_PATH, channelPath, HOME_PATH, TABS } from "./places";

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
    landInApp(router, TABS.messages.path);
    expect(router.replace).toHaveBeenLastCalledWith(TABS.messages.path);
    landInApp(router, CALENDAR_TASKS_PATH);
    expect(router.replace).toHaveBeenLastCalledWith(CALENDAR_TASKS_PATH);
  });

  it("is Chat home with no page", () => {
    const router = fakeRouter();
    landInApp(router);
    landInApp(router, null);
    expect(router.replace).toHaveBeenCalledTimes(2);
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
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
    for (const then of ["https://elsewhere.example/x", "//elsewhere.example"]) {
      vi.mocked(useLocalSearchParams).mockReturnValue({ then });
      const push = vi.fn();
      act(() => {
        create(<Tab push={push} />);
      });
      expect(push).not.toHaveBeenCalled();
      expect(router.setParams).toHaveBeenCalledWith({ then: undefined });
    }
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
