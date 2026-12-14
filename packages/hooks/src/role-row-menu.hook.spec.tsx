import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RolesPageData } from "./roles-page";
import type { Reach, TierRow, TieredRole } from "./role-tiers";
import type { RolesMenuItem, RolesMoveToItem } from "./roles-view-model";
import { useRoleRowMenus } from "./role-row-menu";

/**
 * A role row's ⋯ (#7900, row 11): Move up, Move down, Move to, then Delete
 * role asked first; only for a role the caller reaches, never for
 * Everyone, and Move to lists only the places the caller reaches.
 */
const writes = vi.hoisted(() => ({
  update: vi.fn(),
  remove: vi.fn(),
  reorder: vi.fn(),
}));
vi.mock("./use-roles", () => ({
  useUpdateRole: () => ({ mutateAsync: writes.update, isPending: false }),
  useDeleteRole: () => ({ mutateAsync: writes.remove, isPending: false }),
  useReorderRoles: () => ({ mutateAsync: writes.reorder, isPending: false }),
}));

const tiers: TierRow[] = [
  {
    id: "t-exec",
    name: "Exec",
    position: 0,
    permissions: [],
    mentionable: true,
  },
  {
    id: "t-chairs",
    name: "Chairs",
    position: 1,
    permissions: [],
    mentionable: true,
  },
  {
    id: "t-new",
    name: "New members",
    position: 2,
    permissions: [],
    mentionable: true,
  },
];

function role(
  id: string,
  tierId: string | null,
  order: number,
  extra: Partial<TieredRole> = {},
): TieredRole {
  return {
    id,
    name: id,
    color: null,
    permissions: [],
    is_system: false,
    system_key: null,
    display_order: order,
    mentionable: true,
    tier_id: tierId,
    permission_overrides: {},
    self_assignable: false,
    ...extra,
  };
}

const roles = [
  role("pres", "t-exec", 0, {
    permissions: ["*"],
    is_system: true,
    system_key: "PRESIDENT",
  }),
  role("vp", "t-exec", 1),
  role("rec", "t-chairs", 0),
  role("soc", "t-chairs", 1),
  role("actives", "t-new", 0, { is_system: true, system_key: "MEMBER" }),
  role("everyone", null, 0, { is_system: true, system_key: "EVERYONE" }),
  role("alumni", null, 1),
  role("biz", null, 2, { self_assignable: true }),
];

const wildcard: Reach = {
  wildcard: true,
  known: true,
  rank: 0,
  held: new Set(["*"]),
};
/** An officer in Exec: reaches Chairs, New members and outside, not Exec. */
const exec: Reach = {
  wildcard: false,
  known: true,
  rank: 0,
  held: new Set(["roles:manage"]),
};

function menus({
  reach = wildcard,
  canManage = true,
  isOffline = false,
}: { reach?: Reach; canManage?: boolean; isOffline?: boolean } = {}) {
  const data = {
    roles,
    tiers,
    canManage,
    reach,
    words: { singular: "tier", plural: "tiers", Singular: "Tier" },
  } as unknown as RolesPageData;
  const failed = vi.fn();
  const hook = renderHook(() => useRoleRowMenus(data, { isOffline, failed }));
  return { hook, failed };
}

const find = (id: string) => roles.find((candidate) => candidate.id === id)!;
const kinds = (items: RolesMenuItem[]) =>
  items.map((item) => (item === "separator" ? "|" : item.kind));
const moveTo = (items: RolesMenuItem[]) =>
  items.find(
    (item): item is RolesMoveToItem =>
      item !== "separator" && item.kind === "moveTo",
  );

describe("useRoleRowMenus", () => {
  beforeEach(() => {
    for (const fn of Object.values(writes)) {
      fn.mockReset();
      fn.mockResolvedValue({});
    }
  });

  it("offers the steps it can make, Move to, then a line and Delete role", () => {
    const { hook } = menus();
    // First in Chairs: no Move up.
    expect(kinds(hook.result.current.menuFor(find("rec")))).toEqual([
      "moveDown",
      "moveTo",
      "|",
      "delete",
    ]);
    expect(kinds(hook.result.current.menuFor(find("soc")))).toEqual([
      "moveUp",
      "moveTo",
      "|",
      "delete",
    ]);
  });

  it("steps a role the way its item says", async () => {
    const { hook } = menus();
    const pick = (id: string, kind: "moveUp" | "moveDown") =>
      hook.result.current
        .menuFor(find(id))
        .find(
          (item): item is Exclude<RolesMenuItem, "separator"> =>
            item !== "separator" && item.kind === kind,
        )!;
    const order = (call: number) =>
      (writes.reorder.mock.calls[call]![0] as { roleIds: string[] }).roleIds;

    // Second in Chairs: Move up puts it above the first.
    await act(async () => {
      (pick("soc", "moveUp") as { onSelect: () => void }).onSelect();
    });
    expect(order(0).indexOf("soc")).toBeLessThan(order(0).indexOf("rec"));

    // First in Chairs: Move down puts it below the second.
    await act(async () => {
      (pick("rec", "moveDown") as { onSelect: () => void }).onSelect();
    });
    expect(order(1).indexOf("rec")).toBeGreaterThan(order(1).indexOf("soc"));
  });

  it("lists every other place, its own left out", () => {
    const { hook } = menus();
    const item = moveTo(hook.result.current.menuFor(find("rec")))!;
    expect(item.choices.map((choice) => choice.label)).toEqual([
      "Exec",
      "New members",
      "Outside the tiers",
    ]);
  });

  it("leaves out a tier the caller can't reach, never greyed", () => {
    const { hook } = menus({ reach: exec });
    const item = moveTo(hook.result.current.menuFor(find("rec")))!;
    expect(item.choices.map((choice) => choice.label)).toEqual([
      "New members",
      "Outside the tiers",
    ]);
  });

  it("moves a role to the place picked", async () => {
    const { hook } = menus();
    const item = moveTo(hook.result.current.menuFor(find("alumni")))!;
    await act(async () => {
      item.choices.find((choice) => choice.label === "Chairs")!.onSelect();
    });
    expect(writes.update).toHaveBeenCalledWith({
      id: "alumni",
      body: { tier_id: "t-chairs" },
    });
  });

  it("says a move that failed", async () => {
    writes.update.mockRejectedValue(new Error("nope"));
    const { hook, failed } = menus();
    const item = moveTo(hook.result.current.menuFor(find("alumni")))!;
    await act(async () => {
      item.choices[0]!.onSelect();
    });
    expect(failed).toHaveBeenCalledWith(
      "Couldn't move alumni",
      expect.any(Error),
    );
  });

  it("keeps Actives in its tier and Non-chapter business outside", () => {
    const { hook } = menus();
    expect(
      moveTo(hook.result.current.menuFor(find("actives"))),
    ).toBeUndefined();
    expect(moveTo(hook.result.current.menuFor(find("biz")))).toBeUndefined();
  });

  it("can't delete a system role", () => {
    const { hook } = menus();
    expect(kinds(hook.result.current.menuFor(find("actives")))).not.toContain(
      "delete",
    );
  });

  it("draws no menu on Everyone, on a role out of reach, or without roles:manage", () => {
    expect(menus().hook.result.current.menuFor(find("everyone"))).toEqual([]);
    expect(menus().hook.result.current.menuFor(find("pres"))).toEqual([]);
    expect(
      menus({ reach: exec }).hook.result.current.menuFor(find("vp")),
    ).toEqual([]);
    expect(
      menus({ canManage: false }).hook.result.current.menuFor(find("rec")),
    ).toEqual([]);
  });

  it("asks before it deletes, then deletes", async () => {
    const { hook } = menus();
    const remove = hook.result.current
      .menuFor(find("soc"))
      .find((item) => item !== "separator" && item.kind === "delete");
    if (!remove || remove === "separator" || remove.kind === "moveTo") {
      throw new Error("no Delete");
    }
    act(() => remove.onSelect());
    expect(writes.remove).not.toHaveBeenCalled();
    expect(hook.result.current.deleting?.id).toBe("soc");
    expect(hook.result.current.confirmWords.title).toMatch(/soc/);
    await act(async () => hook.result.current.remove());
    expect(writes.remove).toHaveBeenCalledWith("soc");
    expect(hook.result.current.deleting).toBeNull();
  });

  it("holds every row while offline", () => {
    const items = menus({ isOffline: true }).hook.result.current.menuFor(
      find("soc"),
    );
    for (const item of items) {
      if (item !== "separator") expect(item.disabled).toBe(true);
    }
  });
});
