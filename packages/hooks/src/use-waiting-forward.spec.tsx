/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ForwardTarget } from "@repo/chat-core/forward";
import {
  stageForward,
  receiveStagedForward,
} from "@repo/chat-core/staged-forward";
import { FORWARD_UNAVAILABLE_BODY } from "./forward-destinations";
import { useWaitingForward } from "./use-waiting-forward";

const setTarget = vi.fn();
const errorToast = vi.fn();

const forward = (over: Partial<ForwardTarget> = {}): ForwardTarget => ({
  messageId: "m1",
  preview: {
    message_id: "m1",
    channel_id: "c7",
    sender_id: "u2",
    author_name: null,
    content: "Bring the tent",
    gif: null,
    attachment_count: 0,
    created_at: "2027-01-05T17:00:00.000Z",
    deleted: false,
    sender_blocked: false,
  },
  hidden: null,
  ...over,
});
const WAITING = {
  kind: "forward",
  messageId: "m1",
  name: "Maya Kim",
  text: "Bring the tent",
};

type Over = Partial<Parameters<typeof useWaitingForward>[0]>;
const open = (first: Over = {}) =>
  renderHook(
    (over: Over) =>
      useWaitingForward({
        channelId: "c1",
        canWait: true,
        inFront: true,
        nameFor: (id) => (id === "u2" ? "Maya Kim" : null),
        setTarget,
        errorToast,
        ...over,
      }),
    { initialProps: first },
  );

beforeEach(() => {
  vi.clearAllMocks();
  // Nothing left staged by the test before.
  receiveStagedForward("none", () => {})();
});

describe("a forward waiting in this conversation (#6524, #7028)", () => {
  it("takes the one staged for it, once, named and in one line", () => {
    stageForward("c1", forward());
    const { rerender } = open();
    expect(setTarget).toHaveBeenCalledExactlyOnceWith(WAITING);
    rerender({});
    expect(setTarget).toHaveBeenCalledTimes(1);
  });

  it("puts one picked for here in the box at once", () => {
    const { result } = open();
    act(() => result.current(forward()));
    expect(setTarget).toHaveBeenCalledExactlyOnceWith(WAITING);
  });

  it("takes one sent to it while it is on screen", () => {
    open();
    act(() => stageForward("c1", forward()));
    expect(setTarget).toHaveBeenCalledExactlyOnceWith(WAITING);
  });

  it("waits for the screen to come to the front", () => {
    stageForward("c1", forward());
    const { rerender } = open({ inFront: false });
    expect(setTarget).not.toHaveBeenCalled();
    rerender({ inFront: true });
    expect(setTarget).toHaveBeenCalledExactlyOnceWith(WAITING);
  });

  it("lets go of one staged for another conversation", () => {
    stageForward("c2", forward());
    open();
    expect(setTarget).not.toHaveBeenCalled();
    const box = vi.fn();
    receiveStagedForward("c2", box)();
    expect(box).not.toHaveBeenCalled();
  });

  it("says so where there is no composer to wait in, by what is true as it arrives", () => {
    const { result, rerender } = open();
    rerender({ canWait: false });
    act(() => result.current(forward()));
    expect(setTarget).not.toHaveBeenCalled();
    expect(errorToast).toHaveBeenCalledExactlyOnceWith({
      line: FORWARD_UNAVAILABLE_BODY,
    });
  });

  it("doesn't name the author of a copy the block list hides", () => {
    const { result } = open();
    act(() => result.current(forward({ hidden: "Message hidden" })));
    expect(setTarget).toHaveBeenCalledExactlyOnceWith({
      ...WAITING,
      name: null,
      text: "Message hidden",
    });
  });
});
