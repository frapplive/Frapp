import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SHARED_CONVERSATIONS_KEY } from "@repo/validation";
import {
  sharedGroupFixture,
  sharedListFixture,
} from "./shared-conversation-fixtures";
import type { SharedConversations } from "./shared-conversations-cache";
import { useNameGroupConversation } from "./use-chat";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

/**
 * "Name the conversation" (#7220): `chat_channels` isn't in Realtime, so the
 * answer is written into this client's channel list, for the header and the
 * list to change without a reload.
 */
const mockPut = vi.fn();

describe("useNameGroupConversation", () => {
  beforeEach(() => mockPut.mockReset());

  it("writes the new name into the channel list", async () => {
    const qc = createTestQueryClient();
    qc.setQueryData(
      ["channels"],
      [
        { id: "g1", name: "group-dm-1", type: "GROUP_DM", unread: 2 },
        { id: "g2", name: "Other", type: "GROUP_DM" },
      ],
    );
    mockPut.mockResolvedValueOnce({
      data: { id: "g1", name: "Formal crew", type: "GROUP_DM" },
      error: undefined,
    });
    const { result } = renderHook(() => useNameGroupConversation(), {
      wrapper: createHookWrapper({ client: { PUT: mockPut }, queryClient: qc }),
    });

    await act(async () => {
      await result.current.mutateAsync({ id: "g1", name: "Formal crew" });
    });

    expect(mockPut).toHaveBeenCalledWith("/v1/channels/{id}/name", {
      params: { path: { id: "g1" } },
      body: { name: "Formal crew" },
    });
    expect(qc.getQueryData(["channels"])).toEqual([
      { id: "g1", name: "Formal crew", type: "GROUP_DM", unread: 2 },
      { id: "g2", name: "Other", type: "GROUP_DM" },
    ]);
  });

  it("writes one between chapters into their list, and none as none", async () => {
    const qc = createTestQueryClient();
    qc.setQueryData(["channels"], []);
    qc.setQueryData(
      SHARED_CONVERSATIONS_KEY,
      sharedListFixture([], { groups: [sharedGroupFixture("g1")] }),
    );
    const { result } = renderHook(() => useNameGroupConversation(), {
      wrapper: createHookWrapper({ client: { PUT: mockPut }, queryClient: qc }),
    });
    for (const name of ["Rush week", null]) {
      mockPut.mockResolvedValueOnce({ data: { id: "g1", name } });
      await act(() => result.current.mutateAsync({ id: "g1", name }));
      expect(
        qc.getQueryData<SharedConversations>(SHARED_CONVERSATIONS_KEY)
          ?.groups[0]?.name,
      ).toBe(name);
    }
    expect(qc.getQueryData(["channels"])).toEqual([]);
  });

  it("sends null to take the name off, and leaves the caches on a refusal", async () => {
    const qc = createTestQueryClient();
    qc.setQueryData(["channels"], [{ id: "g1", name: "Crew" }]);
    mockPut.mockResolvedValueOnce({
      data: undefined,
      error: { statusCode: 403 },
    });
    const { result } = renderHook(() => useNameGroupConversation(), {
      wrapper: createHookWrapper({ client: { PUT: mockPut }, queryClient: qc }),
    });

    await act(async () => {
      await result.current
        .mutateAsync({ id: "g1", name: null })
        .catch(() => undefined);
    });

    expect(mockPut.mock.calls[0]![1].body).toEqual({ name: null });
    expect(qc.getQueryData(["channels"])).toEqual([{ id: "g1", name: "Crew" }]);
  });
});
