import { describe, expect, it, vi } from "vitest";
import { landInApp } from "./land-in-app";
import { CALENDAR_TASKS_PATH, channelPath, HOME_PATH, TABS } from "./places";

function fakeRouter() {
  return { replace: vi.fn() };
}

describe("landInApp", () => {
  it("opens a page in one replace, with the tabs under it", () => {
    const router = fakeRouter();
    landInApp(router, channelPath("ch-general"));
    expect(router.replace).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith(channelPath("ch-general"), {
      withAnchor: true,
    });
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
