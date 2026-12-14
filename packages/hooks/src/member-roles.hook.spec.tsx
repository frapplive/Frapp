import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ChapterRole } from "./chapter-roles";
import { MEMBER_ROLES_WORDS, useMemberRoles } from "./member-roles";
import { createHookWrapper } from "./test-utils";

/**
 * `useMemberRoles` (#7898 row 1) against a stubbed client: a give is one
 * `POST /v1/members/give-role`, a take reads the member again and PATCHes
 * that fresh list less the role, and the list kept for one member never
 * shows on the next.
 */

const role = (id: string, extra: Partial<ChapterRole> = {}): ChapterRole => ({
  id,
  name: id,
  color: null,
  permissions: [],
  is_system: false,
  system_key: null,
  locked: false,
  everyone: false,
  self_assignable: false,
  display_order: 0,
  tier_id: null,
  ...extra,
});

const ROLES = [role("rec"), role("social"), role("treasurer"), role("alumni")];
const MAY = ROLES.map(({ id }) => ({ id }));

function stubClient({
  fresh = [] as string[],
  outcome = "given",
  message = "Given",
} = {}) {
  const GET = vi.fn(async (path: string) => {
    if (path === "/v1/members/by-user/{userId}") {
      return { data: { role_ids: fresh }, error: undefined };
    }
    throw new Error(`unexpected GET ${path}`);
  });
  const POST = vi.fn(async (path: string, init: { body: { member_ids: string[] } }) => {
    if (path === "/v1/members/give-role") {
      return {
        data: {
          results: init.body.member_ids.map((member_id) => ({
            member_id,
            outcome,
            message,
          })),
        },
        error: undefined,
      };
    }
    throw new Error(`unexpected POST ${path}`);
  });
  const PATCH = vi.fn(async () => ({ data: {}, error: undefined }));
  return { GET, POST, PATCH };
}

type Props = { memberId: string; userId: string; held: string[] };

function draw(client: ReturnType<typeof stubClient>, first: Props) {
  const say = { toast: vi.fn(), failedLine: vi.fn(() => "failed") };
  const wrapper = createHookWrapper({ client, chapterId: "ch-1" });
  const hook = renderHook(
    (props: Props) =>
      useMemberRoles({ ...props, roles: ROLES, givable: MAY, say }),
    { wrapper, initialProps: first },
  );
  const held = (roleId: string) =>
    hook.result.current.rows.find((row) => row.id === roleId)?.held;
  const settle = () =>
    waitFor(() => expect(hook.result.current.pending.size).toBe(0));
  return { ...hook, say, held, settle };
}

describe("useMemberRoles (#7898 row 1)", () => {
  it("gives through give-role, one role for one member", async () => {
    const client = stubClient();
    const { result, held, settle } = draw(client, {
      memberId: "m-cole",
      userId: "u-cole",
      held: ["rec"],
    });
    act(() => result.current.toggle("social"));
    // Shown at once, before the server answers.
    expect(held("social")).toBe(true);
    await settle();
    expect(client.POST).toHaveBeenCalledWith("/v1/members/give-role", {
      body: { role_id: "social", member_ids: ["m-cole"] },
    });
    expect(client.PATCH).not.toHaveBeenCalled();
    expect(held("social")).toBe(true);
  });

  it("drops a refused give and says the API's words", async () => {
    const client = stubClient({
      outcome: "refused",
      message: "You can't give Social",
    });
    const { result, held, settle, say } = draw(client, {
      memberId: "m-cole",
      userId: "u-cole",
      held: ["rec"],
    });
    act(() => result.current.toggle("social"));
    await settle();
    expect(held("social")).toBe(false);
    expect(say.toast).toHaveBeenCalledWith("You can't give Social");
    expect(say.toast).not.toHaveBeenCalledWith(MEMBER_ROLES_WORDS.failed);
  });

  it("takes from a fresh read, keeping a role the stale copy lacks", async () => {
    // The screen read rec and social; since then another officer gave
    // treasurer, which only the fresh read knows.
    const client = stubClient({ fresh: ["rec", "social", "treasurer"] });
    const { result, held, settle } = draw(client, {
      memberId: "m-cole",
      userId: "u-cole",
      held: ["rec", "social"],
    });
    act(() => result.current.toggle("rec"));
    expect(held("rec")).toBe(false);
    await settle();
    expect(client.GET).toHaveBeenCalledWith("/v1/members/by-user/{userId}", {
      params: { path: { userId: "u-cole" } },
    });
    expect(client.PATCH).toHaveBeenCalledWith("/v1/members/{id}/roles", {
      params: { path: { id: "m-cole" } },
      body: { role_ids: ["social", "treasurer"] },
    });
    expect(client.POST).not.toHaveBeenCalled();
  });

  it("starts clean for the next member, even one holding the same roles", async () => {
    const client = stubClient();
    const { result, held, settle, rerender } = draw(client, {
      memberId: "m-cole",
      userId: "u-cole",
      held: ["rec"],
    });
    act(() => result.current.toggle("social"));
    await settle();
    // No read has shown the give yet, so Cole's list still keeps it.
    expect(held("social")).toBe(true);
    rerender({ memberId: "m-ava", userId: "u-ava", held: ["rec"] });
    expect(held("social")).toBe(false);
    expect(held("rec")).toBe(true);
  });
});
