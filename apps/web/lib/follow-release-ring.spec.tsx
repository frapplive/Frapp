// @vitest-environment jsdom
// @vitest-environment-options { "url": "https://app.frapp.live/chat" }
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const read = vi.hoisted(() => ({
  ring: undefined as string | undefined,
  isError: false,
  dataUpdatedAt: 0,
}));
vi.mock("@repo/hooks", () => ({
  useMyReleaseRing: () => ({
    data: read.ring,
    isError: read.isError,
    dataUpdatedAt: read.dataUpdatedAt,
  }),
}));

import { useFollowReleaseRing } from "./follow-release-ring";
import { requestReleaseRing, servedReleaseRing } from "./ring-cookie";

function open(ring: string | undefined) {
  read.ring = ring;
  read.isError = false;
  const reload = vi.fn();
  const view = renderHook(() => useFollowReleaseRing(reload));
  const answer = (next: string | undefined) => {
    read.ring = next;
    read.isError = false;
    read.dataUpdatedAt += 1;
    view.rerender();
  };
  const fail = () => {
    read.isError = true;
    view.rerender();
  };
  return { reload, answer, fail };
}

describe("following the member's ring (#7339)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    document.cookie = "frapp_ring=; Path=/; Max-Age=0";
  });

  it("reloads a beta member into the beta build once, and not on the next load", () => {
    const first = open(undefined);
    expect(first.reload).not.toHaveBeenCalled();
    first.answer("beta");
    expect(first.reload).toHaveBeenCalledTimes(1);
    expect(servedReleaseRing()).toBe("beta");

    expect(open("beta").reload).not.toHaveBeenCalled();
  });

  it("reloads someone moved to stable back into the released build", () => {
    requestReleaseRing("beta");
    expect(open("stable").reload).toHaveBeenCalledTimes(1);
    expect(servedReleaseRing()).toBe("stable");
    expect(document.cookie).not.toContain("frapp_ring");
  });

  it("leaves a stable member alone", () => {
    expect(open("stable").reload).not.toHaveBeenCalled();
  });

  it("keeps the build it is on when the ring can't be read", () => {
    requestReleaseRing("beta");
    expect(open(undefined).reload).not.toHaveBeenCalled();
    expect(servedReleaseRing()).toBe("beta");
  });

  it("waits for the next open when the ring changes after the first answer", () => {
    const page = open("stable");
    page.answer("beta");
    expect(page.reload).not.toHaveBeenCalled();
    expect(servedReleaseRing()).toBe("stable");
  });

  it("never reloads once the first read failed or came late", () => {
    const failed = open(undefined);
    failed.fail();
    failed.answer("beta");
    expect(failed.reload).not.toHaveBeenCalled();

    vi.useFakeTimers();
    const slow = open(undefined);
    vi.advanceTimersByTime(3_001);
    slow.answer("beta");
    expect(slow.reload).not.toHaveBeenCalled();
    expect(servedReleaseRing()).toBe("stable");
  });

  it("keeps the beta build for two days after each answer, and no longer", () => {
    const set = vi.spyOn(document, "cookie", "set");
    requestReleaseRing("beta");
    const page = open("beta");
    const before = set.mock.calls.length;
    page.answer("beta");
    expect(page.reload).not.toHaveBeenCalled();
    expect(set.mock.calls.length).toBe(before + 1);
    expect(set.mock.lastCall![0]).toContain("Max-Age=172800;");
  });

  it("never reloads a browser that refuses the cookie", () => {
    vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
    expect(open("beta").reload).not.toHaveBeenCalled();
  });
});
