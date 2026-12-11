import { describe, expect, test } from "vitest";
import type { PhoneReach } from "@repo/validation";
import {
  DIRECTORY_ORDER_SORT,
  directoryRowLine,
  directorySortComparator,
  filterDirectoryMembers,
  matchesDirectoryFilter,
  parseDirectorySort,
  type DirectoryFilter,
  type DirectorySortValue,
} from "./directory-list";
import { NO_BASE_ROLE_FILTER } from "./member-assignments";

const ANY: DirectoryFilter = {
  roleId: null,
  graduationYear: null,
  pledgeClassId: null,
  status: null,
  phoneReach: null,
  majorMemberIds: null,
};

const ROLES = [
  { id: "r-active", system_key: "NEW_MEMBER" },
  { id: "r-treasurer", system_key: null },
];

function member(overrides: Record<string, unknown> = {}) {
  return {
    user_id: "u-1",
    role_ids: ["r-active"],
    graduation_year: 2027,
    pledge_class_id: "alpha",
    has_completed_onboarding: true,
    ...overrides,
  };
}

function reach(user_id: string, state: PhoneReach["state"]): PhoneReach {
  return { user_id, state, platform: null, last_opened_at: null };
}

describe("matchesDirectoryFilter", () => {
  test("keeps everyone with no filter set", () => {
    expect(matchesDirectoryFilter(member(), ANY)).toBe(true);
    expect(matchesDirectoryFilter({}, ANY)).toBe(true);
  });

  test("role: a held role, or No base role for a member without one", () => {
    const filter = { ...ANY, roleId: "r-treasurer" };
    expect(matchesDirectoryFilter(member(), filter)).toBe(false);
    expect(
      matchesDirectoryFilter(
        member({ role_ids: ["r-active", "r-treasurer"] }),
        filter,
      ),
    ).toBe(true);

    const none = { ...ANY, roleId: NO_BASE_ROLE_FILTER };
    const context = { chapterRoles: ROLES };
    expect(matchesDirectoryFilter(member(), none, context)).toBe(false);
    expect(
      matchesDirectoryFilter(
        member({ role_ids: ["r-treasurer"] }),
        none,
        context,
      ),
    ).toBe(true);
  });

  test("role: a malformed role_ids reads as holding nothing", () => {
    expect(
      matchesDirectoryFilter(member({ role_ids: "r-treasurer" }), {
        ...ANY,
        roleId: "r-treasurer",
      }),
    ).toBe(false);
  });

  test("graduation year and pledge class match exactly", () => {
    expect(
      matchesDirectoryFilter(member(), { ...ANY, graduationYear: 2027 }),
    ).toBe(true);
    expect(
      matchesDirectoryFilter(member(), { ...ANY, graduationYear: 2026 }),
    ).toBe(false);
    expect(
      matchesDirectoryFilter(member({ graduation_year: null }), {
        ...ANY,
        graduationYear: 2027,
      }),
    ).toBe(false);
    expect(
      matchesDirectoryFilter(member(), { ...ANY, pledgeClassId: "beta" }),
    ).toBe(false);
  });

  test("status: Active is onboarded, Pending is not", () => {
    const pending = member({ has_completed_onboarding: false });
    expect(matchesDirectoryFilter(member(), { ...ANY, status: "active" })).toBe(
      true,
    );
    expect(matchesDirectoryFilter(pending, { ...ANY, status: "active" })).toBe(
      false,
    );
    expect(matchesDirectoryFilter(pending, { ...ANY, status: "pending" })).toBe(
      true,
    );
    // A row without the flag has not finished signing up.
    expect(
      matchesDirectoryFilter(member({ has_completed_onboarding: undefined }), {
        ...ANY,
        status: "pending",
      }),
    ).toBe(true);
  });

  test("major: only its members; a picked major nobody is known in keeps nobody", () => {
    const filter = { ...ANY, majorMemberIds: new Set(["u-2"]) };
    expect(matchesDirectoryFilter(member(), filter)).toBe(false);
    expect(matchesDirectoryFilter(member({ user_id: "u-2" }), filter)).toBe(
      true,
    );
    expect(
      matchesDirectoryFilter(member(), { ...ANY, majorMemberIds: new Set() }),
    ).toBe(false);
  });

  test("phone reach: by the member's reach, and unknown reach matches no pick", () => {
    const reachOf = (userId: string) =>
      userId === "u-1" ? reach("u-1", "on") : undefined;
    expect(
      matchesDirectoryFilter(
        member(),
        { ...ANY, phoneReach: "on" },
        { reachOf },
      ),
    ).toBe(true);
    expect(
      matchesDirectoryFilter(
        member(),
        { ...ANY, phoneReach: "web_only" },
        { reachOf },
      ),
    ).toBe(false);
    expect(
      matchesDirectoryFilter(
        member({ user_id: "u-2" }),
        { ...ANY, phoneReach: "on" },
        { reachOf },
      ),
    ).toBe(false);
    expect(matchesDirectoryFilter(member(), { ...ANY, phoneReach: "on" })).toBe(
      false,
    );
  });

  test("filterDirectoryMembers keeps the given order and every filter at once", () => {
    const rows = [
      member({ user_id: "a", graduation_year: 2027 }),
      member({ user_id: "b", graduation_year: 2026 }),
      member({
        user_id: "c",
        graduation_year: 2027,
        has_completed_onboarding: false,
      }),
      member({ user_id: "d", graduation_year: 2027 }),
    ];
    expect(
      filterDirectoryMembers(rows, {
        ...ANY,
        graduationYear: 2027,
        status: "active",
      }).map((row) => row.user_id),
    ).toEqual(["a", "d"]);
  });
});

describe("directorySortComparator", () => {
  type Row = {
    user_id: string;
    display_name: string;
    role: string | null;
    total: number;
    pledge_class_id?: string | null;
    fraternal_position?: number | null;
  };
  const rows: Row[] = [
    { user_id: "1", display_name: "Cam", role: "Treasurer", total: 5 },
    { user_id: "2", display_name: "Ava", role: null, total: 0 },
    { user_id: "3", display_name: "Bo", role: "President", total: 12 },
    { user_id: "4", display_name: "Dee", role: null, total: 5 },
  ];
  const sortBy = (value: DirectorySortValue, list: Row[] = rows) =>
    [...list]
      .sort(
        directorySortComparator<Row>(value, {
          nameOf: (row) => row.display_name,
          roleNameOf: (row) => row.role,
          totalOf: (row) => row.total,
          classes: [{ id: "alpha" }, { id: "beta" }],
        }),
      )
      .map((row) => row.display_name);

  test("name, both ways", () => {
    expect(sortBy("name:asc")).toEqual(["Ava", "Bo", "Cam", "Dee"]);
    expect(sortBy("name:desc")).toEqual(["Dee", "Cam", "Bo", "Ava"]);
  });

  test("role: no role last in both directions", () => {
    expect(sortBy("role:asc").slice(0, 2)).toEqual(["Bo", "Cam"]);
    expect(sortBy("role:desc").slice(0, 2)).toEqual(["Cam", "Bo"]);
    expect(sortBy("role:desc").slice(2).sort()).toEqual(["Ava", "Dee"]);
  });

  test("standings: no place last in both directions, ties by name", () => {
    expect(sortBy("points:desc")).toEqual(["Bo", "Cam", "Dee", "Ava"]);
    expect(sortBy("points:asc")).toEqual(["Cam", "Dee", "Bo", "Ava"]);
    expect(sortBy("service:desc")).toEqual(["Bo", "Cam", "Dee", "Ava"]);
  });

  test("fraternal order: oldest class first, then the stored place", () => {
    const ordered: Row[] = [
      { ...rows[0]!, pledge_class_id: "beta", fraternal_position: 1 },
      { ...rows[1]!, pledge_class_id: null, fraternal_position: null },
      { ...rows[2]!, pledge_class_id: "alpha", fraternal_position: 2 },
      { ...rows[3]!, pledge_class_id: "alpha", fraternal_position: 1 },
    ];
    expect(sortBy(DIRECTORY_ORDER_SORT, ordered)).toEqual([
      "Dee",
      "Bo",
      "Cam",
      "Ava",
    ]);
  });

  test("parseDirectorySort splits key and direction", () => {
    expect(parseDirectorySort("points:asc")).toEqual({
      key: "points",
      dir: "asc",
    });
  });
});

describe("directoryRowLine", () => {
  const roles = [
    {
      id: "everyone",
      name: "Everyone",
      display_order: 0,
      system_key: "EVERYONE",
    },
    { id: "active", name: "Active", display_order: 1, tier_id: "floor" },
    { id: "pres", name: "President", display_order: 0, tier_id: "exec" },
  ];
  const positions = new Map([
    ["exec", 0],
    ["floor", 1],
  ]);

  test("highest-tier office, then the class", () => {
    expect(
      directoryRowLine({
        roles,
        roleIds: ["active", "pres"],
        positions,
        className: "Alpha",
      }),
    ).toBe("President · Alpha");
  });

  test("never names the Actives base role, which every active holds (R8Dir)", () => {
    const withActives = [
      ...roles,
      {
        id: "actives",
        name: "Actives",
        display_order: 2,
        system_key: "MEMBER",
        tier_id: "floor",
      },
      {
        id: "new",
        name: "New Member",
        display_order: 3,
        system_key: "NEW_MEMBER",
        tier_id: "floor",
      },
    ];
    expect(
      directoryRowLine({
        roles: withActives,
        roleIds: ["actives"],
        positions,
        className: "Spring 2025",
      }),
    ).toBe("Spring 2025");
    expect(
      directoryRowLine({
        roles: withActives,
        roleIds: ["actives", "new"],
        positions,
        className: "Fall 2026",
      }),
    ).toBe("New Member · Fall 2026");
  });

  test("never names a tag or a pickable role as the office (#7635)", () => {
    const withTags = [
      ...roles,
      {
        id: "actives",
        name: "Actives",
        display_order: 2,
        system_key: "MEMBER",
        tier_id: "floor",
      },
      { id: "tag", name: "21+", display_order: 0, tier_id: null },
      {
        id: "gym",
        name: "Gym",
        display_order: 4,
        tier_id: null,
        self_assignable: true,
      },
      {
        id: "chair",
        name: "Stewardship Chair",
        display_order: 5,
        tier_id: "exec",
      },
    ];
    expect(
      directoryRowLine({
        roles: withTags,
        roleIds: ["actives", "tag", "gym"],
        positions,
        className: "Fall 2023",
      }),
    ).toBe("Fall 2023");
    expect(
      directoryRowLine({
        roles: withTags,
        roleIds: ["actives", "tag", "chair"],
        positions,
        className: "Spring 2024",
      }),
    ).toBe("Stewardship Chair · Spring 2024");
    // Without the tiers only the wildcard role counts as an office.
    expect(
      directoryRowLine({
        roles: withTags,
        roleIds: ["tag", "chair"],
        className: "Spring 2024",
      }),
    ).toBe("Spring 2024");
  });

  test("leaves a missing fact out, and is null with neither", () => {
    expect(
      directoryRowLine({
        roles,
        roleIds: ["active"],
        positions,
        className: null,
      }),
    ).toBe("Active");
    expect(
      directoryRowLine({ roles, roleIds: [], positions, className: "Alpha" }),
    ).toBe("Alpha");
    expect(
      directoryRowLine({
        roles,
        roleIds: ["everyone"],
        positions,
        className: null,
      }),
    ).toBeNull();
  });
});
