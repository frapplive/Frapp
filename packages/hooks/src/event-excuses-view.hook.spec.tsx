import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EVENT_PAGE_WORDS, type EventPageExcuse } from "./event-page";
import {
  useEventExcuseDecisions,
  withdrawMyExcuse,
} from "./event-excuses-view";

/**
 * An event's excuses: the organizer's decision is on its way only until the
 * write settles, and a failed Withdraw says so in a toast.
 */
type Callbacks = { onError?: (error: unknown) => void; onSettled?: () => void };

const row: EventPageExcuse = {
  userId: "u1",
  name: "Sam",
  status: "PENDING",
  meta: "",
  decidable: true,
  mark: null,
};

function decisions() {
  let callbacks: Callbacks = {};
  const mutate = vi.fn((_input: unknown, options: Callbacks) => {
    callbacks = options;
  });
  const toast = vi.fn();
  const { result } = renderHook(() =>
    useEventExcuseDecisions({ mutate } as never, "e1", toast),
  );
  return { result, mutate, toast, callbacks: () => callbacks };
}

describe("useEventExcuseDecisions", () => {
  it("holds the decision while it is on its way", () => {
    const { result, mutate } = decisions();
    act(() => result.current.decide(row, "APPROVED"));
    expect(mutate).toHaveBeenCalledWith(
      { eventId: "e1", userId: "u1", decision: "APPROVED" },
      expect.anything(),
    );
    expect(result.current.busy).toBe(true);
    expect(result.current.pending(row, "APPROVED")).toBe(true);
    expect(result.current.pending(row, "DECLINED")).toBe(false);
  });

  it("lets go of the decision once the write settles", () => {
    const { result, callbacks } = decisions();
    act(() => result.current.decide(row, "DECLINED"));
    act(() => callbacks().onSettled?.());
    expect(result.current.busy).toBe(false);
    expect(result.current.pending(row, "DECLINED")).toBe(false);
  });

  it("says a failed decision in a toast", () => {
    const { result, toast, callbacks } = decisions();
    act(() => result.current.decide(row, "APPROVED"));
    act(() => callbacks().onError?.(new Error("boom")));
    expect(toast).toHaveBeenCalledWith(
      expect.stringContaining(EVENT_PAGE_WORDS.decideFailed),
    );
  });
});

describe("withdrawMyExcuse", () => {
  it("says a failed Withdraw in a toast", () => {
    const toast = vi.fn();
    const mutate = vi.fn((_input: unknown, options: Callbacks) =>
      options.onError?.(new Error("boom")),
    );
    withdrawMyExcuse(
      { mutate, isPending: false } as never,
      "e1",
      toast,
    ).withdraw();
    expect(mutate).toHaveBeenCalledWith({ eventId: "e1" }, expect.anything());
    expect(toast).toHaveBeenCalledWith(
      expect.stringContaining(EVENT_PAGE_WORDS.withdrawFailed),
    );
  });
});
