import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RolesPageData } from "./roles-page";
import type { TierRow, TieredRole } from "./role-tiers";
import { useTierView } from "./use-tier-view";

/**
 * A tier, opened: its Delete waits, greyed with its reason, until the tier
 * holds no roles, as the API does.
 */
vi.mock("./use-role-tiers", () => {
  const mutation = () => ({ mutateAsync: vi.fn(), isPending: false });
  return {
    useUpdateRoleTier: mutation,
    useReorderRoleTiers: mutation,
    useDeleteRoleTier: mutation,
  };
});
vi.mock("./use-who-can", () => ({
  useTierPermissionToggle: () => ({
    permissionsOf: () => [],
    toggle: vi.fn(),
    pending: null,
  }),
}));

const tier: TierRow = {
  id: "t1",
  name: "Officers",
  position: 2,
  permissions: [],
  mentionable: true,
};

function role(id: string, tierId: string | null): TieredRole {
  return {
    id,
    name: id,
    color: null,
    permissions: [],
    is_system: false,
    system_key: null,
    display_order: 1,
    mentionable: true,
    tier_id: tierId,
    permission_overrides: {},
    self_assignable: false,
  };
}

function deleteItem(roles: TieredRole[], isOffline = false) {
  const data = {
    roles,
    tiers: [tier],
    canManage: true,
    reach: { wildcard: true, known: true, rank: 0, held: new Set(["*"]) },
    words: { singular: "tier", plural: "tiers" },
  } as unknown as RolesPageData;
  const { result } = renderHook(() =>
    useTierView(data, tier, { isOffline, failed: vi.fn(), onDeleted: vi.fn() }),
  );
  const item = result.current.menu.find(
    (entry) => entry !== "separator" && entry.kind === "delete",
  );
  if (!item || item === "separator") throw new Error("no Delete");
  return item;
}

describe("useTierView's Delete", () => {
  it("is greyed, with its reason, while the tier still holds a role", () => {
    const item = deleteItem([role("r1", "t1"), role("r2", null)]);
    expect(item.disabled).toBe(true);
    expect(item.detail).toBe("Move its roles out first");
  });

  it("is offered once the tier is empty", () => {
    const item = deleteItem([role("r2", null)]);
    expect(item.disabled).toBe(false);
    expect(item.detail).toBeUndefined();
  });

  it("waits while offline", () => {
    expect(deleteItem([], true).disabled).toBe(true);
  });
});
