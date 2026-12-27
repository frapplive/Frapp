import { describe, expect, it } from "vitest";
import {
  foldTierRoles,
  groupsByKind,
  groupsCount,
  overrideFromChoice,
  overrideRow,
  presidencyCandidates,
  roleHolderNames,
  roleHoldersValue,
  rolesOverview,
  switchLockedReason,
} from "./roles-page";
import type { Reach, TieredRole, TierRow } from "./role-tiers";

const role = (
  id: string,
  tier: string | null,
  order: number,
  extra: Partial<TieredRole> = {},
): TieredRole => ({
  id,
  name: id,
  color: null,
  permissions: [],
  is_system: false,
  system_key: null,
  display_order: order,
  mentionable: true,
  tier_id: tier,
  permission_overrides: {},
  self_assignable: false,
  ...extra,
});

const tier = (id: string, position: number): TierRow => ({
  id,
  name: id,
  position,
  permissions: [],
  mentionable: true,
});

const reach = (held: string[], wildcard = false): Reach => ({
  wildcard,
  known: true,
  rank: 1,
  held: new Set(held),
});

/** Roles and permissions' shared readings (3F5, #7447). */
describe("roles page", () => {
  it("groups roles by tier in list order, then outside, then picked by members", () => {
    const overview = rolesOverview(
      [
        role("b", "t1", 2),
        role("a", "t1", 1),
        role("lost", "t-gone", 0),
        role("alum", null, 0),
        role("soccer", null, 1, { self_assignable: true }),
      ],
      [tier("t1", 1)],
    );
    expect(overview.tiers[0]!.roles.map((r) => r.id)).toEqual(["a", "b"]);
    expect(overview.outside.map((r) => r.id)).toEqual(["alum", "lost"]);
    expect(overview.pickable.map((r) => r.id)).toEqual(["soccer"]);
  });

  it("folds a tier past six rows into five and N more", () => {
    expect(foldTierRoles([1, 2, 3, 4, 5, 6], false)).toEqual({
      shown: [1, 2, 3, 4, 5, 6],
      hidden: 0,
    });
    expect(foldTierRoles([1, 2, 3, 4, 5, 6, 7, 8], false)).toEqual({
      shown: [1, 2, 3, 4, 5],
      hidden: 3,
    });
    expect(foldTierRoles([1, 2, 3, 4, 5, 6, 7], true).hidden).toBe(0);
  });

  it("names a role's one holder, else counts them", () => {
    expect(roleHoldersValue(null, [])).toBe("");
    expect(roleHoldersValue(0, [])).toBe("None");
    expect(roleHoldersValue(1, ["Alex Rivera"])).toBe("Alex Rivera");
    expect(roleHoldersValue(38, ["Alex Rivera"])).toBe("38");
  });

  it("lists each role's holders A to Z", () => {
    const names = roleHolderNames([
      { user_id: "u1", display_name: "Sam Ortiz", role_ids: ["r"] },
      { user_id: "u2", display_name: "Alex Rivera", role_ids: ["r", "s"] },
    ]);
    expect(names.get("r")).toEqual(["Alex Rivera", "Sam Ortiz"]);
    expect(names.get("s")).toEqual(["Alex Rivera"]);
  });

  it("offers only the override answers the caller may give", () => {
    const given = overrideRow({
      tierPermissions: ["a"],
      storedOverride: undefined,
      override: null,
      permission: "b",
      canGive: true,
    });
    expect(given).toMatchObject({
      tierHas: false,
      holds: false,
      setApart: false,
      choice: "tier",
      choices: ["tier", "on", "off"],
    });
    const refused = overrideRow({
      tierPermissions: ["a"],
      storedOverride: false,
      override: false,
      permission: "a",
      canGive: false,
    });
    expect(refused.choices).toEqual(["off"]);
    expect(refused.setApart).toBe(true);
    expect(overrideFromChoice("tier")).toBeNull();
    expect(overrideFromChoice("on")).toBe(true);
  });

  it("locks what the caller doesn't hold, never what they switch off", () => {
    expect(switchLockedReason(reach([]), "events:create", false)).toBe(
      "Not in your role",
    );
    expect(switchLockedReason(reach([]), "events:create", true)).toBeNull();
    expect(
      switchLockedReason(reach([], true), "events:create", false),
    ).toBeNull();
  });

  it("lists class years and majors with someone in them; classes stay on Members", () => {
    const groups = [
      { id: "1", kind: "major", member_ids: ["u"] },
      { id: "2", kind: "pledge_class", member_ids: ["u"] },
      { id: "3", kind: "class_year", member_ids: [] },
    ];
    expect(groupsByKind(groups).map((list) => list.heading)).toEqual([
      "Majors",
    ]);
    expect(groupsCount(groups)).toBe(1);
  });

  it("offers the presidency to everyone else, A to Z", () => {
    expect(
      presidencyCandidates(
        [
          { id: "m1", user_id: "me", display_name: "Alex Rivera" },
          { id: "m2", user_id: "u2", display_name: "Sam Ortiz" },
          { id: "m3", user_id: "u3", display_name: "Jordan Lee" },
        ],
        "me",
      ).map((candidate) => candidate.name),
    ).toEqual(["Jordan Lee", "Sam Ortiz"]);
  });
});
