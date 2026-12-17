import { describe, expect, it, vi } from "vitest";
import { landInApp } from "./land-in-app";
import { CALENDAR_TASKS_PATH, channelPath, HOME_PATH, TABS } from "./places";

function fakeRouter() {
  return { replace: vi.fn(), push: vi.fn() };
}

describe("landInApp", () => {
  it("puts Chat home under a page, then pushes the page over it", () => {
    const router = fakeRouter();
    landInApp(router, channelPath("ch-general"));
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
    expect(router.push).toHaveBeenCalledWith(channelPath("ch-general"));
    expect(router.replace.mock.invocationCallOrder[0]).toBeLessThan(
      router.push.mock.invocationCallOrder[0]!,
    );
  });

  it("goes to a tab straight, never pushing it over the tabs", () => {
    const router = fakeRouter();
    landInApp(router, TABS.messages.path);
    expect(router.replace).toHaveBeenCalledWith(TABS.messages.path);
    landInApp(router, CALENDAR_TASKS_PATH);
    expect(router.replace).toHaveBeenCalledWith(CALENDAR_TASKS_PATH);
    expect(router.push).not.toHaveBeenCalled();
  });

  it("is Chat home with no page", () => {
    const router = fakeRouter();
    landInApp(router);
    landInApp(router, null);
    expect(router.replace).toHaveBeenCalledTimes(2);
    expect(router.replace).toHaveBeenCalledWith(HOME_PATH);
    expect(router.push).not.toHaveBeenCalled();
  });
});
