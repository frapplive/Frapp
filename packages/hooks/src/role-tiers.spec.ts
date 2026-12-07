import { describe, expect, it } from "vitest";
import {
  addsTiers,
  normalizeTieredRoles,
  reachesOutside,
  reachesTier,
  shownPermissionCount,
  tieredRoleAbilities,
  tieredRoleHues,
  type Reach,
} from "./role-tiers";

describe("shownPermissionCount (#5728)", () => {
  it("counts what the holder's page shows as on: no wildcard, nothing hidden", () => {
    const hidden = (permission: string) => permission === "announcements:post";
    expect(
      shownPermissionCount(
        ["*", "events:create", "announcements:post", "tasks:manage"],
        hidden,
      ),
    ).toBe(2);
  });

  it("counts a repeated string once", () => {
    expect(
      shownPermissionCount(["events:create", "events:create"], () => false),
    ).toBe(1);
  });
});

describe("addsTiers", () => {
  const reach = (extra: Partial<Reach>): Reach => ({
    wildcard: false,
    known: true,
    rank: 1,
    held: new Set<string>(),
    ...extra,
  });
  it("lets a caller with a tier or `*` add one, once their roles are read", () => {
    expect(addsTiers(reach({}))).toBe(true);
    expect(addsTiers(reach({ wildcard: true, rank: 0 }))).toBe(true);
    expect(addsTiers(reach({ known: false }))).toBe(false);
  });
  it("refuses a caller with no tier of their own, as the API does", () => {
    expect(addsTiers(reach({ rank: Number.POSITIVE_INFINITY }))).toBe(false);
  });
});

describe("tieredRoleHues and tieredRoleAbilities (#6744)", () => {
  const roles = normalizeTieredRoles([
    { id: "a", name: "Alpha", display_order: 1, permissions: ["tasks:manage"] },
    {
      id: "e",
      name: "Everyone",
      display_order: 2,
      system_key: "EVERYONE",
      permissions: ["members:view"],
    },
    { id: "b", name: "Beta", display_order: 3, color: "#F2994A" },
    { id: "c", name: "Gamma", display_order: 4, permissions: ["members:view"] },
  ]);

  it("derives a hue for every role but Everyone, none shared", () => {
    const hues = tieredRoleHues(roles, []);
    expect(hues.has("e")).toBe(false);
    expect(hues.get("b")).toBe("#F2994A");
    expect(hues.get("a")).toBe("#5CC8F0");
    expect(hues.get("c")).toBe("#B392F0");
  });

  it("says what a role adds over Everyone", () => {
    const [alpha, , , gamma] = roles;
    expect(tieredRoleAbilities(alpha!, roles)).toBe("Manages tasks");
    expect(tieredRoleAbilities(gamma!, roles)).toBe("No extra permissions");
  });
});

describe("reachesTier and reachesOutside (#5881)", () => {
  const reach = (rank: number, wildcard = false): Reach => ({
    wildcard,
    known: true,
    rank,
    held: new Set(),
  });
  const tier = (position: number) => ({
    id: `t${position}`,
    name: "",
    position,
    permissions: [],
    mentionable: true,
  });

  it("reaches only tiers ranked strictly below the caller's own", () => {
    expect(reachesTier(reach(2), tier(3))).toBe(true);
    expect(reachesTier(reach(2), tier(2))).toBe(false);
    expect(reachesTier(reach(2), tier(1))).toBe(false);
    expect(reachesTier(reach(0, true), tier(1))).toBe(true);
  });

  it("puts a role outside the tiers only for a caller who sits in one", () => {
    expect(reachesOutside(reach(3))).toBe(true);
    expect(reachesOutside(reach(Number.POSITIVE_INFINITY))).toBe(false);
    expect(reachesOutside(reach(Number.POSITIVE_INFINITY, true))).toBe(true);
  });
});
