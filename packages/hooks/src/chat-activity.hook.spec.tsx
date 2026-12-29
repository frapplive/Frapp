/**
 * `useChatActivityHandler` itself, as both clients mount it: the callback it
 * returns reaches a live handler, stamps through the app's API client only for
 * the claimed channel in the foreground, and goes quiet once unmounted (#3698).
 * The rules it applies are `chat-activity.spec.ts`'s.
 */
import { act, renderHook } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  CHAT_ACTIVITY_COALESCE_MS,
  claimViewedChannel,
  flushChatReadStamps,
  useChatActivityHandler,
} from "./chat-activity";
import { CHANNEL_UNREAD_COUNTS_KEY } from "./use-chat";
import { isChatFeedUp, resetChatFeed } from "./chat-feed";
import { createHookWrapper } from "./test-utils";

const VIEWER = "viewer-1";
const OTHER = "member-2";

describe("useChatActivityHandler (#3698)", () => {
  let queryClient: QueryClient;
  let post: ReturnType<typeof vi.fn>;
  let foreground: boolean;
  let closed: boolean;
  let release: (() => void) | null;

  beforeEach(() => {
    vi.useFakeTimers();
    queryClient = new QueryClient();
    post = vi.fn(async () => ({ data: {}, error: undefined }));
    foreground = true;
    closed = false;
    release = null;
  });

  afterEach(() => {
    release?.();
    vi.useRealTimers();
    queryClient.clear();
    resetChatFeed();
  });

  function render() {
    const wrapper = createHookWrapper({ client: { POST: post }, queryClient });
    return renderHook(
      () =>
        useChatActivityHandler(
          VIEWER,
          () => foreground,
          () => closed,
        ),
      { wrapper },
    );
  }

  test("a message in the claimed thread, in the foreground, stamps it read on the app's client", async () => {
    release = claimViewedChannel("c1");
    const { result } = render();

    act(() =>
      result.current({ type: "message", channelId: "c1", senderId: OTHER }),
    );
    await act(() => vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS));

    expect(post).toHaveBeenCalledWith("/v1/channels/{id}/read", {
      params: { path: { id: "c1" } },
    });
  });

  test("a message in a thread only passed through stamps nothing (#8804)", async () => {
    release = claimViewedChannel("c1", { settled: false });
    const { result } = render();
    act(() => {
      result.current({ type: "message", channelId: "c1", senderId: OTHER });
      result.current({ type: "resync" });
    });
    await act(() => vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS));
    expect(post).not.toHaveBeenCalled();
  });

  test("hears the feed's last drop after the shell unmounted (#8804)", () => {
    const { result, unmount } = render();
    act(() => result.current({ type: "joined" }));
    expect(isChatFeedUp()).toBe(true);
    unmount();
    result.current({ type: "dropped" });
    expect(isChatFeedUp()).toBe(false);
  });

  test("in the background, the claimed thread is not stamped; the counts are re-read", async () => {
    release = claimViewedChannel("c1");
    foreground = false;
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = render();

    act(() =>
      result.current({ type: "message", channelId: "c1", senderId: OTHER }),
    );
    await act(() => vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS));

    expect(post).not.toHaveBeenCalled();
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      exact: true,
    });
  });

  test("while the phone's app is closed, nothing is read until its return", async () => {
    foreground = false;
    closed = true;
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = render();

    act(() => {
      result.current({ type: "joined" });
      result.current({ type: "message", channelId: "c1", senderId: OTHER });
      result.current({ type: "resync" });
    });
    await act(() => vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS));
    expect(invalidate).not.toHaveBeenCalled();
    // The feed itself is still heard.
    expect(isChatFeedUp()).toBe(true);

    foreground = true;
    closed = false;
    act(() => result.current({ type: "resync" }));
    await act(() => vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS));
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: CHANNEL_UNREAD_COUNTS_KEY,
      exact: true,
    });
  });

  test("a resync in the foreground re-stamps the claimed thread", async () => {
    release = claimViewedChannel("c1");
    const { result } = render();

    act(() => result.current({ type: "resync" }));
    await act(() => vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS));

    expect(post).toHaveBeenCalledWith("/v1/channels/{id}/read", {
      params: { path: { id: "c1" } },
    });
  });

  test("flushChatReadStamps sends the stamp the throttle holds, as the tab hides (#5937)", async () => {
    release = claimViewedChannel("c1");
    const { result, unmount } = render();
    const message = {
      type: "message",
      channelId: "c1",
      senderId: OTHER,
    } as const;

    act(() => result.current(message));
    await act(() => vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS));
    act(() => result.current(message));
    await act(() => vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS));
    expect(post).toHaveBeenCalledTimes(1);

    foreground = false;
    act(() => flushChatReadStamps());
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(post).toHaveBeenCalledTimes(2);

    // Unmounted, it is no longer reached.
    unmount();
    flushChatReadStamps();
    await vi.advanceTimersByTimeAsync(0);
    expect(post).toHaveBeenCalledTimes(2);
  });

  test("keeps one identity across renders, and does nothing once unmounted", async () => {
    release = claimViewedChannel("c1");
    const { result, rerender, unmount } = render();
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);

    unmount();
    first({ type: "message", channelId: "c1", senderId: OTHER });
    await vi.advanceTimersByTimeAsync(CHAT_ACTIVITY_COALESCE_MS * 4);
    expect(post).not.toHaveBeenCalled();
  });
});
