import { describe, expect, it } from "vitest";
import {
  chapterBaseRoleIds,
  leftOutEntries,
  leftOutOf,
  NO_BASE_ROLE_ENTRY,
  readRoleInclusion,
  ROLE_AREAS,
  roleHasInclusionSwitches,
  roleIncludes,
} from "./role-inclusion";

const OFF = {
  included_in_events: false,
  included_in_tasks: false,
  included_in_study_hours: false,
  included_in_points: false,
};
const roles = [
  { id: "new", system_key: "NEW_MEMBER" },
  { id: "actives", system_key: "MEMBER" },
  { id: "grads", system_key: "ALUMNI", ...OFF },
  { id: "abroad", system_key: null, ...OFF, included_in_points: true },
  { id: "treasurer", system_key: "TREASURER" },
  { id: "all", system_key: "EVERYONE", ...OFF },
];

describe("leftOutOf (#8816)", () => {
  it("includes a member whose roles are all on, in every area", () => {
    for (const area of ROLE_AREAS) {
      expect(
        leftOutOf(roles, area, ["actives", "treasurer", "all"]),
      ).toBeNull();
    }
  });

  it("leaves out a holder of a role whose switch is off, whatever else they hold", () => {
    expect(leftOutOf(roles, "events", ["grads", "all"])).toEqual({
      kind: "role",
      roleId: "grads",
    });
    // Off on any held role wins, for a custom role as for Alumni.
    expect(leftOutOf(roles, "tasks", ["actives", "abroad"])).toEqual({
      kind: "role",
      roleId: "abroad",
    });
  });

  it("reads each area's own switch", () => {
    expect(leftOutOf(roles, "points", ["actives", "abroad"])).toBeNull();
    expect(
      leftOutOf(roles, "study_hours", ["actives", "abroad"]),
    ).not.toBeNull();
  });

  it("reads the switch, not the key: Alumni turned on is included", () => {
    const on = roles.map((role) =>
      role.id === "grads" ? { id: "grads", system_key: "ALUMNI" } : role,
    );
    for (const area of ROLE_AREAS) {
      expect(leftOutOf(on, area, ["grads"])).toBeNull();
    }
  });

  it("leaves out a member with no base role, an office alone not counting", () => {
    for (const held of [[], ["all"], ["treasurer", "all"]]) {
      expect(leftOutOf(roles, "events", held)).toEqual({
        kind: "no_base_role",
      });
    }
  });

  it("asks for no base role where the chapter has none", () => {
    expect(leftOutOf([{ id: "treasurer" }], "events", [])).toBeNull();
  });

  it("works in a chapter with no Alumni role", () => {
    const without = roles.filter((role) => role.id !== "grads");
    expect(leftOutOf(without, "events", ["actives"])).toBeNull();
    expect(leftOutOf(without, "events", ["abroad", "new"])).not.toBeNull();
  });

  it("compares ids in any letter case", () => {
    expect(leftOutOf(roles, "events", ["GRADS"])).not.toBeNull();
    expect(leftOutOf(roles, "events", ["ACTIVES"])).toBeNull();
  });
});

describe("roleIncludes", () => {
  it("reads a missing switch as on, and Everyone as always on", () => {
    expect(roleIncludes({}, "events")).toBe(true);
    expect(roleIncludes({ system_key: "EVERYONE", ...OFF }, "events")).toBe(
      true,
    );
  });
});

describe("leftOutEntries", () => {
  it("lists the switched-off roles, then members with no base role", () => {
    expect(leftOutEntries(roles, "events")).toEqual([
      "grads",
      "abroad",
      NO_BASE_ROLE_ENTRY,
    ]);
    expect(leftOutEntries([{ id: "treasurer" }], "events")).toEqual([]);
  });
});

describe("roleHasInclusionSwitches", () => {
  it("is every role but Everyone and the ones members give themselves", () => {
    expect(roleHasInclusionSwitches({ system_key: "ALUMNI" })).toBe(true);
    expect(roleHasInclusionSwitches({ system_key: "MEMBER" })).toBe(true);
    expect(roleHasInclusionSwitches({ system_key: "EVERYONE" })).toBe(false);
    expect(roleHasInclusionSwitches({ self_assignable: true })).toBe(false);
  });
});

it("lists the chapter's base role ids", () => {
  expect(chapterBaseRoleIds(roles)).toEqual(["new", "actives", "grads"]);
});

it("reads a role row's switches, on unless they say false", () => {
  expect(
    readRoleInclusion({ included_in_events: false, included_in_points: null }),
  ).toEqual({
    included_in_events: false,
    included_in_tasks: true,
    included_in_study_hours: true,
    included_in_points: true,
  });
});
