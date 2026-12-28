// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { chatMessagesKey } from "@repo/chat-core/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePinnedList } from "./use-pinned-list";

const read = vi.hoisted(() => ({ data: [], refetch: vi.fn() }));
vi.mock("./use-chat", () => ({ usePinnedMessages: () => read }));
vi.mock("./use-chat-safety", () => ({
  useBlockedUserIds: () => ({
    status: "ready",
    ids: new Set(),
    unblocked: new Set(),
  }),
}));
vi.mock("./use-chat-row-people", () => ({ useChatRowPeople: () => ({}) }));
vi.mock("./use-members", () => ({
  useMemberDisplayNames: () => ({ chatNameFor: (id: string) => id }),
}));
vi.mock("./use-user", () => ({ useViewerUserId: () => "me" }));

const ORDER = ["a", "b", "c", "gone"];
const held = (...pins: string[]) => ({
  order: ORDER,
  byId: Object.fromEntries(
    ORDER.map((id) => [
      id,
      { id, is_pinned: pins.includes(id), is_deleted: id === "gone" },
    ]),
  ),
});

beforeEach(() => read.refetch.mockClear());

describe("a list of pins while it is open", () => {
  it("is read again when the conversation behind it hears of a pin, and for nothing else", () => {
    const client = new QueryClient();
    const hear = (channelId: string, cache: object) =>
      act(() => client.setQueryData(chatMessagesKey(channelId), cache));
    hear("c1", held("a"));
    renderHook(
      () =>
        usePinnedList({
          channelId: "c1",
          canManage: false,
          isAuditLog: false,
          systemAvatar: () => null,
        }),
      {
        wrapper: ({ children }) => (
          <QueryClientProvider client={client}>{children}</QueryClientProvider>
        ),
      },
    );
    // The read it opens with is enough.
    expect(read.refetch).not.toHaveBeenCalled();
    hear("c1", held("a", "gone"));
    hear("c2", held("b"));
    expect(read.refetch).not.toHaveBeenCalled();
    hear("c1", held("a", "b"));
    expect(read.refetch).toHaveBeenCalledTimes(1);
    hear("c1", held("b"));
    expect(read.refetch).toHaveBeenCalledTimes(2);
  });
});
