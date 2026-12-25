import { describe, expect, it } from "vitest";
import type { ChapterRole } from "./chapter-roles";
import {
  holderTakeable,
  memberRoleRows,
  memberRolesAfterTick,
} from "./member-roles";
import type { Reach, TieredRole, TierRow } from "./role-tiers";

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

  it("leaves a held role the viewer may take but not give unlocked", () => {
    expect(
      memberRoleRows({
        roles: ROLES,
        givable: [{ id: "social" }],
        takeable: [{ id: "social" }, { id: "treasurer" }],
        held: ["treasurer", "president"],
      }).map((row) => [row.id, row.held, row.locked]),
    ).toEqual([
      ["president", true, true],
      ["treasurer", true, false],
      ["social", false, false],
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

describe("holderTakeable (#7898 row 1)", () => {
  const tiered = (
    id: string,
    tier_id: string | null,
    extra: Partial<TieredRole> = {},
  ): TieredRole => ({
    id,
    name: id,
    color: null,
    permissions: [],
    is_system: false,
    system_key: null,
    display_order: 0,
    mentionable: true,
    tier_id,
    permission_overrides: {},
    self_assignable: false,
    ...extra,
  });
  const TIERS: TierRow[] = [
    {
      id: "t-pres",
      name: "President",
      position: 1,
      permissions: [],
      mentionable: true,
    },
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
  ];
  const everyone = tiered("everyone", null, {
    is_system: true,
    system_key: "EVERYONE",
  });
  const president = tiered("president", "t-pres", { permissions: ["*"] });
  const vp = tiered("vp", "t-exec");
  const secretary = tiered("secretary", "t-exec");
  const social = tiered("social", "t-chairs");
  const ROLES_T = [everyone, president, vp, secretary, social];
  // An exec (rank 2) who may give roles at their own rank.
  const exec: Reach = {
    wildcard: false,
    known: true,
    rank: 2,
    held: new Set(["roles:manage", "roles:assign_own_level"]),
    userId: "u-viewer",
  };
  const chair = { user_id: "u-chair", role_ids: ["social", "everyone"] };
  const take = (
    over: Partial<Parameters<typeof holderTakeable>[0]> = {},
  ): boolean =>
    holderTakeable({
      writable: true,
      canManage: true,
      reach: exec,
      role: social,
      roles: ROLES_T,
      tiers: TIERS,
      member: chair,
      ...over,
    });

  it("offers Remove on an ordinary role held by a member within reach", () => {
    expect(take()).toBe(true);
    expect(take({ role: secretary })).toBe(true);
  });

  it("never offers it on the Everyone role", () => {
    expect(take({ role: everyone })).toBe(false);
  });

  it("never offers it on a wildcard role, even to a wildcard viewer", () => {
    expect(
      take({
        role: president,
        reach: { ...exec, wildcard: true },
        member: { user_id: "u-pres", role_ids: ["president"] },
      }),
    ).toBe(false);
  });

  it("offers none on a member out of the viewer's reach", () => {
    // The member outranks the viewer: a role at the viewer's own rank is
    // out of reach on them, though it is within reach on a chair.
    const pres = { user_id: "u-pres", role_ids: ["president", "secretary"] };
    expect(take({ role: secretary, member: pres })).toBe(false);
    // A viewer outside the tiers reaches no other member at all.
    expect(take({ reach: { ...exec, rank: Number.POSITIVE_INFINITY } })).toBe(
      false,
    );
  });

  it("offers none when the viewer may not change the role or manage roles, or isn't read yet", () => {
    expect(take({ writable: false })).toBe(false);
    expect(take({ canManage: false })).toBe(false);
    expect(take({ reach: { ...exec, known: false } })).toBe(false);
  });
});
