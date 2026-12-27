import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { take } = vi.hoisted(() => ({ take: vi.fn() }));
vi.mock("./member-roles", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTakeRole: () => ({ take, pending: false }),
}));

import type { TieredRole } from "./role-tiers";
import type { RolesPageData } from "./roles-page";
import { useRoleHolders } from "./use-role-holders";

const social = {
  id: "social",
  name: "Social",
  color: null,
  permissions: [],
  is_system: false,
  system_key: null,
  display_order: 0,
  mentionable: true,
  tier_id: "t-chairs",
  permission_overrides: {},
  self_assignable: false,
} as TieredRole;
const treasurer = { ...social, id: "treasurer", name: "Treasurer" };

const member = (name: string, role_ids: string[] | null) => ({
  id: `m-${name.toLowerCase()}`,
  user_id: `u-${name.toLowerCase()}`,
  display_name: name,
  role_ids,
});

/** An exec looking at a chair's role, which three members hold. */
const data = {
  roles: [social, treasurer],
  tiers: [
    {
      id: "t-exec",
      name: "Exec",
      position: 2,
      permissions: [],
      mentionable: true,
    },
    {
      id: "t-chairs",
      name: "Chairs",
      position: 3,
      permissions: [],
      mentionable: true,
    },
  ],
  reach: {
    wildcard: false,
    known: true,
    rank: 2,
    held: new Set(["roles:manage", "roles:assign_own_level"]),
    userId: "u-viewer",
  },
  canManage: true,
  memberCounts: new Map([
    ["social", 2],
    ["treasurer", 2],
  ]),
  holders: new Map(),
  rolesQuery: { data: [social, treasurer] },
  membersQuery: {
    data: [
      member("Sam", ["social"]),
      member("Alex", ["treasurer", "social"]),
      member("Kit", ["treasurer"]),
      member("Lee", null),
    ],
  },
} as unknown as RolesPageData;

const toast = vi.fn();
const failed = vi.fn();
const draw = (writable = true, over = data, role = social) =>
  renderHook(() => useRoleHolders(over, role, { writable, failed, toast }))
    .result;

/** An opened role's Members list, on web and the phone (#7898 row 1). */
describe("useRoleHolders", () => {
  beforeEach(() => vi.clearAllMocks());

  it("lists who holds the role, A to Z, each with Remove", () => {
    const rows = draw().current.list;
    expect(rows.map((row) => [row.userId, row.name, row.removeLabel])).toEqual([
      ["u-alex", "Alex", "Remove Alex from Social"],
      ["u-sam", "Sam", "Remove Sam from Social"],
    ]);
    expect(rows.every((row) => row.take !== null && !row.taking)).toBe(true);
  });

  it("says who holds it: how many, the one by name, or everyone", () => {
    expect(draw().current.value).toBe("2");
    expect(draw(true, data, treasurer).current.value).toBe("2");
    const everyone = { ...social, system_key: "EVERYONE" };
    expect(draw(true, data, everyone).current).toEqual({
      value: "Everyone",
      list: [],
    });
  });

  it("offers no Remove on a role the viewer may not change", () => {
    expect(draw(false).current.list.map((row) => row.take)).toEqual([
      null,
      null,
    ]);
  });

  it("offers no Remove on a holder who outranks the viewer", () => {
    // The role sits at the viewer's own rank, and Alex above it.
    const exec = { ...social, tier_id: "t-exec" };
    const president = { ...social, id: "president", tier_id: "t-top" };
    const over = {
      ...data,
      roles: [exec, treasurer, president],
      tiers: [{ ...data.tiers[0]!, id: "t-top", position: 1 }, ...data.tiers],
      membersQuery: {
        data: [
          member("Sam", ["social"]),
          member("Alex", ["social", "president"]),
        ],
      },
    } as unknown as RolesPageData;
    expect(
      draw(true, over, exec).current.list.map((row) => [
        row.name,
        row.take !== null,
      ]),
    ).toEqual([
      ["Alex", false],
      ["Sam", true],
    ]);
  });

  it("holds each row on its own when two are taken at once", async () => {
    const land: (() => void)[] = [];
    take.mockImplementation(
      () => new Promise<void>((resolve) => land.push(resolve)),
    );
    const result = draw();
    act(() => result.current.list[0]!.take!());
    act(() => result.current.list[1]!.take!());
    expect(result.current.list.map((row) => row.taking)).toEqual([true, true]);
    await act(async () => land[0]!());
    expect(result.current.list.map((row) => row.taking)).toEqual([false, true]);
  });

  it("takes the role once, holds that row meanwhile, then says so", async () => {
    let land = () => {};
    take.mockReturnValue(new Promise<void>((resolve) => (land = resolve)));
    const result = draw();
    act(() => result.current.list[0]!.take!());
    act(() => result.current.list[0]!.take!());
    expect(take).toHaveBeenCalledTimes(1);
    expect(take).toHaveBeenCalledWith({
      memberId: "m-alex",
      userId: "u-alex",
      roleId: "social",
      roles: [
        expect.objectContaining({ id: "social" }),
        expect.objectContaining({ id: "treasurer" }),
      ],
    });
    expect(result.current.list.map((row) => row.taking)).toEqual([true, false]);
    expect(toast).not.toHaveBeenCalled();
    await act(async () => land());
    expect(toast).toHaveBeenCalledWith({
      line: "Alex no longer holds Social",
      track: "roles-role: removed",
    });
    expect(failed).not.toHaveBeenCalled();
    expect(result.current.list[0]!.taking).toBe(false);
  });

  it("says a refusal, and lets it be tried again", async () => {
    const refusal = { statusCode: 403, message: "Not yours to take" };
    take.mockRejectedValue(refusal);
    const result = draw();
    await act(async () => result.current.list[1]!.take!());
    expect(failed).toHaveBeenCalledWith("Couldn't change their roles", refusal);
    expect(toast).not.toHaveBeenCalled();
    expect(result.current.list[1]!.taking).toBe(false);
  });
});
