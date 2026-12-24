/** Whether what is for everyone includes the viewer, by their own roles (#8816). */
import { renderHook } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { createHookWrapper } from "./test-utils";
import { useIncludesMe } from "./use-my-roles";
import { myPermissionsQueryKey } from "./use-user";
import { useRoles } from "./use-roles";

const ROLES = [
  { id: "r-everyone", name: "Everyone", system_key: "EVERYONE" },
  { id: "r-active", name: "Active", system_key: "MEMBER" },
  {
    id: "r-coop",
    name: "On co-op",
    system_key: null,
    included_in_study_hours: false,
  },
];

function viewer(input: {
  roles?: unknown;
  held?: string[];
  grants?: string[];
}) {
  const queryClient = new QueryClient();
  const get = vi.fn(async (path: string) => ({
    data: path === "/v1/roles" ? input.roles : undefined,
    error: undefined,
  }));
  const wrapper = createHookWrapper({
    client: { GET: get },
    queryClient,
    chapterId: "ch-1",
  });
  queryClient.setQueryData(myPermissionsQueryKey("ch-1"), {
    permissions: input.grants ?? ["members:view"],
  });
  if (input.held) {
    queryClient.setQueryData(
      ["chapters", "accessible"],
      [
        { chapter_id: "ch-2", role_ids: ["r-coop"] },
        { chapter_id: "ch-1", role_ids: input.held },
      ],
    );
  }
  return { wrapper, get };
}

describe("useIncludesMe (#8816)", () => {
  it.each([
    ["an active", ["r-active"], true],
    ["an active whose other role is off", ["r-active", "r-coop"], false],
  ])(
    "answers for %s, from this chapter's roles",
    async (_who, held, answer) => {
      const { wrapper } = viewer({ roles: ROLES, held });
      const { result } = renderHook(
        () => ({ mine: useIncludesMe("study_hours"), roles: useRoles() }),
        { wrapper },
      );
      await vi.waitFor(() => expect(result.current.roles.data).toBeDefined());
      expect(result.current.mine).toBe(answer);
    },
  );

  it("asks each area's own switch", async () => {
    const { wrapper } = viewer({ roles: ROLES, held: ["r-active", "r-coop"] });
    const { result } = renderHook(
      () => ({ mine: useIncludesMe("points"), roles: useRoles() }),
      { wrapper },
    );
    await vi.waitFor(() => expect(result.current.roles.data).toBeDefined());
    expect(result.current.mine).toBe(true);
  });

  it("counts them in, and reads no roles list, for someone who may not list roles", () => {
    const { wrapper, get } = viewer({ held: ["r-coop"], grants: [] });
    const { result } = renderHook(() => useIncludesMe("study_hours"), {
      wrapper,
    });
    expect(result.current).toBe(true);
    expect(get).not.toHaveBeenCalledWith("/v1/roles", expect.anything());
  });
});
