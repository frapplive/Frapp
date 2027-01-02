/** @vitest-environment jsdom */
import React, { type ReactNode } from "react";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { cacheFromPage } from "@repo/chat-core/cache";
import { chatMessagesKey, type RawChatMessage } from "@repo/chat-core/types";

/**
 * The open thread is `@repo/hooks/use-message-thread`, tested there. What this
 * app owns is the client it hands it: without one every reply opens without
 * the reactions it already has (#4297), and a new one each render would remake
 * the callbacks that hold it.
 */

const shared = vi.hoisted(() => vi.fn(() => ({ messages: [] })));
vi.mock("@repo/hooks/use-message-thread", () => ({ useMessageThread: shared }));
vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: () => ({ from: () => undefined }),
}));

import { useHeldChannelMessage, useMessageThread } from "./use-message-thread";

describe("useMessageThread", () => {
  it("opens the thread with this app's client, the same one each render", () => {
    const { rerender } = renderHook(() =>
      useMessageThread("c1", "root", "me", true),
    );
    rerender();
    const calls = shared.mock.calls as unknown as unknown[][];
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual([
      "c1",
      "root",
      "me",
      { from: expect.any(Function) },
      true,
    ]);
    expect(calls[1]![3]).toBe(calls[0]![3]);
  });
});

const ROOT = {
  id: "root",
  channel_id: "c1",
  sender_id: "paul",
  kind: "text",
  content: "Who's driving?",
  created_at: "2026-11-10T12:00:00.000Z",
} as RawChatMessage;

describe("useHeldChannelMessage", () => {
  it("reads the channel cache's copy of a message, and follows it", async () => {
    const queryClient = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useHeldChannelMessage("c1", "root"), {
      wrapper,
    });
    expect(result.current).toBeNull();
    act(() => {
      queryClient.setQueryData(
        chatMessagesKey("c1"),
        cacheFromPage([{ ...ROOT, client_message_id: "c-root" }], []),
      );
    });
    expect(result.current?.content).toBe("Who's driving?");
    act(() => {
      queryClient.setQueryData(
        chatMessagesKey("c1"),
        cacheFromPage(
          [{ ...ROOT, client_message_id: "c-root", content: "Edited" }],
          [],
        ),
      );
    });
    expect(result.current?.content).toBe("Edited");
  });
});
