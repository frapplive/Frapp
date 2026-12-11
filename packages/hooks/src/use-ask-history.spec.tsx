/** @vitest-environment jsdom */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createFrappClient } from "@repo/api-sdk";
import { groupAskHistory, useOpenAskConversation } from "./use-ask-history";
import { FrappClientProvider } from "./use-frapp-client";

describe("groupAskHistory (#7369)", () => {
  // Friday, December 11, 10 AM, local.
  const NOW = new Date(2026, 11, 11, 10, 0);
  const at = (month: number, day: number, hour: number, minute = 0) => ({
    last_opened_at: new Date(2026, month, day, hour, minute).toISOString(),
  });

  it("groups by the member's day: Today, Yesterday, a weekday, then the date", () => {
    const days = groupAskHistory(
      [
        at(11, 11, 0, 1), // just after midnight today
        at(11, 10, 23, 59), // a minute before midnight
        at(11, 5, 12), // Saturday, within the week
        at(11, 4, 12), // a week back: the date
        at(10, 18, 22),
      ],
      NOW,
    );
    expect(days.map((day) => day.label)).toEqual([
      "Today",
      "Yesterday",
      "Saturday",
      "Friday, December 4",
      "Wednesday, November 18",
    ]);
  });

  it("keeps rows of one day together, in their order", () => {
    const days = groupAskHistory(
      [
        { id: "a", ...at(11, 11, 9) },
        { id: "b", ...at(11, 11, 8) },
      ],
      NOW,
    );
    expect(days).toHaveLength(1);
    expect(days[0]!.rows.map((row) => row.id)).toEqual(["a", "b"]);
  });
});

describe("useOpenAskConversation (#7369)", () => {
  const wrapper = (GET: unknown) => {
    const queryClient = new QueryClient();
    const Wrapper = ({ children }: { children: React.ReactNode }) => (
      <FrappClientProvider
        client={{ GET } as unknown as ReturnType<typeof createFrappClient>}
        chapterId="chapter-1"
      >
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </FrappClientProvider>
    );
    Wrapper.displayName = "OpenWrapper";
    return Wrapper;
  };

  it("hands the read chat over", async () => {
    const chat = { id: "c1", turns: [] };
    const GET = vi.fn().mockResolvedValue({ data: chat, error: undefined });
    const onOpened = vi.fn();
    const { result } = renderHook(() => useOpenAskConversation(onOpened), {
      wrapper: wrapper(GET),
    });
    await act(() => result.current.start("c1"));
    expect(onOpened).toHaveBeenCalledWith(chat);
    expect(result.current.opening).toBeNull();
  });

  it("says a chat deleted elsewhere is gone, and another failure is not", async () => {
    const GET = vi
      .fn()
      .mockResolvedValueOnce({
        data: undefined,
        error: { statusCode: 404, code: "ai.ask.conversation.not_found" },
      })
      .mockResolvedValueOnce({ data: undefined, error: { statusCode: 500 } });
    const onOpened = vi.fn();
    const { result } = renderHook(() => useOpenAskConversation(onOpened), {
      wrapper: wrapper(GET),
    });
    await act(() => result.current.start("c1"));
    expect(result.current.failure).toEqual({ id: "c1", gone: true });
    await act(() => result.current.start("c1"));
    expect(result.current.failure).toEqual({ id: "c1", gone: false });
    expect(onOpened).not.toHaveBeenCalled();
  });

  it("drops a read the member moved on from, and lets only the latest press open", async () => {
    let finish: (value: unknown) => void = () => undefined;
    const GET = vi
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
      .mockResolvedValueOnce({ data: { id: "c2" }, error: undefined });
    const onOpened = vi.fn();
    const { result, unmount } = renderHook(
      () => useOpenAskConversation(onOpened),
      { wrapper: wrapper(GET) },
    );
    let first: Promise<void> = Promise.resolve();
    act(() => {
      first = result.current.start("c1");
    });
    await act(() => result.current.start("c2"));
    finish({ data: { id: "c1" }, error: undefined });
    await act(() => first);
    expect(onOpened.mock.calls.map((call) => call[0].id)).toEqual(["c2"]);

    // Leaving the screen (compose, Back) drops a read still in flight.
    GET.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    act(() => {
      first = result.current.start("c3");
    });
    unmount();
    finish({ data: { id: "c3" }, error: undefined });
    await first;
    expect(onOpened).toHaveBeenCalledTimes(1);
  });
});
