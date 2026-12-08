import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useNameGroupConversation } from "./use-chat";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

/**
 * "Name the conversation" (#7220): `chat_channels` isn't in Realtime, so the
 * answer is written into this client's own caches, the list and the
 * channel's own read, for the header and the list to change without a
 * reload.
 */
const mockPut = vi.fn();

describe("useNameGroupConversation", () => {
  beforeEach(() => mockPut.mockReset());

  it("writes the new name into the channel list and the channel's own read", async () => {
    const qc = createTestQueryClient();
    qc.setQueryData(
      ["channels"],
      [
        { id: "g1", name: "group-dm-1", type: "GROUP_DM", unread: 2 },
        { id: "g2", name: "Other", type: "GROUP_DM" },
      ],
    );
    qc.setQueryData(["channels", "g1"], { id: "g1", name: "group-dm-1" });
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
    expect(qc.getQueryData(["channels", "g1"])).toEqual({
      id: "g1",
      name: "Formal crew",
    });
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
