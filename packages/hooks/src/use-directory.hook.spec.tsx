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
import { useMemberSearch, useMembers } from "./use-members";
import { usePledgeClasses } from "./use-pledge-classes";
import { useRoleTiers } from "./use-role-tiers";
import { useRoles } from "./use-roles";
import { useMyPermissions, useViewerUserId } from "./use-user";
import { DIRECTORY_WORDS } from "./directory-page";

vi.mock("./use-chapters", () => ({ useCurrentChapter: vi.fn() }));
vi.mock("./use-invites", () => ({ useInvitedList: vi.fn() }));
vi.mock("./use-members", () => ({
  useMembers: vi.fn(),
  useMemberSearch: vi.fn(),
}));
vi.mock("./use-pledge-classes", () => ({ usePledgeClasses: vi.fn() }));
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

type Read = { data: unknown; isError?: boolean };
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
    read({ name: "Northfield", kind: "chapter" }),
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
  vi.mocked(useMemberPhoneReach).mockReturnValue({
    reach: { scope: "self", byUserId: new Map() },
  } as never);
  vi.mocked(useStandings).mockReturnValue({
    windowOptions: [],
    window: "semester",
    totalOf: () => 0,
    rankOf: () => null,
    tiedOf: () => 0,
    figure: (total: number) => `${total} points`,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
}

const base = { list: "actives" as const, sort: null, pointsOn: true, serviceOn: false };

describe("useDirectory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setUp();
  });

  test("splits actives from alumni on the server's flag and counts each", () => {
    const { result } = renderHook(() => useDirectory(base));
    expect(result.current.counts).toEqual({ actives: 3, alumni: 1, invited: 2 });
    expect(result.current.rows.map((row) => row.name)).toEqual([
      "Aaron Blake",
      "Cole Hartman",
      "Elias Brandt",
    ]);
  });

  test("a row's line is the office then the class, and waits for the tiers", () => {
    const { result, rerender } = renderHook(() => useDirectory(base));
    const elias = result.current.rows.find((row) => row.name === "Elias Brandt")!;
    expect(elias.line).toBe("President · Fall 2024");
    expect(elias.lineReady).toBe(true);

    vi.mocked(useRoleTiers).mockReturnValue(read(undefined));
    rerender();
    expect(result.current.rows[0]!.lineReady).toBe(false);
  });

  test("marks a member still setting up as pending", () => {
    const { result } = renderHook(() => useDirectory(base));
    expect(result.current.rows.find((r) => r.name === "Aaron Blake")!.pending).toBe(
      true,
    );
  });

  test("tells an officer who can give roles which members have no base role yet", () => {
    setUp({ permissions: ["roles:manage", "members:invite"] });
    const { result } = renderHook(() => useDirectory(base));
    expect(result.current.rows.find((r) => r.name === "Aaron Blake")!.line).toBe(
      DIRECTORY_WORDS.noBaseRoleYet,
    );
    expect(result.current.can).toMatchObject({ invite: true, giveRole: true });
    // Never the President's role, never the Everyone role.
    expect(result.current.givableRoles.map((r) => r.id)).toEqual([
      "actives",
      "alumni",
      "rec",
    ]);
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
    const { result } = renderHook(() => useDirectory(base));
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

  test("a typed search looks through actives and alumni in two lists", () => {
    vi.mocked(useMemberSearch).mockReturnValue(
      read([MEMBERS[1], MEMBERS[3]]),
    );
    const { result } = renderHook(() => useDirectory(base));
    act(() => result.current.search.setQuery("Co Ja"));
    expect(result.current.search.on).toBe(true);
    expect(result.current.search.words).toEqual(["co", "ja"]);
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
  });
});
