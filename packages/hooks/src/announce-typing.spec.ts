import { QueryClient } from "@tanstack/react-query";
import { SHARED_CONVERSATIONS_KEY } from "@repo/validation";
import { beforeEach, describe, expect, it, vi } from "vitest";

const emitTyping = vi.hoisted(() => vi.fn());
vi.mock("@repo/chat-core/realtime-manager", () => ({
  chatRealtime: { emitTyping },
}));

import { announceTyping } from "./announce-typing";

describe("announceTyping", () => {
  const queryClient = new QueryClient();

  beforeEach(() => {
    emitTyping.mockClear();
    queryClient.setQueryData(SHARED_CONVERSATIONS_KEY, {
      stopped: null,
      councils: [{ id: "council", channels: [{ id: "presidents" }] }],
    });
  });

  it("tells a chapter's own channel and a thread there", () => {
    announceTyping(queryClient, "general", "me");
    announceTyping(queryClient, "general", "me", "root");
    expect(emitTyping.mock.calls).toEqual([
      ["general", "me", undefined, undefined],
      ["general", "me", undefined, "root"],
    ]);
  });

  it("says nothing between chapters, in the channel or a thread", () => {
    announceTyping(queryClient, "presidents", "me");
    announceTyping(queryClient, "presidents", "me", "root");
    expect(emitTyping).not.toHaveBeenCalled();
  });
});
