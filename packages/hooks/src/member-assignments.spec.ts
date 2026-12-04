import { describe, expect, it } from "vitest";
import {
  ASSIGN_CAPTIONS,
  CHIP_PREVIEW_COUNT,
  cutChips,
  memberAboutChips,
  memberAssignmentSections,
  matchesRoleFilter,
  memberRoleChips,
  NO_BASE_ROLE_FILTER,
  needsBaseRole,
  permissionNotHeldCaption,
} from "./member-assignments";
import {
  callerReach,
  type Reach,
  type TierRow,
  type TieredRole,
} from "./role-tiers";

function role(
  id: string,
  name: string,
  tier_id: string | null,
  extra: Partial<TieredRole> = {},
): TieredRole {
  return {
    id,
    name,
    color: null,
    permissions: [],
    is_system: false,
    system_key: null,
    display_order: 1,
    mentionable: true,
    tier_id,
    permission_overrides: {},
    self_assignable: false,
    ...extra,
  };
}

const TIERS: TierRow[] = [
  {
    id: "t-exec",
    name: "Exec board",
    position: 1,
    permissions: [],
    mentionable: true,
  },
  {
    id: "t-chairs",
    name: "Chairs",
    position: 2,
    permissions: [],
    mentionable: true,
  },
];

const ROLES: TieredRole[] = [
  role("r-pres", "President", "t-exec", {
    permissions: ["*"],
    display_order: 0,
  }),
  role("r-vp", "Vice President", "t-exec"),
  role("r-rush", "Rush Chair", "t-chairs"),
  role("r-everyone", "Everyone", "t-chairs", {
    system_key: "EVERYONE",
    is_system: true,
  }),
  role("r-past", "Past Cor Sec", null),
];

/** A Vice President: in the top tier, so they reach the chairs only. */
const VP_REACH: Reach = {
  wildcard: false,
  known: true,
  rank: 1,
  held: new Set(["roles:manage"]),
};

function sections(
  overrides: Partial<Parameters<typeof memberAssignmentSections>[0]> = {},
) {
  return memberAssignmentSections({
    roles: ROLES,
    tiers: TIERS,
    reach: VP_REACH,
    canManageRoles: true,
    heldRoleIds: ["r-rush"],
    userId: "u1",
    ...overrides,
  });
}

describe("base roles (2026-11-21)", () => {
  const withBase = [
    ...ROLES,
    role("r-alumni", "Grads", null, { system_key: "ALUMNI", is_system: true }),
    role("r-actives", "Brothers", "t-chairs", {
      system_key: "MEMBER",
      is_system: true,
    }),
    role("r-new", "New Member", "t-chairs", {
      system_key: "NEW_MEMBER",
      is_system: true,
    }),
  ];

  it("opens on the base roles, in their one order, as radios", () => {
    const [base, ...rest] = sections({ roles: withBase });
    expect(base?.title).toBe("Base role");
    expect(base?.rows.map((r) => [r.name, r.exclusive])).toEqual([
      ["New Member", true],
      ["Brothers", true],
      ["Grads", true],
    ]);
    // Not listed twice.
    expect(rest.flatMap((s) => s.rows.map((r) => r.id))).not.toContain(
      "r-actives",
    );
  });

  it("disables a base role whose pick would take away one ranked at or above the viewer (#5730)", () => {
    // Picking a base role takes the member's other one away, which the API
    // rank-checks too. Grads sits in the top tier here, so the member is the
    // VP's peer, reachable since #5843, but the VP can't take Grads away.
    const highGrads = withBase.map((r) =>
      r.id === "r-alumni" ? { ...r, tier_id: "t-exec" } : r,
    );
    const rows = sections({ roles: highGrads, heldRoleIds: ["r-alumni"] })[0]!
      .rows;
    expect(rows.find((r) => r.name === "New Member")?.disabledReason).toBe(
      ASSIGN_CAPTIONS.takesAwayAbove,
    );
    // The member's own base role stays as it is.
    expect(rows.find((r) => r.name === "Grads")?.disabledReason).toBe(
      ASSIGN_CAPTIONS.ranksAbove,
    );
    // A member ranked above the viewer (#5903): New Member sits at the
    // chair's own rank, so it isn't theirs to give there, and the pick would
    // take Grads, ranked above them, away.
    const above = sections({
      roles: highGrads,
      heldRoleIds: ["r-alumni"],
      reach: { ...VP_REACH, rank: 2 },
    })[0]!.rows;
    expect(above.find((r) => r.name === "New Member")?.disabledReason).toBe(
      ASSIGN_CAPTIONS.ranksAbove,
    );
    // A member holding a reachable base role: the pick is open.
    const open = sections({ roles: withBase, heldRoleIds: ["r-actives"] })[0]!
      .rows;
    expect(
      open.find((r) => r.name === "New Member")?.disabledReason,
    ).toBeNull();
  });

  it("on a member ranked above the viewer, says a pick would take away their base role at the viewer's own rank, even with roles:assign_own_level (#5903)", () => {
    // New Member sits outside the tiers, below the chair, so it is theirs to
    // give; picking it would take Brothers (the chairs' own tier) away from
    // a member ranked above them, which own-level doesn't reach there.
    const lowNew = withBase.map((r) =>
      r.id === "r-new" ? { ...r, tier_id: null } : r,
    );
    const rows = sections({
      roles: lowNew,
      heldRoleIds: ["r-vp", "r-actives"],
      userId: "u-vp",
      reach: {
        ...VP_REACH,
        rank: 2,
        held: new Set([...VP_REACH.held, "roles:assign_own_level"]),
      },
    })[0]!.rows;
    expect(rows.find((r) => r.name === "New Member")?.disabledReason).toBe(
      ASSIGN_CAPTIONS.takesAwayAbove,
    );
  });

  it("says when a member holds no base role", () => {
    expect(needsBaseRole(withBase, ["r-rush", "r-everyone"])).toBe(true);
    expect(needsBaseRole(withBase, ["r-actives", "r-everyone"])).toBe(false);
    // Compared lower-cased, as the guard and the join notice compare ids.
    expect(needsBaseRole(withBase, ["R-ACTIVES"])).toBe(false);
    // A chapter with no base roles never asks for one.
    expect(needsBaseRole(ROLES, [])).toBe(false);
  });

  it("filters by a role, by no base role, or by none", () => {
    const rush = ["r-rush", "r-everyone"];
    const active = ["r-actives", "r-everyone"];
    expect(matchesRoleFilter(withBase, rush, null)).toBe(true);
    expect(matchesRoleFilter(withBase, rush, "r-rush")).toBe(true);
    expect(matchesRoleFilter(withBase, active, "r-rush")).toBe(false);
    expect(matchesRoleFilter(withBase, rush, NO_BASE_ROLE_FILTER)).toBe(true);
    expect(matchesRoleFilter(withBase, active, NO_BASE_ROLE_FILTER)).toBe(
      false,
    );
  });
});

// #5730: a cabinet officer with roles:manage was offered New Member, then
// refused by the API, because New Member's tier carries a permission the
// officer's tier lacks (backwork:upload, after the 2026-11-12 backfill).
describe("a role carrying a permission the viewer lacks (#5730)", () => {
  const withNew = [
    ...ROLES.filter((r) => r.id !== "r-everyone"),
    role("r-new", "New Member", null, {
      system_key: "NEW_MEMBER",
      is_system: true,
      permissions: ["members:view", "backwork:upload"],
    }),
    role("r-everyone", "Everyone", "t-chairs", {
      system_key: "EVERYONE",
      is_system: true,
      permissions: ["members:view"],
    }),
  ];
  const reasonFor = (
    name: string,
    overrides: Partial<Parameters<typeof memberAssignmentSections>[0]> = {},
  ) =>
    sections({ roles: withNew, heldRoleIds: [], ...overrides })
      .flatMap((s) => s.rows)
      .find((r) => r.name === name)?.disabledReason;

  it("disables it and names the permission, as the API would refuse it", () => {
    expect(reasonFor("New Member")).toBe(
      permissionNotHeldCaption(["backwork:upload"]),
    );
    expect(permissionNotHeldCaption(["backwork:upload"])).toMatch(
      /^Gives “Upload backwork”, which your role doesn't have$/,
    );
  });

  it("exempts what the Everyone role carries, and counts several", () => {
    // members:view comes with Everyone, so only backwork:upload is named.
    expect(permissionNotHeldCaption(["a:b", "c:d"])).toBe(
      "Gives 2 permissions your role doesn't have",
    );
  });

  it("offers it once the viewer holds the permission, or holds *", () => {
    const holds: Reach = {
      ...VP_REACH,
      held: new Set([...VP_REACH.held, "backwork:upload"]),
    };
    expect(reasonFor("New Member", { reach: holds })).toBeNull();
    expect(
      reasonFor("New Member", { reach: { ...VP_REACH, wildcard: true } }),
    ).toBeNull();
  });

  it("still lets the viewer take it away: taking hands out nothing", () => {
    expect(reasonFor("New Member", { heldRoleIds: ["r-new"] })).toBeNull();
  });
});

describe("memberAssignmentSections", () => {
  it("lists roles under their tiers, then roles outside them", () => {
    expect(sections().map((s) => [s.title, s.rows.map((r) => r.name)])).toEqual(
      [
        ["Exec board", ["President", "Vice President"]],
        ["Chairs", ["Rush Chair"]],
        ["Other roles", ["Past Cor Sec"]],
      ],
    );
  });

  it("gives every row a colour no other role wears, and what it can do (#6744)", () => {
    const roles = ROLES.map((r) =>
      r.id === "r-vp"
        ? { ...r, color: "#6FD08C", permissions: ["events:create"] }
        : r.id === "r-rush"
          ? { ...r, permissions: ["rush:manage", "events:create"] }
          : r,
    );
    const rows = sections({ roles }).flatMap((s) => s.rows);
    const colors = rows.map((r) => r.color);
    expect(colors.every(Boolean)).toBe(true);
    expect(new Set(colors).size).toBe(colors.length);
    const row = (name: string) => rows.find((r) => r.name === name)!;
    expect(row("Vice President").color).toBe("#6FD08C");
    expect(row("President").summary).toBe("Can do everything");
    expect(row("Vice President").summary).toBe("Manages events");
    expect(row("Rush Chair").summary).toBe("Manages events and recruitment");
    expect(row("Past Cor Sec").summary).toBe("No extra permissions");
    // A chip wears the same colour as its row.
    const chips = memberRoleChips({
      roles,
      tiers: TIERS,
      heldRoleIds: ["r-rush"],
      reach: VP_REACH,
      canManageRoles: true,
    });
    expect(chips[0]?.color).toBe(row("Rush Chair").color);
  });

  it("never offers the Everyone role", () => {
    const names = sections().flatMap((s) => s.rows.map((r) => r.name));
    expect(names).not.toContain("Everyone");
  });

  it("marks what the member has", () => {
    const rows = sections().flatMap((s) => s.rows);
    expect(rows.filter((r) => r.held).map((r) => r.name)).toEqual([
      "Rush Chair",
    ]);
  });

  it("shows a role the viewer can't give, with why, instead of hiding it", () => {
    const rows = sections().flatMap((s) => s.rows);
    const reason = (name: string) =>
      rows.find((r) => r.name === name)?.disabledReason;
    expect(reason("President")).toBe(ASSIGN_CAPTIONS.presidency);
    expect(reason("Vice President")).toBe(ASSIGN_CAPTIONS.ranksAbove);
    expect(reason("Rush Chair")).toBeNull();
    expect(reason("Past Cor Sec")).toBeNull();
  });

  it("says a viewer without the permission can't change roles", () => {
    const rows = sections({ canManageRoles: false }).flatMap((s) => s.rows);
    expect(rows.find((r) => r.name === "Rush Chair")?.disabledReason).toBe(
      ASSIGN_CAPTIONS.noRoles,
    );
  });

  it("waits for the viewer's own roles before calling a role out of reach", () => {
    const rows = sections({ reach: { ...VP_REACH, known: false } }).flatMap(
      (s) => s.rows,
    );
    expect(rows.find((r) => r.name === "Rush Chair")?.disabledReason).toBe(
      ASSIGN_CAPTIONS.checking,
    );
  });

  // #5725: roles:assign_own_level lets a viewer reach their own level as
  // well as below it. #5843: a member at the viewer's own level is
  // reachable without it, for roles below the viewer.
  it("lets the viewer give a peer roles below them, and their own level's only with roles:assign_own_level", () => {
    const peer = (reach: Reach) =>
      sections({ reach, heldRoleIds: ["r-vp"], userId: "u-peer" }).flatMap(
        (s) => s.rows,
      );
    const reason = (rows: ReturnType<typeof peer>, name: string) =>
      rows.find((r) => r.name === name)?.disabledReason;

    const plain = peer(VP_REACH);
    expect(reason(plain, "Rush Chair")).toBeNull();
    // Their position at the viewer's own rank stays out of reach.
    expect(reason(plain, "Vice President")).toBe(ASSIGN_CAPTIONS.ranksAbove);
    expect(reason(plain, "President")).toBe(ASSIGN_CAPTIONS.presidency);

    const ownLevel = peer({
      ...VP_REACH,
      held: new Set([...VP_REACH.held, "roles:assign_own_level"]),
    });
    expect(reason(ownLevel, "Rush Chair")).toBeNull();
    expect(reason(ownLevel, "Vice President")).toBeNull();
    expect(reason(ownLevel, "President")).toBe(ASSIGN_CAPTIONS.presidency);
  });

  it("lets a viewer outside the tiers reach no other member, even one outside them too (#5843)", () => {
    const rows = sections({
      reach: { ...VP_REACH, rank: Number.POSITIVE_INFINITY },
      heldRoleIds: ["r-past"],
      userId: "u-other",
    }).flatMap((s) => s.rows);
    expect(rows.find((r) => r.name === "Past Cor Sec")?.disabledReason).toBe(
      ASSIGN_CAPTIONS.outsideTiers,
    );
  });

  // #5903 (Paul's option 3, relayed by Shawn, 2026-11-23): on a member
  // ranked above them, the President included, the viewer gives and takes
  // only roles ranked below their own.
  it("lets the viewer give a member ranked above them only roles below the viewer, even with roles:assign_own_level", () => {
    const rows = sections({
      reach: {
        ...VP_REACH,
        rank: 2,
        held: new Set([...VP_REACH.held, "roles:assign_own_level"]),
      },
      heldRoleIds: ["r-vp"],
      userId: "u-vp",
    }).flatMap((s) => s.rows);
    const reason = (name: string) =>
      rows.find((r) => r.name === name)?.disabledReason;
    expect(reason("Past Cor Sec")).toBeNull();
    expect(reason("Rush Chair")).toBe(ASSIGN_CAPTIONS.ranksAbove);
    expect(reason("Vice President")).toBe(ASSIGN_CAPTIONS.ranksAbove);
  });

  it("lets a cabinet officer give the President a lower role, never their own rank's or `*`", () => {
    const rows = sections({
      heldRoleIds: ["r-pres"],
      userId: "u-pres",
    }).flatMap((s) => s.rows);
    const reason = (name: string) =>
      rows.find((r) => r.name === name)?.disabledReason;
    expect(reason("Rush Chair")).toBeNull();
    expect(reason("Vice President")).toBe(ASSIGN_CAPTIONS.ranksAbove);
    expect(reason("President")).toBe(ASSIGN_CAPTIONS.presidency);
  });

  it("offers no remove on a chip at the viewer's own rank on a member above them, even with roles:assign_own_level (#5903)", () => {
    const chips = memberRoleChips({
      roles: ROLES,
      tiers: TIERS,
      heldRoleIds: ["r-vp", "r-rush", "r-past"],
      reach: {
        ...VP_REACH,
        rank: 2,
        held: new Set([...VP_REACH.held, "roles:assign_own_level"]),
      },
      canManageRoles: true,
      userId: "u-vp",
    });
    expect(chips.map((c) => [c.name, c.removable])).toEqual([
      ["Vice President", false],
      ["Rush Chair", false],
      ["Past Cor Sec", true],
    ]);
  });

  it("lets a cabinet officer take a lower role chip off the President, never `*`", () => {
    const chips = memberRoleChips({
      roles: ROLES,
      tiers: TIERS,
      heldRoleIds: ["r-pres", "r-rush"],
      reach: VP_REACH,
      canManageRoles: true,
      userId: "u-pres",
    });
    expect(chips.map((c) => [c.name, c.removable])).toEqual([
      ["President", false],
      ["Rush Chair", true],
    ]);
  });

  it("treats the viewer's own profile as reachable", () => {
    const rows = sections({
      reach: { ...VP_REACH, userId: "u-me" },
      heldRoleIds: ["r-vp"],
      userId: "u-me",
    }).flatMap((s) => s.rows);
    expect(
      rows.find((r) => r.name === "Rush Chair")?.disabledReason,
    ).toBeNull();
  });

  it("searches roles, and drops sections it empties", () => {
    expect(sections({ query: "  CAMP" })).toEqual([]);
    expect(sections({ query: "chair" }).map((s) => s.title)).toEqual([
      "Chairs",
    ]);
  });
});

describe("memberRoleChips", () => {
  it("orders by rank and lets the viewer take away only what they could give", () => {
    const chips = memberRoleChips({
      roles: ROLES,
      tiers: TIERS,
      heldRoleIds: ["r-past", "r-rush", "r-vp", "r-everyone"],
      reach: VP_REACH,
      canManageRoles: true,
    });
    expect(chips.map((c) => [c.name, c.removable])).toEqual([
      ["Vice President", false],
      ["Rush Chair", true],
      ["Past Cor Sec", true],
    ]);
  });
});

describe("memberAboutChips (#6290)", () => {
  // 2026-11-30 is in the 2026-27 academic year: 2027's class are seniors.
  const NOW = new Date("2026-11-30T12:00:00Z");

  it("shows pledge class, class year with its standing, then major", () => {
    expect(
      memberAboutChips(
        {
          pledgeClassName: "Fall 2025",
          graduationYear: 2029,
          major: "  Mechanical   Engineering ",
        },
        NOW,
      ).map((c) => [c.kind, c.name, c.removable, c.color]),
    ).toEqual([
      ["about", "Fall 2025", false, null],
      ["about", "Sophomores · Class of 2029", false, null],
      ["about", "Mechanical Engineering", false, null],
    ]);
  });

  it("says only the year for a class with no standing, and leaves out what isn't set", () => {
    expect(
      memberAboutChips(
        { pledgeClassName: "  ", graduationYear: 2020, major: null },
        NOW,
      ).map((c) => c.name),
    ).toEqual(["Class of 2020"]);
    expect(
      memberAboutChips(
        { pledgeClassName: null, graduationYear: null, major: "" },
        NOW,
      ),
    ).toEqual([]);
  });
});

describe("cutChips", () => {
  const eight = [
    "P",
    "VP",
    "Treasurer",
    "Rush",
    "Social",
    "Floor 2",
    "Tree",
    "Math",
  ];

  it("shows the first three of eight, then +5 more", () => {
    const cut = cutChips(eight, false);
    expect(CHIP_PREVIEW_COUNT).toBe(3);
    expect(cut.shown).toEqual(["P", "VP", "Treasurer"]);
    expect(cut.hidden).toBe(5);
    expect(cut.toggle).toEqual({ label: "+5 more", expands: true });
  });

  it("opens to all of them in order, with Show less", () => {
    const cut = cutChips(eight, true);
    expect(cut.shown).toEqual(eight);
    expect(cut.hidden).toBe(0);
    expect(cut.toggle).toEqual({ label: "Show less", expands: false });
  });

  it("never folds away a single chip, and needs no toggle for a short row", () => {
    for (const n of [0, 1, 3, 4]) {
      const chips = eight.slice(0, n);
      for (const expanded of [false, true]) {
        expect(cutChips(chips, expanded)).toEqual({
          shown: chips,
          hidden: 0,
          toggle: null,
        });
      }
    }
    expect(cutChips(eight.slice(0, 5), false).toggle?.label).toBe("+2 more");
  });

  it("cuts a member's eight roles to their three highest-ranked", () => {
    // Listed out of order, as the API may send them.
    const roles = [
      role("r-floor", "Floor 2", null, { display_order: 0 }),
      role("r-social", "Social Chair", "t-chairs", { display_order: 3 }),
      ...ROLES,
      role("r-tree", "Tree", null, { display_order: 2 }),
      role("r-treas", "Treasurer", "t-exec", { display_order: 2 }),
      role("r-alumni", "Alumni", null, { is_system: true, display_order: 9 }),
    ];
    const chips = memberRoleChips({
      roles,
      tiers: TIERS,
      heldRoleIds: roles.map((r) => r.id),
      reach: VP_REACH,
      canManageRoles: false,
    });
    const names = (list: { name: string }[]) => list.map((c) => c.name);
    expect(names(chips)).toEqual([
      "President",
      "Vice President",
      "Treasurer",
      "Rush Chair",
      "Social Chair",
      // Outside the tiers: a system role above the chapter's own.
      "Alumni",
      "Floor 2",
      "Past Cor Sec",
      "Tree",
    ]);
    const folded = cutChips(chips, false);
    expect(names(folded.shown)).toEqual([
      "President",
      "Vice President",
      "Treasurer",
    ]);
    expect(folded.toggle?.label).toBe("+6 more");
    expect(names(cutChips(chips, true).shown)).toEqual(names(chips));
  });
});

describe("callerReach: unknown until both reads land (#5730)", () => {
  it("is unknown before the permissions read, so no row reads as refused", () => {
    expect(callerReach(["r-vp"], null, ROLES, TIERS).known).toBe(false);
    expect(callerReach(null, ["roles:manage"], ROLES, TIERS).known).toBe(false);
    // Even for the President: `*` comes from the permissions read.
    expect(callerReach(["r-pres"], null, ROLES, TIERS).wildcard).toBe(false);
  });

  it("is known once both land, holding what was read", () => {
    const reach = callerReach(["r-vp"], ["roles:manage"], ROLES, TIERS);
    expect(reach.known).toBe(true);
    expect(reach.held.has("roles:manage")).toBe(true);
    expect(callerReach(null, ["*"], ROLES, TIERS).known).toBe(true);
  });
});
