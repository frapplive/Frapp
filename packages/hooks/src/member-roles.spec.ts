import { describe, expect, it } from "vitest";
import type { ChapterRole } from "./chapter-roles";
import { memberRoleRows, memberRolesAfterTick } from "./member-roles";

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

const ROLES = [
  role("everyone", { everyone: true, is_system: true, system_key: "EVERYONE" }),
  role("president", { locked: true }),
  role("treasurer"),
  role("social"),
];

describe("memberRoleRows (#7898 row 1)", () => {
  it("lists what the viewer may set and locks what they hold out of reach", () => {
    expect(
      memberRoleRows({
        roles: ROLES,
        givable: [{ id: "treasurer" }, { id: "social" }],
        held: ["everyone", "president", "social"],
      }).map((row) => [row.id, row.held, row.locked]),
    ).toEqual([
      ["president", true, true],
      ["treasurer", false, false],
      ["social", true, false],
    ]);
  });
});

describe("memberRolesAfterTick", () => {
  it("gives and takes one role, keeping Everyone", () => {
    expect(
      memberRolesAfterTick(["social", "everyone"], "treasurer", true, ROLES),
    ).toEqual(["social", "treasurer", "everyone"]);
    expect(
      memberRolesAfterTick(["social", "everyone"], "social", false, ROLES),
    ).toEqual(["everyone"]);
  });
});
