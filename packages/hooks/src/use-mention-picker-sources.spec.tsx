import { renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useMentionPickerSources } from "./use-mention-picker-sources";
import { createHookWrapper, createTestQueryClient } from "./test-utils";

const roster = [
  { user_id: "u1", display_name: "Ann" },
  { user_id: "u2", display_name: "Ben" },
  { user_id: "u3", display_name: "Cal" },
];
const chapterRoles = [
  { role_id: "r1", name: "Officers", mentionable: true, member_count: 2 },
];
const channelRoles = [
  { role_id: "r1", name: "Officers", mentionable: true, member_count: 1 },
];

/** The API: the roster, a channel only Ann and Cal read, and the roles. */
function client(readers: "ok" | "fails" = "ok") {
  return {
    GET: vi.fn(
      async (
        path: string,
        init: { params?: { query?: { channel_id?: string } } },
      ) => {
        if (path === "/v1/members/roster") return { data: roster };
        if (path === "/v1/channels/{id}/members") {
          return readers === "ok"
            ? { data: [{ user_id: "u1" }, { user_id: "u3" }] }
            : { error: { message: "down" } };
        }
        if (path === "/v1/channels/mention-roles") {
          return {
            data: init.params?.query?.channel_id ? channelRoles : chapterRoles,
          };
        }
        throw new Error(`unexpected ${path}`);
      },
    ),
  };
}

function render(channelId: string | null, api = client()) {
  return renderHook(() => useMentionPickerSources(channelId), {
    wrapper: createHookWrapper({
      queryClient: createTestQueryClient(),
      client: api,
      chapterId: "chapter-abc",
    }),
  });
}

describe("useMentionPickerSources (#6783, #6765)", () => {
  it("offers only the members who can read the channel, with its role counts", async () => {
    const api = client();
    const { result } = render("chan-1", api);
    await waitFor(() =>
      expect(result.current.members?.map((m) => m.user_id)).toEqual([
        "u1",
        "u3",
      ]),
    );
    await waitFor(() =>
      expect(result.current.roles?.[0]?.member_count).toBe(1),
    );
    expect(api.GET).toHaveBeenCalledWith("/v1/channels/mention-roles", {
      signal: expect.any(AbortSignal),
      params: { query: { channel_id: "chan-1" } },
    });
  });

  it("offers the whole chapter with no channel", async () => {
    const { result } = render(null);
    await waitFor(() => expect(result.current.members).toHaveLength(3));
    await waitFor(() =>
      expect(result.current.roles?.[0]?.member_count).toBe(2),
    );
  });

  it("falls back to the chapter roster when the readers read fails", async () => {
    const { result } = render("chan-1", client("fails"));
    await waitFor(() => expect(result.current.members).toHaveLength(3));
  });
});
