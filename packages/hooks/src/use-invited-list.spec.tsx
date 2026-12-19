import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import type { components } from "@repo/api-sdk";
import { useInvitedList } from "./use-invites";
import { useGiveRole } from "./use-members";
import { createHookWrapper } from "./test-utils";

/** #6454 (3D1): the clients for B0's Invited list and bulk give-role. */

type InvitedListDto = components["schemas"]["InvitedListDto"];
type GiveRoleResponseDto = components["schemas"]["GiveRoleResponseDto"];

const WAITING: InvitedListDto["waiting"][number] = {
  id: "inv-1",
  token: "tok-1",
  role: "New Member",
  extra_roles: ["Photographer"],
  email: "rush@example.edu",
  reusable: false,
  status: "pending",
  created_at: "2026-12-01T12:00:00.000Z",
  expires_at: "2026-12-08T12:00:00.000Z",
  invited_by_id: "00000000-0000-4000-8000-000000000001",
  invited_by_name: "An Officer",
  joined_user_id: null,
  joined_name: null,
  joined_at: null,
  use_count: 0,
};

const INVITED: InvitedListDto = {
  waiting: [WAITING],
  recent: [
    {
      ...WAITING,
      id: "inv-2",
      status: "joined",
      joined_user_id: "00000000-0000-4000-8000-000000000002",
      joined_name: "A Member",
      joined_at: "2026-12-02T12:00:00.000Z",
      use_count: 1,
    },
  ],
};

function wrapper(client: unknown, queryClient = new QueryClient()) {
  return createHookWrapper({ client, queryClient, chapterId: "ch-1" });
}

describe("useInvitedList", () => {
  it("reads the Invited list for the active chapter", async () => {
    const GET = vi.fn().mockResolvedValue({ data: INVITED, error: undefined });
    const { result } = renderHook(() => useInvitedList(), {
      wrapper: wrapper({ GET }),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(GET).toHaveBeenCalledWith("/v1/invites/invited", {
      signal: expect.any(AbortSignal),
    });
    // Each row's other roles also read as `extraRoles` (#8315).
    expect(result.current.data).toEqual({
      waiting: INVITED.waiting.map((row) => ({
        ...row,
        extraRoles: row.extra_roles,
      })),
      recent: INVITED.recent.map((row) => ({
        ...row,
        extraRoles: row.extra_roles,
      })),
    });
    expect(result.current.data?.waiting[0]?.extraRoles).toEqual([
      "Photographer",
    ]);
  });

  it("asks nothing when disabled (a viewer who can't invite)", () => {
    const GET = vi.fn();
    const { result } = renderHook(() => useInvitedList({ enabled: false }), {
      wrapper: wrapper({ GET }),
    });
    expect(result.current.fetchStatus).toBe("idle");
    expect(GET).not.toHaveBeenCalled();
  });

  it("is refreshed by any invite write (under the invites prefix)", async () => {
    const queryClient = new QueryClient();
    const GET = vi.fn().mockResolvedValue({ data: INVITED, error: undefined });
    const { result } = renderHook(() => useInvitedList(), {
      wrapper: wrapper({ GET }, queryClient),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    await act(() =>
      queryClient.invalidateQueries({ queryKey: ["invites", "ch-1"] }),
    );
    await waitFor(() => expect(GET).toHaveBeenCalledTimes(2));
  });

  it("surfaces a refusal as an error", async () => {
    const GET = vi
      .fn()
      .mockResolvedValue({ data: undefined, error: { statusCode: 403 } });
    const { result } = renderHook(() => useInvitedList(), {
      wrapper: createHookWrapper({ client: { GET }, chapterId: "ch-1" }),
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe("useGiveRole", () => {
  const ROLE = "00000000-0000-4000-8000-0000000000aa";

  function response(
    outcomes: GiveRoleResponseDto["results"][number]["outcome"][],
  ): GiveRoleResponseDto {
    return {
      results: outcomes.map((outcome, index) => ({
        member_id: `m-${index}`,
        outcome,
        code: outcome === "refused" ? "role.assign_out_of_reach" : null,
        message: outcome === "refused" ? "Out of reach" : null,
      })),
    };
  }

  it("posts the role and members and answers one result per member", async () => {
    const POST = vi.fn().mockResolvedValue({
      data: response(["given", "refused"]),
      error: undefined,
    });
    const { result } = renderHook(() => useGiveRole(), {
      wrapper: wrapper({ POST }),
    });
    let results: unknown;
    await act(async () => {
      results = await result.current.mutateAsync({
        role_id: ROLE,
        member_ids: ["m-0", "m-1"],
      });
    });
    expect(POST).toHaveBeenCalledWith("/v1/members/give-role", {
      body: { role_id: ROLE, member_ids: ["m-0", "m-1"] },
    });
    expect(results).toEqual(response(["given", "refused"]).results);
  });

  it("re-reads both tabs and the viewer's permissions once someone was given it", async () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const POST = vi
      .fn()
      .mockResolvedValue({ data: response(["given"]), error: undefined });
    const { result } = renderHook(() => useGiveRole(), {
      wrapper: wrapper({ POST }, queryClient),
    });
    await act(() =>
      result.current.mutateAsync({ role_id: ROLE, member_ids: ["m-0"] }),
    );
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    expect(keys).toEqual([
      ["members", "ch-1"],
      ["alumni", "ch-1"],
      ["user", "me", "permissions", "ch-1"],
    ]);
  });

  it("re-reads both tabs, but not permissions, when nobody was given it", async () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const POST = vi.fn().mockResolvedValue({
      data: response(["already_held", "refused"]),
      error: undefined,
    });
    const { result } = renderHook(() => useGiveRole(), {
      wrapper: wrapper({ POST }, queryClient),
    });
    await act(() =>
      result.current.mutateAsync({ role_id: ROLE, member_ids: ["m-0", "m-1"] }),
    );
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    expect(keys).toEqual([
      ["members", "ch-1"],
      ["alumni", "ch-1"],
    ]);
  });

  it("re-reads the tabs and the roles when the request is refused whole", async () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const POST = vi.fn().mockResolvedValue({
      data: undefined,
      error: { statusCode: 400, message: "That role is not in this chapter" },
    });
    const { result } = renderHook(() => useGiveRole(), {
      wrapper: wrapper({ POST }, queryClient),
    });
    await act(async () => {
      await result.current
        .mutateAsync({ role_id: ROLE, member_ids: ["m-0"] })
        .catch(() => undefined);
    });
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    expect(keys).toEqual([
      ["members", "ch-1"],
      ["alumni", "ch-1"],
      ["roles", "ch-1"],
    ]);
  });
});
