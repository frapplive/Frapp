/**
 * `useDirectory`, the new tree's Directory read for both apps (#6454, 3D2):
 * the actives and alumni split, a row's line waiting for the roles and tiers
 * (note 275), the filters in the board's order, the sorts on offer, the
 * office groups, and what an officer may do.
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { useDirectory } from "./use-directory";
import { useMemberPhoneReach } from "./member-phone-reach";
import { useStandings } from "./standings";
import { useCurrentChapter } from "./use-chapters";
import { useInvitedList } from "./use-invites";
import { useOpenJoinRequests } from "./use-join-requests";
import { useMemberSearch, useMembers } from "./use-members";
import { usePledgeClasses } from "./use-pledge-classes";
import { useRoleTiers } from "./use-role-tiers";
import { useRoles } from "./use-roles";
import { useMyPermissions, useViewerUserId } from "./use-user";
import {
  DIRECTORY_SCALE,
  scaleMembers,
  scaleRoles,
  scaleTiers,
} from "./directory-scale-fixtures";
import { cutChips } from "./member-assignments";

vi.mock("./use-chapters", () => ({ useCurrentChapter: vi.fn() }));
vi.mock("./use-invites", () => ({ useInvitedList: vi.fn() }));
vi.mock("./use-join-requests", () => ({ useOpenJoinRequests: vi.fn() }));
vi.mock("./use-members", () => ({
  useMembers: vi.fn(),
  useMemberSearch: vi.fn(),
}));
const setOrder = { mutateAsync: vi.fn(), isPending: false, error: null };
const assignClasses = { mutateAsync: vi.fn() };
vi.mock("./use-pledge-classes", () => ({
  usePledgeClasses: vi.fn(),
  useSetFraternalOrder: () => setOrder,
  useAssignPledgeClasses: () => assignClasses,
}));
vi.mock("./use-role-tiers", () => ({ useRoleTiers: vi.fn() }));
vi.mock("./use-roles", () => ({ useRoles: vi.fn() }));
vi.mock("./use-user", () => ({
  useMyPermissions: vi.fn(),
  useViewerUserId: vi.fn(),
}));
vi.mock("./member-phone-reach", () => ({ useMemberPhoneReach: vi.fn() }));
vi.mock("./standings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./standings")>()),
  useStandings: vi.fn(),
}));

type Read = {
  data: unknown;
  isError?: boolean;
  failureCount?: number;
  errorUpdateCount?: number;
  fetchStatus?: "fetching" | "paused" | "idle";
};
const read = (data: unknown, extra: Partial<Read> = {}) =>
  ({
    data,
    isError: false,
    isPending: data === undefined,
    error: null,
    refetch: vi.fn(),
    ...extra,
  }) as never;

const ROLES = [
  {
    id: "everyone",
    name: "Everyone",
    permissions: [],
    is_system: true,
    system_key: "EVERYONE",
    display_order: 0,
    tier_id: null,
  },
  {
    id: "actives",
    name: "Actives",
    permissions: [],
    is_system: true,
    system_key: "MEMBER",
    display_order: 1,
    tier_id: null,
  },
  {
    id: "alumni",
    name: "Alumni",
    permissions: [],
    is_system: true,
    system_key: "ALUMNI",
    display_order: 2,
    tier_id: null,
  },
  {
    id: "pres",
    name: "President",
    permissions: ["*"],
    is_system: true,
    system_key: "PRESIDENT",
    display_order: 0,
    tier_id: "t1",
  },
  {
    id: "rec",
    name: "Recruitment Chair",
    permissions: ["members:invite"],
    is_system: false,
    system_key: null,
    display_order: 1,
    tier_id: "t1",
  },
];

// A tag outside the tiers and a role members pick themselves (#7635).
const TAG_ROLES = [
  {
    id: "tag",
    name: "21+",
    permissions: [],
    is_system: false,
    system_key: null,
    display_order: 0,
    tier_id: null,
  },
  {
    id: "gym",
    name: "Gym",
    permissions: [],
    is_system: false,
    system_key: null,
    display_order: 3,
    tier_id: null,
    self_assignable: true,
  },
];

const member = (
  user_id: string,
  display_name: string,
  extra: Record<string, unknown> = {},
) => ({
  id: `m-${user_id}`,
  user_id,
  display_name,
  role_ids: ["everyone", "actives"],
  is_alumni: false,
  has_completed_onboarding: true,
  pledge_class_id: null,
  graduation_year: null,
  ...extra,
});

const MEMBERS = [
  member("u1", "Elias Brandt", {
    role_ids: ["everyone", "actives", "pres"],
    pledge_class_id: "c1",
  }),
  member("u2", "Cole Hartman", { role_ids: ["everyone", "actives", "rec"] }),
  member("u3", "Aaron Blake", {
    has_completed_onboarding: false,
    role_ids: ["everyone"],
  }),
  member("u4", "Jack Morrow", {
    is_alumni: true,
    role_ids: ["everyone", "alumni"],
    graduation_year: 2024,
    current_city: "Chicago",
  }),
];

function setUp({
  permissions = ["members:view"],
  tiers = [{ id: "t1", name: "Cabinet", position: 1 }],
}: { permissions?: string[]; tiers?: unknown } = {}) {
  vi.mocked(useViewerUserId).mockReturnValue("u2");
  vi.mocked(useCurrentChapter).mockReturnValue(
    read({ name: "Northfield", kind: "chapter", org_archetype: "ifc" }),
  );
  vi.mocked(useMembers).mockReturnValue(read(MEMBERS));
  vi.mocked(useMemberSearch).mockReturnValue(read(undefined));
  vi.mocked(useRoles).mockReturnValue(read(ROLES));
  vi.mocked(useRoleTiers).mockReturnValue(read(tiers));
  vi.mocked(usePledgeClasses).mockReturnValue(
    read([{ id: "c1", name: "Fall 2024", position: 1 }]),
  );
  vi.mocked(useMyPermissions).mockReturnValue(read({ permissions }));
  vi.mocked(useInvitedList).mockReturnValue(
    read({ waiting: [{ id: "i1" }, { id: "i2" }], recent: [] }),
  );
  vi.mocked(useOpenJoinRequests).mockReturnValue(read(undefined));
  vi.mocked(useMemberPhoneReach).mockReturnValue({
    reach: { scope: "self", byUserId: new Map() },
  } as never);
  vi.mocked(useStandings).mockReturnValue({
    windowOptions: [],
    window: "semester",
    totalOf: () => 0,
    rankOf: () => null,
    tiedOf: () => 0,
    onBoard: () => true,
    size: 3,
    figure: (total: number) => `${total} points`,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
}

const base = {
  list: "actives" as const,
  sort: null,
  pointsOn: true,
  serviceOn: false,
};

describe("useDirectory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setUp();
  });

  test("reads any member by id, whichever list is shown (#8216)", () => {
    const { result } = renderHook(() => useDirectory(base));
    expect(result.current.rowFor("u4")).toMatchObject({
      name: "Jack Morrow",
      line: expect.stringContaining("Chicago"),
    });
  });

  test("splits the lists by base role and the server's flag, and counts each", () => {
    const { result } = renderHook(() => useDirectory(base));
    expect(result.current.split).toBe(true);
    expect(result.current.counts).toEqual({
      actives: 2,
      newMembers: 0,
      alumni: 1,
      all: 3,
      invited: 2,
    });
    // Actives holds only the Actives role's holders, A to Z by last name
    // (Paul, 2026-12-17): Brandt before Hartman.
    expect(result.current.rows.map((row) => row.name)).toEqual([
      "Elias Brandt",
      "Cole Hartman",
    ]);
    // All is everyone who isn't an alumnus, a member with no role included.
    const all = renderHook(() => useDirectory({ ...base, list: "all" }));
    expect(all.result.current.rows.map((row) => row.name)).toEqual([
      "Aaron Blake",
      "Elias Brandt",
      "Cole Hartman",
    ]);
  });

  test("officers lead the Actives, one who holds only an office included", () => {
    vi.mocked(useMembers).mockReturnValue(
      read([
        ...MEMBERS.map((each) =>
          each.user_id === "u1"
            ? { ...each, role_ids: ["everyone", "pres"] }
            : each,
        ),
        member("u5", "Devin Okafor"),
      ]),
    );
    const { result } = renderHook(() => useDirectory(base));
    const names = (rows: { name: string }[]) => rows.map((row) => row.name);
    expect(names(result.current.led!.officers)).toEqual([
      "Elias Brandt",
      "Cole Hartman",
    ]);
    expect(names(result.current.led!.members)).toEqual(["Devin Okafor"]);
    expect(names(result.current.rows)).not.toContain("Elias Brandt");
    // Another order, or the alumni, has nobody leading it.
    for (const other of [
      { ...base, sort: "points" },
      { ...base, list: "alumni" as const },
    ])
      expect(
        renderHook(() => useDirectory(other)).result.current.led,
      ).toBeNull();
    // Nor has a filter or a typed search: everyone found is in one list.
    act(() => result.current.showRole("actives"));
    expect(result.current.led).toBeNull();
    act(() => result.current.clearFilters());
    expect(result.current.led).not.toBeNull();
    act(() => result.current.search.setQuery("dev"));
    expect(result.current.led).toBeNull();
  });

  test("the list waits for the tiers, which say who leads it", () => {
    const tiers = (extra: object) => {
      vi.mocked(useRoleTiers).mockReturnValue(
        read(undefined, extra as never) as never,
      );
      return renderHook(() => useDirectory(base)).result.current.status;
    };
    const out = { failureCount: 0, errorUpdateCount: 0 };
    expect(tiers({ ...out, fetchStatus: "fetching" })).toBe("loading");
    // Offline, or failed: the list without anyone leading it.
    expect(tiers({ ...out, fetchStatus: "paused" })).toBe("ready");
    expect(tiers({ ...out, isError: true, errorUpdateCount: 1 })).toBe("ready");
  });

  test("New members is its own list, named by the chapter's role, holding no active", () => {
    vi.mocked(useRoles).mockReturnValue(
      read([
        ...ROLES.map((role) =>
          role.id === "actives" ? { ...role, name: "Brothers" } : role,
        ),
        {
          id: "new",
          name: "New Members",
          permissions: [],
          is_system: true,
          system_key: "NEW_MEMBER",
          display_order: 3,
          tier_id: null,
        },
      ]),
    );
    vi.mocked(useMembers).mockReturnValue(
      read([
        ...MEMBERS,
        member("u5", "Dan Ito", { role_ids: ["everyone", "new"] }),
        // Mid-way through being given Actives: an active, not a new member.
        member("u6", "Sam Duarte", {
          role_ids: ["everyone", "new", "actives"],
        }),
      ]),
    );
    const { result } = renderHook(() => useDirectory({ ...base, list: "new" }));
    expect(result.current.list).toBe("new");
    expect(result.current.labels).toEqual({
      actives: "Brothers",
      newMembers: "New Members",
    });
    expect(result.current.rows.map((row) => row.name)).toEqual(["Dan Ito"]);
    expect(result.current.counts).toMatchObject({
      actives: 3,
      newMembers: 1,
      all: 5,
    });
    // No office, points or service to sort a new member by.
    expect(result.current.sortOptions.map((o) => o.value)).toEqual([
      "name:asc",
      "order:asc",
    ]);
  });

  test("waits for the roles before it draws a list, so none shrinks", () => {
    vi.mocked(useRoles).mockReturnValue(read(undefined));
    const { result } = renderHook(() => useDirectory({ ...base, list: "all" }));
    expect(result.current.status).toBe("loading");
    expect(result.current.list).toBe("all");
  });

  test("a chapter without an Actives role keeps one list of everyone", () => {
    vi.mocked(useRoles).mockReturnValue(
      read(ROLES.filter((role) => role.system_key !== "MEMBER")),
    );
    const { result } = renderHook(() => useDirectory({ ...base, list: "all" }));
    expect(result.current.split).toBe(false);
    expect(result.current.list).toBe("actives");
    expect(result.current.rows).toHaveLength(3);
  });

  test("A to Z reads the stored last name, then the first", () => {
    vi.mocked(useMembers).mockReturnValue(
      read([
        member("u1", "Ann Van Dyke", {
          first_name: "Ann",
          last_name: "Van Dyke",
        }),
        member("u2", "Zoe Adams", { first_name: "Zoe", last_name: "Adams" }),
        member("u3", "Bo Adams", { first_name: "Bo", last_name: "Adams" }),
      ]),
    );
    const { result } = renderHook(() => useDirectory(base));
    expect(result.current.rows.map((row) => row.name)).toEqual([
      "Bo Adams",
      "Zoe Adams",
      "Ann Van Dyke",
    ]);
  });

  test("a row's line is the office then the class, and waits for the tiers", () => {
    const { result, rerender } = renderHook(() => useDirectory(base));
    const elias = result.current.rows.find(
      (row) => row.name === "Elias Brandt",
    )!;
    expect(elias.line).toBe("President · Fall 2024");
    expect(elias.lineReady).toBe(true);

    vi.mocked(useRoleTiers).mockReturnValue(read(undefined));
    rerender();
    expect(result.current.rows[0]!.lineReady).toBe(false);
  });

  test("marks a member still setting up as pending", () => {
    const { result } = renderHook(() => useDirectory({ ...base, list: "all" }));
    expect(
      result.current.rows.find((r) => r.name === "Aaron Blake")!.pending,
    ).toBe(true);
  });

  test("tells an officer who can give roles which members have no base role yet", () => {
    setUp({ permissions: ["roles:manage", "members:invite"] });
    const { result } = renderHook(() => useDirectory({ ...base, list: "all" }));
    // The yellow mark, not words in the line (12-17).
    const aaron = result.current.rows.find((r) => r.name === "Aaron Blake")!;
    expect(aaron.missingBase).toBe(true);
    expect(aaron.line).toBeNull();
    expect(
      result.current.rows.find((r) => r.name === "Cole Hartman")!.missingBase,
    ).toBe(false);
    expect(result.current.can).toMatchObject({ invite: true, giveRole: true });
    // Never the President's role, never the Everyone role, and never one
    // at the viewer's own rank (Recruitment Chair, which they hold) without
    // roles:assign_own_level, which the API would refuse.
    expect(result.current.givableRoles.map((r) => r.id)).toEqual([
      "actives",
      "alumni",
    ]);
  });

  test("offers a role at the viewer's own rank with roles:assign_own_level", () => {
    setUp({
      permissions: ["roles:manage", "roles:assign_own_level", "members:invite"],
    });
    const { result } = renderHook(() => useDirectory(base));
    expect(result.current.givableRoles.map((r) => r.id)).toContain("rec");
    // On the President, ranked above them, only roles below their own.
    expect(
      result.current
        .givableRolesFor({ userId: "u1", roleIds: ["everyone", "pres"] })
        .map((r) => r.id),
    ).toEqual(["actives", "alumni"]);
  });

  test("an officer outside the tiers gives no role", () => {
    setUp({ permissions: ["roles:manage"] });
    vi.mocked(useViewerUserId).mockReturnValue("u3");
    const { result } = renderHook(() => useDirectory(base));
    expect(result.current.givableRoles).toEqual([]);
  });

  test("a title names an office only: never Actives, a tag or a pickable role (#7635)", () => {
    vi.mocked(useRoles).mockReturnValue(read([...ROLES, ...TAG_ROLES]));
    const { result } = renderHook(() => useDirectory(base));
    expect(result.current.titleOf(["everyone", "actives"])).toBeNull();
    expect(result.current.titleOf(["everyone", "actives", "tag"])).toBeNull();
    expect(result.current.titleOf(["everyone", "actives", "gym"])).toBeNull();
    expect(result.current.titleOf(["everyone", "tag", "actives", "rec"])).toBe(
      "Recruitment Chair",
    );
    expect(result.current.titleOf(["everyone", "actives", "rec"])).toBe(
      "Recruitment Chair",
    );
  });

  test("Invited asked for by someone who can't invite is Actives, with its sorts and filters", () => {
    const { result } = renderHook(() =>
      useDirectory({ ...base, list: "invited" }),
    );
    expect(result.current.list).toBe("actives");
    expect(result.current.sortOptions.length).toBeGreaterThan(1);
    expect(result.current.filters.length).toBeGreaterThan(0);
    expect(result.current.rows).toHaveLength(2);
  });

  test("a council has one list of members and no Alumni", () => {
    vi.mocked(useCurrentChapter).mockReturnValue(
      read({ name: "Northfield IFC", kind: "council" }),
    );
    const { result } = renderHook(() =>
      useDirectory({ ...base, list: "alumni" }),
    );
    expect(result.current.council).toBe(true);
    expect(result.current.list).toBe("actives");
  });

  test("reads today's short sort address values", () => {
    const { result } = renderHook(() =>
      useDirectory({ ...base, sort: "points" }),
    );
    expect(result.current.sort).toBe("points:desc");
  });

  test("a Most sort lists the highest first, and the unplaced after, by name", () => {
    const totals: Record<string, number> = { u1: 5, u2: 10, u3: 0 };
    vi.mocked(useStandings).mockReturnValue({
      windowOptions: [],
      window: "semester",
      totalOf: (id: string) => totals[id] ?? 0,
      rankOf: () => null,
      tiedOf: () => 0,
      onBoard: (id: string) => id in totals,
      size: 3,
      figure: (total: number) => `${total} points`,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    const { result } = renderHook(() =>
      useDirectory({ ...base, list: "all", sort: "points:desc" }),
    );
    expect(result.current.rows.map((r) => r.name)).toEqual([
      "Cole Hartman",
      "Elias Brandt",
      "Aaron Blake",
    ]);
  });

  test("prints no figure for a member the points board leaves out", () => {
    vi.mocked(useStandings).mockReturnValue({
      windowOptions: [],
      window: "semester",
      totalOf: (id: string) => (id === "u2" ? 10 : 0),
      rankOf: () => null,
      tiedOf: () => 0,
      onBoard: (id: string) => id !== "u3",
      size: 2,
      figure: (total: number) => `${total} points`,
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });
    const { result } = renderHook(() =>
      useDirectory({ ...base, list: "all", sort: "points:desc" }),
    );
    expect(result.current.rows.map((r) => [r.name, r.figure])).toEqual([
      ["Cole Hartman", "10 points"],
      ["Aaron Blake", null],
      ["Elias Brandt", "0 points"],
    ]);
  });

  test("answers whom each area includes, and nobody until the roles are read", () => {
    vi.mocked(useRoles).mockReturnValue(
      read([
        ...ROLES.map((role) =>
          role.id === "alumni" ? { ...role, included_in_points: false } : role,
        ),
        { ...TAG_ROLES[0], id: "coach", included_in_points: false },
      ]),
    );
    const { result, rerender } = renderHook(() => useDirectory(base));
    const points = (...ids: string[]) => result.current.includes("points", ids);
    expect(points("everyone", "actives")).toBe(true);
    expect(points("everyone", "alumni")).toBe(false);
    // One role with the switch off wins, and only in its own area.
    expect(points("actives", "coach")).toBe(false);
    expect(result.current.includes("tasks", ["actives", "coach"])).toBe(true);
    // No base role yet: left out of everything.
    expect(points("everyone", "rec")).toBe(false);
    vi.mocked(useRoles).mockReturnValue(read(undefined));
    rerender();
    expect(points("everyone", "actives")).toBe(false);
  });

  test("under a filter, an office whose holder is filtered out is left out", () => {
    const { result } = renderHook(() =>
      useDirectory({ ...base, sort: "office" }),
    );
    act(() => result.current.showRole("rec"));
    expect(
      result.current.offices.map((s) =>
        s.rows.map((r) => [r.role.name, r.holders.map((h) => h.name)]),
      ),
    ).toEqual([[["Recruitment Chair", ["Cole Hartman"]]]]);
  });

  test("lists the filters in the board's order and words, without Major or Sort", () => {
    const { result } = renderHook(() => useDirectory(base));
    expect(result.current.filters.map((f) => [f.key, f.label])).toEqual([
      ["role", "Role"],
      ["class", "Pledge class"],
      ["status", "Status"],
    ]);
  });

  test("a filter narrows the list and says how many it shows of how many", () => {
    const { result } = renderHook(() => useDirectory({ ...base, list: "all" }));
    act(() => {
      result.current.filters
        .find((f) => f.key === "status")!
        .onChange("pending");
    });
    expect(result.current.rows.map((r) => r.name)).toEqual(["Aaron Blake"]);
    expect([result.current.shown, result.current.total]).toEqual([1, 3]);
    expect(result.current.filterCount).toBe(1);
    act(() => result.current.clearFilters());
    expect(result.current.shown).toBe(3);
  });

  test("offers the sorts the chapter uses, and falls back to name", () => {
    const { result } = renderHook(() =>
      useDirectory({ ...base, sort: "service:desc" }),
    );
    expect(result.current.sortOptions.map((o) => o.value)).toEqual([
      "name:asc",
      "office",
      "order:asc",
      "points:desc",
    ]);
    expect(result.current.sort).toBe("name:asc");
  });

  test("groups by office, and narrows to a role's holders", () => {
    const { result } = renderHook(() =>
      useDirectory({ ...base, sort: "office" }),
    );
    expect(
      result.current.offices.map((s) => [
        s.title,
        s.rows.map((r) => [r.role.name, r.holders.map((h) => h.name)]),
      ]),
    ).toEqual([
      [
        "Cabinet",
        [
          ["President", ["Elias Brandt"]],
          ["Recruitment Chair", ["Cole Hartman"]],
        ],
      ],
    ]);
    act(() => result.current.showRole("rec"));
    expect(result.current.filterCount).toBe(1);
  });

  test("groups alumni by class year with their city on the line", () => {
    const { result } = renderHook(() =>
      useDirectory({ ...base, list: "alumni", sort: "year" }),
    );
    expect(result.current.classSections.map((s) => s.title)).toEqual([
      "Class of 2024",
    ]);
    expect(result.current.classSections[0]!.rows[0]!.line).toBe(
      "Class of 2024 · Chicago",
    );
  });

  describe("alumni by the years they graduated, and Copy emails (#8922)", () => {
    const alumnus = (
      id: string,
      name: string,
      year: number,
      extra: Record<string, unknown> = {},
    ) =>
      member(id, name, {
        is_alumni: true,
        role_ids: ["everyone", "alumni"],
        graduation_year: year,
        email: `${id}@example.com`,
        ...extra,
      });
    const GRADS = [
      alumnus("a1", "Ana Alder", 2018, { current_city: "Boston" }),
      alumnus("a2", "Ben Birch", 2020, { current_city: "boston " }),
      alumnus("a3", "Cam Cedar", 2022, {
        current_city: "Chicago",
        email: "k7q2@privaterelay.appleid.com",
      }),
      alumnus("a4", "Dee Elm", 2024, { email: "x@users.invalid" }),
    ];
    const pick = (
      result: { current: ReturnType<typeof useDirectory> },
      key: string,
      value: string,
    ) => {
      const rows = result.current.filters.flatMap((row) => [
        row,
        ...(row.ends ?? []),
      ]);
      act(() => rows.find((row) => row.key === key)!.onChange(value));
    };

    beforeEach(() => {
      setUp({ permissions: ["members:view", "roles:manage"] });
      vi.mocked(useMembers).mockReturnValue(read([...MEMBERS, ...GRADS]));
    });

    test("a range is one filter, and the emails are exactly who it leaves", () => {
      const { result } = renderHook(() =>
        useDirectory({ ...base, list: "alumni" }),
      );
      expect(result.current.filters.map((row) => row.key).slice(0, 3)).toEqual([
        "year",
        "city",
        "role",
      ]);
      pick(result, "year-from", "2020");
      pick(result, "year-to", "2022");
      expect(result.current.filterCount).toBe(1);
      expect(result.current.filters[0]!.chip).toBe("Class of 2020 to 2022");
      expect(result.current.rows.map((row) => row.name)).toEqual([
        "Ben Birch",
        "Cam Cedar",
      ]);
      expect(result.current.emails).toEqual({
        text: "a2@example.com",
        count: 1,
        hidden: 1,
        missing: 0,
        off: 0,
        coming: false,
      });
      pick(result, "city", "boston");
      expect(result.current.rows.map((row) => row.name)).toEqual(["Ben Birch"]);
      act(() => result.current.clearFilters());
      expect(result.current.shown).toBe(5);
    });

    test("a list without one end of the range leaves the whole range off", () => {
      const actives = MEMBERS.map((member, at) =>
        member.is_alumni
          ? member
          : { ...member, graduation_year: at % 2 ? 2022 : 2027 },
      );
      vi.mocked(useMembers).mockReturnValue(read([...actives, ...GRADS]));
      const { result, rerender } = renderHook(
        (list: "actives" | "alumni") => useDirectory({ ...base, list }),
        { initialProps: "alumni" as "actives" | "alumni" },
      );
      pick(result, "year-from", "2020");
      pick(result, "year-to", "2022");
      rerender("actives");
      expect(result.current.filterCount).toBe(0);
      // Picking an end here starts over, so the two can't come out inverted.
      pick(result, "year-from", "2027");
      const now = result.current.filters.find((row) => row.key === "year")!;
      expect(now.ends!.map((end) => end.value)).toEqual([
        "2027",
        now.ends![1]!.anyValue,
      ]);
      expect(result.current.shown).toBeGreaterThan(0);
    });

    test("nothing is offered to copy over a read that failed", () => {
      const failed = { data: undefined, isError: true, isPending: false };
      vi.mocked(useMemberSearch).mockReturnValue(failed as never);
      const { result } = renderHook(() =>
        useDirectory({ ...base, list: "alumni" }),
      );
      expect(result.current.can.copyEmails).toBe(true);
      act(() => result.current.search.setQuery("alder"));
      expect(result.current.can.copyEmails).toBe(false);
    });

    test("City is alumni's alone: a pick left there doesn't narrow Actives", () => {
      const { result, rerender } = renderHook(
        (list: "actives" | "alumni") => useDirectory({ ...base, list }),
        { initialProps: "alumni" as "actives" | "alumni" },
      );
      pick(result, "city", "chicago");
      expect(result.current.shown).toBe(2);
      rerender("actives");
      expect(result.current.filterCount).toBe(0);
      expect(result.current.shown).toBe(2);
      expect(result.current.filters.some((row) => row.key === "city")).toBe(
        false,
      );
    });

    test("a search copies who it found, once it has answered", () => {
      const { result } = renderHook(() =>
        useDirectory({ ...base, list: "alumni" }),
      );
      act(() => result.current.search.setQuery("alder"));
      expect(result.current.emails.coming).toBe(true);
      vi.mocked(useMemberSearch).mockReturnValue(read([GRADS[0]]));
      act(() => result.current.search.setQuery("ana alder"));
      expect(result.current.emails).toMatchObject({
        text: "a1@example.com",
        coming: false,
      });
    });

    test("only the exec board copies, and only they see whose address is hidden", () => {
      const locked = (result: { current: ReturnType<typeof useDirectory> }) =>
        result.current.rows.filter((r) => r.emailLocked).map((r) => r.name);
      const exec = renderHook(() => useDirectory({ ...base, list: "alumni" }));
      expect(exec.result.current.can.copyEmails).toBe(true);
      expect(locked(exec.result)).toEqual(["Cam Cedar"]);
      vi.mocked(useMyPermissions).mockReturnValue(
        read({ permissions: ["members:view", "members:invite"] }),
      );
      const other = renderHook(() => useDirectory({ ...base, list: "alumni" }));
      expect(other.result.current.can.copyEmails).toBe(false);
      expect(locked(other.result)).toEqual([]);
    });
  });

  test("a typed search looks through actives and alumni in two lists", () => {
    vi.mocked(useMemberSearch).mockReturnValue(read([MEMBERS[1], MEMBERS[3]]));
    const { result } = renderHook(() => useDirectory(base));
    act(() => result.current.search.setQuery("Co Ja"));
    expect(result.current.search.on).toBe(true);
    expect(result.current.search.words).toEqual(["co", "ja"]);
    // Each word once, longest first, so "john" lights before "jo" does.
    act(() => result.current.search.setQuery("jo John jo"));
    expect(result.current.search.words).toEqual(["john", "jo"]);
    expect(result.current.search.actives.map((r) => r.name)).toEqual([
      "Cole Hartman",
    ]);
    expect(result.current.search.alumni.map((r) => r.name)).toEqual([
      "Jack Morrow",
    ]);
  });

  test("doesn't read the Invited list for someone who can't invite", () => {
    renderHook(() => useDirectory(base));
    expect(vi.mocked(useInvitedList).mock.calls[0]![0]).toEqual({
      enabled: false,
    });
    expect(vi.mocked(useOpenJoinRequests).mock.calls[0]![0]).toEqual({
      enabled: false,
    });
  });

  describe("who asked to join a council (#8757)", () => {
    const asks = [{ id: "ask-1" }, { id: "ask-2" }];
    beforeEach(() => {
      setUp({ permissions: ["members:view", "members:invite"] });
      vi.mocked(useCurrentChapter).mockReturnValue(
        read({ name: "Northfield IFC", kind: "council" }),
      );
      vi.mocked(useOpenJoinRequests).mockReturnValue(read(asks));
    });

    test("is over its members, not counted with who was invited", () => {
      const { result } = renderHook(() => useDirectory(base));
      expect(result.current.asked).toBe(2);
      expect(result.current.counts.invited).toBe(2);
    });

    test("is over no other list, and not over a search", () => {
      const invited = renderHook(() =>
        useDirectory({ ...base, list: "invited" }),
      );
      expect(invited.result.current.list).toBe("invited");
      expect(invited.result.current.asked).toBeNull();
      const { result } = renderHook(() => useDirectory(base));
      act(() => result.current.search.setQuery("cole"));
      expect(result.current.asked).toBeNull();
    });

    test("is nothing to someone who can't answer, or in a chapter", () => {
      setUp({ permissions: ["members:view"] });
      vi.mocked(useCurrentChapter).mockReturnValue(
        read({ name: "Northfield IFC", kind: "council" }),
      );
      expect(
        renderHook(() => useDirectory(base)).result.current.asked,
      ).toBeNull();
      setUp({ permissions: ["members:view", "members:invite"] });
      expect(
        renderHook(() => useDirectory(base)).result.current.asked,
      ).toBeNull();
    });

    test("is waited for before the list draws, and not once it failed", () => {
      const comes = (extra: object) =>
        vi
          .mocked(useOpenJoinRequests)
          .mockReturnValue(read(undefined, { failureCount: 0, ...extra }));
      comes({ errorUpdateCount: 0, fetchStatus: "fetching" });
      const { result, rerender } = renderHook(() => useDirectory(base));
      expect(result.current.status).toBe("loading");
      comes({ errorUpdateCount: 1, fetchStatus: "idle" });
      rerender();
      expect(result.current.status).toBe("ready");
      expect(result.current.asked).toBe(0);
    });
  });
});

// #6529: the order view's drag, its guard and its Undo.
describe("useDirectory's order", () => {
  const ordered = { ...base, sort: "order:asc" };
  beforeEach(() => {
    vi.clearAllMocks();
    setUp({ permissions: ["members:view", "members:order"] });
    vi.mocked(useMembers).mockReturnValue(
      read([
        member("u1", "Ann Zed", {
          pledge_class_id: "c1",
          fraternal_position: 1,
        }),
        member("u2", "Bob Young", {
          pledge_class_id: "c1",
          fraternal_position: 2,
        }),
        member("u3", "Cal Adams", { pledge_class_id: null }),
      ]),
    );
    setOrder.mutateAsync.mockResolvedValue([]);
    assignClasses.mutateAsync.mockResolvedValue([]);
  });

  test("drags only for members:order, in the order view, with no filter or search", () => {
    const { result } = renderHook(() => useDirectory(ordered));
    expect(result.current.order.draggable).toBe(true);
    expect(result.current.placeOf("u2")).toBe(2);

    act(() => result.current.search.setQuery("Ann"));
    expect(result.current.order.draggable).toBe(false);

    const byName = renderHook(() => useDirectory(base));
    expect(byName.result.current.order.draggable).toBe(false);

    setUp({ permissions: ["members:view", "roles:manage"] });
    const officer = renderHook(() => useDirectory(ordered));
    expect(officer.result.current.order.draggable).toBe(false);
  });

  test("a drop writes the class, and its Undo writes it back", async () => {
    const { result } = renderHook(() => useDirectory(ordered));
    let undo: (() => Promise<void>) | null = null;
    await act(async () => {
      undo = await result.current.order.drop("u2", "c1", 0);
    });
    expect(setOrder.mutateAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({
        classes: [{ id: "c1", member_ids: ["m-u2", "m-u1"] }],
      }),
    );
    await act(async () => undo!());
    expect(setOrder.mutateAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({
        classes: [{ id: "c1", member_ids: ["m-u1", "m-u2"] }],
      }),
    );
  });

  test("a drop on Actives lands among the class's actives, past a member it hides", async () => {
    vi.mocked(useMembers).mockReturnValue(
      read([
        member("u1", "Ann Zed", {
          pledge_class_id: "c1",
          fraternal_position: 1,
        }),
        // In the class but holding no Actives role: on All, not on Actives.
        member("u4", "Lee Lowe", {
          role_ids: ["everyone"],
          pledge_class_id: "c1",
          fraternal_position: 2,
        }),
        member("u2", "Bob Young", {
          pledge_class_id: "c1",
          fraternal_position: 3,
        }),
      ]),
    );
    const { result } = renderHook(() => useDirectory(ordered));
    expect(result.current.order.draggable).toBe(true);
    // Ann dropped after Bob, the last row Actives shows: the end of the
    // class, not between Lee and Bob.
    await act(async () => {
      await result.current.order.drop("u1", "c1", 1);
    });
    expect(setOrder.mutateAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({
        classes: [{ id: "c1", member_ids: ["m-u4", "m-u2", "m-u1"] }],
      }),
    );
  });

  test("Undo of a member who had no class takes them back out of it", async () => {
    const { result } = renderHook(() => useDirectory(ordered));
    let undo: (() => Promise<void>) | null = null;
    await act(async () => {
      undo = await result.current.order.drop("u3", "c1", 1);
    });
    await act(async () => undo!());
    expect(assignClasses.mutateAsync).toHaveBeenCalledWith([
      { member_id: "m-u3", order_number: null, pledge_class_id: null },
    ]);
  });

  test("only the newest drop can be undone", async () => {
    const { result } = renderHook(() => useDirectory(ordered));
    let first: (() => Promise<void>) | null = null;
    await act(async () => {
      first = await result.current.order.drop("u2", "c1", 0);
      await result.current.order.drop("u3", "c1", 0);
    });
    const calls = setOrder.mutateAsync.mock.calls.length;
    await expect(first!()).rejects.toThrow();
    expect(setOrder.mutateAsync.mock.calls.length).toBe(calls);
  });
});

/**
 * 3D7's scale check (#7439): the real read over 47 actives, 212 alumni and
 * 64 roles. Both apps draw its rows one line each, truncated
 * (`directory-page.spec.tsx`, `directory-screen.spec.tsx`).
 */
describe("useDirectory at a chapter's real size", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setUp({
      permissions: ["members:view", "roles:manage", "members:invite"],
      tiers: scaleTiers(),
    });
    vi.mocked(useViewerUserId).mockReturnValue("a2");
    vi.mocked(useMembers).mockReturnValue(read(scaleMembers()));
    vi.mocked(useRoles).mockReturnValue(read(scaleRoles()));
  });

  test("counts and lists every active and every alumnus", () => {
    const { result, rerender } = renderHook(
      (list: "actives" | "alumni") => useDirectory({ ...base, list }),
      { initialProps: "actives" as "actives" | "alumni" },
    );
    expect(result.current.counts).toMatchObject({
      actives: DIRECTORY_SCALE.actives,
      alumni: DIRECTORY_SCALE.alumni,
    });
    expect(result.current.rows).toHaveLength(DIRECTORY_SCALE.actives);
    expect(result.current.roles.length).toBeGreaterThanOrEqual(
      DIRECTORY_SCALE.roles - 1,
    );
    // Every row is ready to draw: a name and its line.
    for (const row of result.current.rows) {
      expect(row.name.length).toBeGreaterThan(0);
      expect(row.lineReady).toBe(true);
    }
    rerender("alumni");
    expect(result.current.rows).toHaveLength(DIRECTORY_SCALE.alumni);
    expect(result.current.rows[0]!.line).toContain("San Francisco");
  });

  test("a member holding 14 roles shows three, then 11 more, highest first", () => {
    const { result } = renderHook(() => useDirectory(base));
    const busiest = scaleMembers()[0]!;
    const held = result.current.heldRolesOf(busiest.role_ids);
    expect(held).toHaveLength(DIRECTORY_SCALE.heldByOne);
    expect(held[0]!.name).toBe("President");
    const cut = cutChips(held, false);
    expect(cut.shown).toHaveLength(3);
    expect(cut.hidden).toBe(11);
    expect(cut.toggle?.label).toBe("+11 more");
    // Their title is the one office their row names, not a list of them.
    expect(result.current.titleOf(busiest.role_ids)).toBe("President");
  });

  test("offers every role an active can hold in the Role filter", () => {
    const { result } = renderHook(() => useDirectory(base));
    const role = result.current.filters.find((f) => f.key === "role");
    const offered = new Set(
      (role?.options ?? []).map((option) => option.label),
    );
    for (const each of scaleRoles()) {
      // Everyone holds Everyone; Alumni is the other list's.
      if (each.system_key === "EVERYONE" || each.system_key === "ALUMNI") {
        continue;
      }
      expect(offered, each.name).toContain(each.name);
    }
  });

  test("groups 60 offices by office without losing a holder", () => {
    const { result } = renderHook(() =>
      useDirectory({ ...base, sort: "office" }),
    );
    const holders = new Set(
      result.current.offices.flatMap((section) =>
        section.rows.flatMap((row) =>
          row.holders.map((holder) => holder.member.user_id),
        ),
      ),
    );
    // The President and the 16 single office holders are all placed.
    for (let i = 1; i <= 17; i++) expect(holders.has(`a${i}`)).toBe(true);
  });
});
