import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { EVENT_PAGE_WORDS, type EventPageExcuse } from "./event-page";
import {
  useAskExcuse,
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
      "failed",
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
      "failed",
    );
  });
});

describe("useAskExcuse", () => {
  const send = { mutate: vi.fn(), isPending: false } as never;
  const edit = { mutate: vi.fn(), isPending: false } as never;

  it("marks restored when reopened onto typed text, and discard empties it", () => {
    const { result, rerender } = renderHook(
      ({ open, editing }: { open: boolean; editing: string | null }) =>
        useAskExcuse(send, edit, editing, open),
      { initialProps: { open: true, editing: null } },
    );

    expect(result.current.restored).toBe(false);
    act(() => result.current.type("family thing"));
    rerender({ open: false, editing: null });
    rerender({ open: true, editing: null });

    expect(result.current.restored).toBe(true);
    expect(result.current.reason).toBe("family thing");

    act(() => result.current.discard());
    expect(result.current.restored).toBe(false);
    expect(result.current.reason).toBe("");
  });

  it("does not mark restored when reopened empty or on an unchanged edit", () => {
    const { result, rerender } = renderHook(
      ({ open, editing }: { open: boolean; editing: string | null }) =>
        useAskExcuse(send, edit, editing, open),
      { initialProps: { open: true, editing: "Stored reason" } },
    );

    rerender({ open: false, editing: "Stored reason" });
    rerender({ open: true, editing: "Stored reason" });
    expect(result.current.restored).toBe(false);

    act(() => result.current.type("Edited reason"));
    rerender({ open: false, editing: "Stored reason" });
    rerender({ open: true, editing: "Stored reason" });
    expect(result.current.restored).toBe(true);

    act(() => result.current.discard());
    expect(result.current.restored).toBe(false);
    expect(result.current.reason).toBe("Stored reason");
  });
});
