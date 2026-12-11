/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { useLocalSearchParams, useRouter } from "expo-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSignetTokens } from "@repo/theme/signet";
import { FrappThemeProvider, typeRole } from "@/lib/theme";
import { expectBackRow } from "@/test/back-row";
import { screenText } from "@/test/screen-text";
import {
  PRESENCE_NOT_READY,
  setChapterPresence,
} from "@/lib/presence/presence-store";
import type { DirectoryRow } from "@/lib/more/directory";

/**
 * s13 on a chapter with alumni (#2484), rendered.
 *
 * `GET /v1/members` returns the whole chapter and `GET /v1/alumni` the alumni,
 * which the Alumni view narrows on the device by graduation year, city and
 * company (#6265).
 *
 * It renders `app/(app)/directory.tsx` but lives here: a spec under `app/`
 * ships as a route module (`lib/routes.spec.ts`).
 */

function profile(userId: string, name: string, isAlumni: boolean) {
  return {
    id: `m-${userId}`,
    user_id: userId,
    chapter_id: "c-1",
    role_ids: [isAlumni ? "r-alumni" : "r-member"],
    custom_role_ids: [],
    has_completed_onboarding: true,
    created_at: "2026-08-21T12:00:00.000Z",
    updated_at: "2026-08-21T12:00:00.000Z",
    display_name: name,
    avatar_url: null,
    bio: null,
    graduation_year: null,
    current_city: null,
    current_company: null,
    email: `${userId}@example.edu`,
    is_alumni: isAlumni,
  };
}

const MARCUS = profile("u-1", "Marcus Reid", false);
const ANDRE = profile("u-2", "Andre Silva", false);
const CHARLES = {
  ...profile("u-3", "Charles Whitmore III", true),
  graduation_year: 2019,
  current_city: "Troy",
  current_company: "Acme",
};
const DANIEL = {
  ...profile("u-4", "Daniel Kirkpatrick", true),
  graduation_year: 2021,
  current_city: "Boston",
};

/** `GET /v1/members`: everyone. */
const MEMBERS = [MARCUS, CHARLES, ANDRE, DANIEL];
/** `GET /v1/alumni`: its own endpoint, its own payload. */
const ALUMNI = [CHARLES, DANIEL];

function read(data: unknown, refetch = vi.fn()) {
  if (state.pending) {
    return {
      data: undefined,
      isPending: true,
      isError: false,
      isSuccess: false,
      isFetching: true,
      refetch,
    };
  }
  return {
    data,
    isPending: false,
    isError: false,
    isSuccess: true,
    isFetching: false,
    refetch,
  };
}

const state = vi.hoisted(() => ({
  council: false,
  chapterId: "c-1" as string | null,
  search: [] as unknown[],
  pending: false,
  permissions: [] as string[],
  // `GET /v1/members`, `GET /v1/pledge-classes` and the chapter's own
  // vocabulary, each swapped by the pledge class specs (#3939).
  members: null as unknown[] | null,
  classes: [] as { id: string; name: string }[],
  // "never": the list has not answered. "refetch": it answered, then a
  // refresh of it failed, which leaves the last list in `data`.
  classesFailed: null as null | "never" | "refetch",
  classesPending: false,
  vocabulary: undefined as Record<string, string> | undefined,
  // `GET /v1/roles`, for the Actives filters (#3971).
  roles: [] as unknown[],
  rolesError: false,
  // `GET /v1/roles` not answered yet, while the rest has.
  rolesPending: false,
  // `GET /v1/groups`, for the Major filter (#6317).
  groups: [] as {
    id: string;
    name: string;
    kind: string;
    member_ids: string[];
  }[],
  // `GET /v1/members` failing with nothing cached (#4135).
  membersError: false,
  // The Non-chapter business roles the viewer can pick (#4958).
  pickable: [] as { id: string; name: string; held: boolean }[],
  // `GET /v1/members/phone-reach`; `null` is a read not answered yet.
  phoneReach: null as null | {
    scope: "chapter" | "self";
    byUserId: Map<string, unknown>;
  },
  // The chapter's module switches. Points and Hours are off unless a spec
  // turns them on, so the fraternal-order specs see only that sort (#5950).
  modules: { points: false, hours: false } as Record<string, boolean>,
  // Each standing's board for the period: user id to total.
  boards: {} as Record<string, Record<string, number>>,
  standingsError: false,
}));
const standingsAsked: [string | null, string][] = [];

// One refetch per read, so a pull can be checked against each of them.
const refetches = vi.hoisted(() => ({
  members: vi.fn(),
  alumni: vi.fn(),
  search: vi.fn(),
  classes: vi.fn(),
  roles: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMemberDisplayNames: () => ({ avatarTintFor: () => null }),
  useMemberPhoneReach: () => ({ reach: state.phoneReach }),
  useActiveChapterId: () => state.chapterId,
  usePickableRoles: () => ({ roles: state.pickable, isLoading: false }),
  usePermissionList: () => state.permissions,
  useRoles: () =>
    state.rolesError
      ? {
          data: undefined,
          isPending: false,
          isError: true,
          isSuccess: false,
          isFetching: false,
          refetch: refetches.roles,
        }
      : state.rolesPending
        ? {
            data: undefined,
            isPending: true,
            isError: false,
            isSuccess: false,
            isFetching: true,
            refetch: refetches.roles,
          }
        : read(state.roles, refetches.roles),
  useGroups: () => ({ data: state.groups }),
  useMembers: () =>
    state.membersError
      ? {
          data: undefined,
          error: new Error("boom"),
          isPending: false,
          isError: true,
          isSuccess: false,
          isFetching: false,
          refetch: refetches.members,
        }
      : read(state.members ?? MEMBERS, refetches.members),
  usePledgeClasses: () =>
    state.classesPending
      ? {
          data: undefined,
          isPending: true,
          isError: false,
          isSuccess: false,
          isFetching: true,
          refetch: refetches.classes,
        }
      : state.classesFailed
        ? {
            data: state.classesFailed === "refetch" ? state.classes : undefined,
            isPending: false,
            isError: true,
            isSuccess: false,
            isFetching: false,
            refetch: refetches.classes,
          }
        : read(state.classes, refetches.classes),
  useCurrentChapter: () => ({
    data: {
      ...(state.vocabulary ? { vocabulary: state.vocabulary } : {}),
      enabled_modules: state.modules,
    },
  }),
  // The standings model has its own spec (`standings.spec.ts`).
  DEFAULT_STANDINGS_WINDOW: "semester",
  useStandings: (metric: string | null, window: string) => {
    standingsAsked.push([metric, window]);
    const board = metric ? (state.boards[metric] ?? {}) : {};
    const totals = Object.values(board);
    return {
      windowOptions: [
        { value: "semester", label: "This semester" },
        { value: "all", label: "All time" },
      ],
      window,
      totalOf: (id: string) => board[id] ?? 0,
      rankOf: (id: string) =>
        (board[id] ?? 0) > 0
          ? totals.filter((total) => total > (board[id] ?? 0)).length + 1
          : null,
      tiedOf: (id: string) =>
        (board[id] ?? 0) > 0
          ? totals.filter((total) => total === board[id]).length
          : 0,
      figure: (total: number) => `${total} points`,
      isLoading: false,
      isError: state.standingsError,
      refetch: () => {},
    };
  },
  useViewerUserId: () => "u-1",
  // The whole list: the Alumni view filters it on the device (#6265).
  useAlumni: () => read(ALUMNI, refetches.alumni),
  // Off without a term, as the real query is, so a pull skips it then.
  useMemberSearch: (q: string) => ({
    ...read(q ? state.search : undefined, refetches.search),
    isEnabled: q.length > 0,
  }),
}));

// The back row paints the chapter accent; its value is back-row.spec.tsx's.
vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({
    accent: "#CB9FFF",
    accentPrimary: "#CB9FFF",
    accentSubtle: "#2A2235",
  }),
}));

// A chapter unless a test makes the tenant a council (#5933).
vi.mock("@/lib/tenant-kind", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/tenant-kind")>()),
  useIsCouncil: () => state.council,
}));

// Stubbed so the header needs none of the chapter-branding hooks they call.
// The spec reads their props off the header element the screen builds.
vi.mock("@/components/filter-chips", () => ({
  Chip: () => null,
  FilterChips: () => null,
  SearchField: () => null,
}));

vi.mock("@/components/roles/pick-roles-sheet", () => ({
  PickRolesSheet: () => null,
}));

// Props-only stand-ins: the spec drives the rows the screen hands the sheet
// (its own behaviour is `components/filter-sheet.spec.tsx`'s).
vi.mock("@/components/filter-sheet", () => ({
  FilterSheet: () => null,
  ActiveFilterChips: () => null,
}));

import DirectoryScreen, {
  memberPressLabel,
  MemberListSkeleton,
  MemberRow,
  type RowStanding,
} from "@/app/(app)/directory";
import { ScreenReady } from "@/lib/sentry/screen-ready";
import { signetDarkTokens } from "@repo/theme/signet";
import { InlineNote } from "@/components/inline-note";
import {
  ActiveFilterChips as ActiveFilterChipsStandIn,
  FilterSheet as FilterSheetStandIn,
  type FilterSheetFilter,
} from "@/components/filter-sheet";
import { ANY_FILTER, filterValueLabel } from "@repo/hooks/filter-rows";
import { NO_BASE_ROLE_FILTER } from "@repo/hooks/member-assignments";
import type { ActivesFilter } from "@/lib/directory/actives-filter";
import {
  Chip as ChipStandIn,
  SearchField as SearchFieldStandIn,
} from "@/components/filter-chips";
import { ViewLabels } from "@/components/view-labels";

function render(): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <DirectoryScreen />
      </FrappThemeProvider>,
    );
  });
  return tree;
}

/** What the list draws in place of its rows, rendered on its own. */
function emptyText(tree: ReactTestRenderer): string {
  let body!: ReactTestRenderer;
  act(() => {
    body = create(
      <FrappThemeProvider>
        {list(tree).props.ListEmptyComponent as React.ReactElement}
      </FrappThemeProvider>,
    );
  });
  return screenText(body);
}

function list(tree: ReactTestRenderer) {
  return tree.root.find((node) => (node.type as unknown) === "FlatList");
}

/** The names the list is handed (`FlatList` is a props-only stand-in). */
function listed(tree: ReactTestRenderer): string[] {
  return (list(tree).props.data as DirectoryRow[]).map(
    (row) => row.displayName,
  );
}

/**
 * An element inside the list's `ListHeaderComponent`. The stand-in never
 * mounts that header, so it is searched as the element tree the screen built.
 */
function inHeader(
  tree: ReactTestRenderer,
  match: (element: React.ReactElement<Record<string, unknown>>) => boolean,
): Record<string, unknown> {
  const visit = (node: unknown): Record<string, unknown> | null => {
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = visit(child);
        if (found) return found;
      }
      return null;
    }
    if (!React.isValidElement(node)) return null;
    const element = node as React.ReactElement<Record<string, unknown>>;
    if (match(element)) return element.props;
    return visit(element.props.children);
  };
  const found = visit(list(tree).props.ListHeaderComponent);
  if (!found) throw new Error("not in the list header");
  return found;
}

/** An element inside the list's header, or `null`: `inHeader`'s element. */
function headerElement(
  tree: ReactTestRenderer,
  match: (element: React.ReactElement<Record<string, unknown>>) => boolean,
): React.ReactElement<Record<string, unknown>> | null {
  let found: React.ReactElement<Record<string, unknown>> | null = null;
  try {
    inHeader(tree, (element) => {
      if (!match(element)) return false;
      found = element;
      return true;
    });
  } catch {
    return null;
  }
  return found;
}

/**
 * The header's two controls over the list (#5577): Actives and Alumni as
 * views beside the title (`ViewLabels`), and the one Filters chip beside the
 * search, which is the Actives or the Alumni list's.
 */
function chips(tree: ReactTestRenderer) {
  const views = inHeader(
    tree,
    (element) => (element.type as unknown) === ViewLabels,
  ) as {
    options: readonly { value: string; label: string }[];
    value: string;
    onChange: (value: string) => void;
  };
  const trailing = headerElement(
    tree,
    (element) =>
      (element.type as unknown) === ChipStandIn &&
      String(element.props.label).startsWith("Filters"),
  ) as React.ReactElement<{
    label: string;
    on: boolean;
    quiet?: boolean;
    accessibilityState: { expanded: boolean };
    onPress: () => void;
  }> | null;
  return { views, onSelect: views.onChange, trailing };
}

type TrailingChip = React.ReactElement<{
  label: string;
  on: boolean;
  quiet?: boolean;
  accessibilityLabel?: string;
  accessibilityState: Record<string, boolean>;
  onPress: () => void;
}>;

/** A view's Filters sheet, as the screen built it (#5739, #6265). */
function filterSheet(
  tree: ReactTestRenderer,
  title: "Filter actives" | "Filter alumni" = "Filter actives",
) {
  return tree.root.find(
    (node) =>
      (node.type as unknown) === FilterSheetStandIn &&
      node.props.title === title,
  ).props as {
    title: string;
    filters: FilterSheetFilter[];
    showLabel: string;
  };
}

/** The sheet's row with this key, or `undefined` when it isn't offered. */
function sheetRow(
  tree: ReactTestRenderer,
  key: string,
): FilterSheetFilter | undefined {
  return filterSheet(tree).filters.find((row) => row.key === key);
}

/** The sheet's Sort or Period row (#3939, #5950), drawn like the old sheets. */
function sortSheet(tree: ReactTestRenderer, title: "Sort" | "Period") {
  const row = sheetRow(tree, title.toLowerCase())!;
  return {
    props: {
      options: row.options.map(({ value, label }) => ({ value, label })),
      selected: row.value,
      onSelect: (value: string) => row.onChange(value),
    },
  };
}

/** The Sort row's current order, or `null` when the sheet offers none. */
function sortValue(tree: ReactTestRenderer): string | null {
  const row = sheetRow(tree, "sort");
  return row ? filterValueLabel(row) : null;
}

/** The chip beside the search: the Alumni or the Actives list's Filters chip. */
function trailingChips(tree: ReactTestRenderer): TrailingChip[] {
  const trailing = chips(tree).trailing;
  return trailing ? [trailing as TrailingChip] : [];
}

/** The Actives tab's Filters chip (#3971). */
function activesFiltersChip(tree: ReactTestRenderer): TrailingChip {
  const chip = trailingChips(tree).find((c) =>
    c.props.label.startsWith("Filters"),
  );
  if (!chip) throw new Error("no Filters chip");
  return chip;
}

/** Whether any field but the search is drawn: the old typed alumni fields. */
function alumniFieldsDrawn(tree: ReactTestRenderer): boolean {
  return (
    tree.root.findAll((node) => (node.type as unknown) === SearchFieldStandIn)
      .length > 1
  );
}

/** Picks an option on the Alumni sheet's row, as a tap on it would. */
function pickAlumni(tree: ReactTestRenderer, key: string, label: string) {
  const row = filterSheet(tree, "Filter alumni").filters.find(
    (r) => r.key === key,
  )!;
  const option = row.options.find((o) => o.label === label)!;
  act(() => row.onChange(option.value));
}

beforeEach(() => {
  state.council = false;
  state.phoneReach = null;
  state.pickable = [];
  state.chapterId = "c-1";
  state.search = [];
  state.membersError = false;
  state.pending = false;
  state.permissions = [];
  state.members = null;
  state.classes = [];
  state.classesFailed = null;
  state.classesPending = false;
  state.vocabulary = undefined;
  state.roles = [];
  state.rolesError = false;
  state.rolesPending = false;
  state.groups = [];
  state.modules = { points: false, hours: false };
  state.boards = {};
  state.standingsError = false;
  standingsAsked.length = 0;
  for (const refetch of Object.values(refetches)) {
    refetch.mockReset().mockResolvedValue(undefined);
  }
});

describe("s13 Directory on a chapter with alumni (#2484)", () => {
  it("lists only non-alumni on the Actives tab", () => {
    const tree = render();

    expect(listed(tree)).toEqual(["Andre Silva", "Marcus Reid"]);
  });

  it("lists GET /v1/alumni on the Alumni tab, and the two tabs partition the chapter", () => {
    const tree = render();
    const actives = listed(tree);

    act(() => chips(tree).onSelect("alumni"));
    const alumni = listed(tree);

    expect(alumni).toEqual(["Charles Whitmore III", "Daniel Kirkpatrick"]);
    expect(actives.filter((name) => alumni.includes(name))).toEqual([]);
    expect([...actives, ...alumni].sort()).toEqual(
      MEMBERS.map((m) => m.display_name).sort(),
    );
  });

  it("narrows the alumni by what the Alumni sheet picks (#6265)", () => {
    const tree = render();
    act(() => chips(tree).onSelect("alumni"));

    pickAlumni(tree, "company", "Acme");

    expect(listed(tree)).toEqual(["Charles Whitmore III"]);
    expect(filterSheet(tree, "Filter alumni").showLabel).toBe("Show 1 alum");
  });

  // #5577: two lines over the first member, as on web. Actives and Alumni
  // are views beside the title, in web's words and order, and the one
  // Filters chip shares the search's line.
  it("draws Actives and Alumni as views, and Filters beside the search", () => {
    const tree = render();
    expect(chips(tree).views.options.map((o) => o.label)).toEqual([
      "Actives",
      "Alumni",
    ]);
    expect(chips(tree).views.value).toBe("actives");
    const searchLine = headerElement(tree, (element) => {
      const kids = React.Children.toArray(
        element.props.children as React.ReactNode,
      );
      return (
        kids.some(
          (kid) =>
            React.isValidElement(kid) &&
            React.Children.toArray(
              (kid.props as { children?: React.ReactNode }).children,
            ).some(
              (inner) =>
                React.isValidElement(inner) &&
                (inner.type as unknown) === SearchFieldStandIn,
            ),
        ) &&
        kids.some(
          (kid) =>
            React.isValidElement(kid) && (kid.type as unknown) === ChipStandIn,
        )
      );
    });
    expect(searchLine).not.toBeNull();
  });

  // #6265: web's Alumni rows in the one Filters sheet, picked from what the
  // alumni have, with nothing typed and nothing over the list at rest.
  it("puts the alumni filters in the sheet, with web's rows, and counts them on the chip", () => {
    const tree = render();
    act(() => chips(tree).onSelect("alumni"));
    const chip = () => chips(tree).trailing!.props;
    expect(chip().label).toBe("Filters");
    expect(alumniFieldsDrawn(tree)).toBe(false);

    const sheet = filterSheet(tree, "Filter alumni");
    expect(sheet.filters.map((row) => row.label)).toEqual([
      "Graduation year",
      "City",
      "Company",
    ]);
    expect(sheet.filters[0]!.options.map((o) => o.label)).toEqual([
      "Any year",
      "2021",
      "2019",
    ]);

    pickAlumni(tree, "city", "Troy");
    pickAlumni(tree, "year", "2019");
    expect(chip().label).toBe("Filters · 2");
    expect(chip().on).toBe(true);
    expect(listed(tree)).toEqual(["Charles Whitmore III"]);
    // The chips under the search are the Alumni sheet's own rows.
    const applied = inHeader(
      tree,
      (element) => (element.type as unknown) === ActiveFilterChipsStandIn,
    ) as { filters: FilterSheetFilter[] };
    expect(applied.filters.map((row) => row.key)).toEqual([
      "year",
      "city",
      "company",
    ]);
  });

  it("leaves the Alumni Filters chip out while no alumnus has a year, city or company", () => {
    const bare = ALUMNI.map((alum) => ({
      ...alum,
      graduation_year: null,
      current_city: null,
      current_company: null,
    }));
    // The fixture's type pins a year on each alumnus; this case needs none.
    ALUMNI.splice(0, ALUMNI.length, ...(bare as unknown as typeof ALUMNI));
    try {
      const tree = render();
      act(() => chips(tree).onSelect("alumni"));
      expect(chips(tree).trailing).toBeFalsy();
    } finally {
      ALUMNI.splice(0, ALUMNI.length, CHARLES, DANIEL);
    }
  });

  it("says an empty list or a filter miss in one line, with Clear filters (rule 7)", () => {
    const tree = render();
    const body = () =>
      list(tree).props.ListEmptyComponent as React.ReactElement<{
        children: React.ReactElement<{
          children: React.ReactNode;
          action?: { label: string; onPress: () => void };
        }>;
      }>;
    expect(body().props.children.type).toBe(InlineNote);
    expect(body().props.children.props.children).toBe("No actives yet.");

    act(() => chips(tree).onSelect("alumni"));
    pickAlumni(tree, "city", "Troy");
    pickAlumni(tree, "year", "2021");
    expect(body().props.children.props.children).toBe(
      "No alumni match these filters.",
    );
    expect(body().props.children.props.action!.label).toBe("Clear filters");

    act(() => body().props.children.props.action!.onPress());
    expect(listed(tree)).toEqual([
      "Charles Whitmore III",
      "Daniel Kirkpatrick",
    ]);
  });

  async function pull(tree: ReturnType<typeof render>) {
    const control = list(tree).props.refreshControl as React.ReactElement<{
      refresh: () => Promise<unknown>;
    }>;
    await act(async () => {
      await control.props.refresh();
    });
  }

  it("refreshes both lists on a pull, and skips the search with no term (#3385)", async () => {
    await pull(render());

    expect(refetches.members).toHaveBeenCalledWith({ cancelRefetch: true });
    expect(refetches.alumni).toHaveBeenCalledWith({ cancelRefetch: true });
    // The class list too (#3939): rows name a class from it.
    expect(refetches.classes).toHaveBeenCalledWith({ cancelRefetch: true });
    expect(refetches.search).not.toHaveBeenCalled();
  });

  it("refreshes the search results too while a term is typed (#3385)", async () => {
    state.search = [CHARLES];
    const tree = render();
    const field = inHeader(
      tree,
      (element) =>
        (element.type as unknown) === SearchFieldStandIn &&
        element.props.accessibilityLabel === "Search the directory",
    ) as { onChangeText: (text: string) => void };
    act(() => field.onChangeText("r"));

    await pull(tree);
    expect(refetches.search).toHaveBeenCalledWith({ cancelRefetch: true });
  });

  it("says web's words for a search that matches nobody (#4135)", () => {
    state.search = [];
    const tree = render();
    const field = inHeader(
      tree,
      (element) =>
        (element.type as unknown) === SearchFieldStandIn &&
        element.props.accessibilityLabel === "Search the directory",
    ) as { onChangeText: (text: string) => void };
    act(() => field.onChangeText("zz"));
    expect(emptyText(tree)).toContain("Nobody matches “zz”.");
  });

  it("says web's title when the roster fails to load (#4135)", () => {
    state.membersError = true;
    expect(emptyText(render())).toContain("Couldn't load the directory");
  });

  it("searches across both lists", () => {
    state.search = [CHARLES, MARCUS];
    const tree = render();

    const field = inHeader(
      tree,
      (element) =>
        (element.type as unknown) === SearchFieldStandIn &&
        element.props.accessibilityLabel === "Search the directory",
    ) as { onChangeText: (text: string) => void };
    act(() => field.onChangeText("r"));

    expect(listed(tree)).toEqual(["Charles Whitmore III", "Marcus Reid"]);
    // The views step aside while a search looks across both lists (#5577).
    expect(
      headerElement(tree, (el) => (el.type as unknown) === ViewLabels),
    ).toBeNull();
  });

  it("draws no views for a council, which has no alumni (#5933)", () => {
    state.council = true;
    const tree = render();
    expect(
      headerElement(tree, (el) => (el.type as unknown) === ViewLabels),
    ).toBeNull();
    expect(listed(tree)).toEqual(["Andre Silva", "Marcus Reid"]);
  });
});

/**
 * #3971: the Actives tab narrowed by role, graduation year, pledge class and
 * status, by web's rules, from a sheet behind its Filters chip.
 */
describe("s13's Actives filters (#3971)", () => {
  const ROLES = [
    { id: "r-member", name: "Member", color: null },
    { id: "r-rush", name: "Rush Chair", color: "#ff0000" },
    { id: "r-alumni", name: "Alumni", color: null, system_key: "ALUMNI" },
  ];
  const ACTIVES = [
    {
      ...MARCUS,
      role_ids: ["r-member", "r-rush"],
      graduation_year: 2027,
      has_completed_onboarding: true,
    },
    {
      ...ANDRE,
      role_ids: ["r-member"],
      graduation_year: 2028,
      has_completed_onboarding: false,
    },
    CHARLES,
    DANIEL,
  ];

  /**
   * The sheet's rows, read back as the filter they hold and what they offer,
   * so these cases read as they did before the rows were one shared shape.
   */
  function sheet(tree: ReactTestRenderer) {
    const row = (key: string) => sheetRow(tree, key);
    const picked = (key: string) => {
      const r = row(key);
      return !r || r.value === r.anyValue ? null : r.value;
    };
    const choices = (key: string) =>
      (row(key)?.options ?? []).filter((o) => o.value !== ANY_FILTER);
    const year = picked("year");
    const note = row("role")!.optionsNote;
    return {
      filter: {
        roleId: picked("role"),
        groupId: picked("major"),
        graduationYear: year === null ? null : Number(year),
        pledgeClassId: picked("class"),
        status: picked("status"),
        phoneReach: picked("phone-reach"),
      } as ActivesFilter,
      roles: choices("role")
        .filter((o) => o.value !== NO_BASE_ROLE_FILTER)
        .map((o) => ({ id: o.value, name: o.label })),
      offerNoBaseRole: choices("role").some(
        (o) => o.value === NO_BASE_ROLE_FILTER,
      ),
      years: choices("year").map((o) => Number(o.value)),
      classes: choices("class").map((o) => ({ id: o.value, name: o.label })),
      classWord: row("class")?.label,
      rolesStatus: !note ? "ready" : note.onRetry ? "error" : "loading",
      showPhoneReach: row("phone-reach") !== undefined,
    };
  }

  const ROW_KEYS: Record<keyof ActivesFilter, string> = {
    roleId: "role",
    groupId: "major",
    graduationYear: "year",
    pledgeClassId: "class",
    status: "status",
    phoneReach: "phone-reach",
  };

  /** Sets each field through its row, as a tap in the sheet would. */
  function pick(tree: ReactTestRenderer, patch: Partial<ActivesFilter>) {
    act(() => {
      for (const [field, value] of Object.entries(patch)) {
        const row = sheetRow(tree, ROW_KEYS[field as keyof ActivesFilter])!;
        row.onChange(value === null ? row.anyValue : String(value));
      }
    });
  }

  beforeEach(() => {
    state.roles = ROLES;
    state.members = ACTIVES;
  });

  it("offers No base role to whoever can give roles, in a chapter with base roles (#5802)", () => {
    state.permissions = [];
    expect(sheet(render()).offerNoBaseRole).toBe(false);

    state.permissions = ["roles:manage"];
    // No base roles in the chapter: nothing to be missing.
    state.roles = [
      { id: "r-member", name: "Member", color: null },
      { id: "r-rush", name: "Rush Chair", color: "#ff0000" },
    ];
    expect(sheet(render()).offerNoBaseRole).toBe(false);

    state.roles = [
      {
        id: "r-member",
        name: "Actives",
        color: null,
        system_key: "MEMBER",
      } as (typeof ROLES)[number],
      ...ROLES.slice(1),
    ];
    state.members = [
      { ...MARCUS, role_ids: ["r-member", "r-rush"] },
      { ...ANDRE, role_ids: ["r-rush"] },
    ];
    const tree = render();
    expect(sheet(tree).offerNoBaseRole).toBe(true);
    pick(tree, { roleId: "no-base-role" });
    // Marcus holds Actives; Andre holds Rush Chair alone.
    expect(listed(tree)).toEqual(["Andre Silva"]);
    state.permissions = [];
  });

  it("lists web's rows in web's order, under the title Filter actives (#5739)", () => {
    state.classes = [{ id: "pc-alpha", name: "Alpha" }];
    state.members = [
      { ...ACTIVES[0]!, pledge_class_id: "pc-alpha" },
      ...ACTIVES.slice(1),
    ];
    state.modules = { points: true, hours: false };
    const tree = render();
    expect(filterSheet(tree).title).toBe("Filter actives");
    expect(filterSheet(tree).filters.map((row) => row.label)).toEqual([
      "Role",
      "Graduation year",
      "Pledge class",
      "Status",
      "Sort",
    ]);
  });

  it("shows the filters that are on as chips, and the pill counts who is left (#5739)", () => {
    const tree = render();
    const applied = () =>
      inHeader(
        tree,
        (element) => (element.type as unknown) === ActiveFilterChipsStandIn,
      ) as { filters: FilterSheetFilter[] };
    // The chips take the sheet's own rows.
    expect(applied().filters.map((row) => row.key)).toEqual(
      filterSheet(tree).filters.map((row) => row.key),
    );
    expect(filterSheet(tree).showLabel).toBe("Show 2 members");
    pick(tree, { roleId: "r-rush" });
    expect(filterSheet(tree).showLabel).toBe("Show 1 member");
  });

  it("says the role list is still loading in the Role row's options", () => {
    state.rolesPending = true;
    const note = sheetRow(render(), "role")!.optionsNote!;
    expect(note).toEqual({ text: "Loading roles…" });
  });

  it("lists every row in web's order when each has something to offer", () => {
    state.classes = [{ id: "pc-alpha", name: "Alpha" }];
    state.groups = [
      { id: "g-econ", name: "Economics", kind: "major", member_ids: ["u-2"] },
    ];
    state.modules = { points: true, hours: false };
    state.phoneReach = { scope: "chapter", byUserId: new Map() };
    const tree = render();
    expect(filterSheet(tree).filters.map((row) => row.label)).toEqual([
      "Role",
      "Graduation year",
      "Pledge class",
      "Major",
      "Status",
      "Phone app",
      "Sort",
    ]);
  });

  it("narrows by major, offering only majors with members (#6317)", () => {
    state.groups = [
      { id: "g-econ", name: "Economics", kind: "major", member_ids: ["u-2"] },
      { id: "g-empty", name: "Empty", kind: "major", member_ids: [] },
      {
        id: "g-2027",
        name: "Class of 2027",
        kind: "class_year",
        member_ids: ["u-2"],
      },
    ];
    const tree = render();
    expect(sheet(tree).filter.groupId).toBeNull();
    expect(
      sheetRow(tree, "major")!
        .options.filter((o) => o.value !== ANY_FILTER)
        .map((o) => o.label),
    ).toEqual(["Economics"]);
    pick(tree, { groupId: "g-econ" });
    expect(listed(tree)).toEqual(["Andre Silva"]);
  });

  it("drops a stale pick for good on Clear all, so it can't come back with its option", () => {
    state.groups = [
      { id: "g-econ", name: "Economics", kind: "major", member_ids: ["u-2"] },
    ];
    const tree = render();
    pick(tree, { groupId: "g-econ", status: "active" });
    // The group empties: its pick reads as unpicked.
    state.groups = [
      { id: "g-econ", name: "Economics", kind: "major", member_ids: [] },
    ];
    act(() =>
      tree.update(
        <FrappThemeProvider>
          <DirectoryScreen />
        </FrappThemeProvider>,
      ),
    );
    expect(sheet(tree).filter.groupId).toBeNull();
    // Clear all, through the rows that are on.
    act(() => {
      for (const row of filterSheet(tree).filters) {
        if (!row.isSort && row.value !== row.anyValue)
          row.onChange(row.anyValue);
      }
    });
    // The group gains its member back: the cleared filter stays cleared.
    state.groups = [
      { id: "g-econ", name: "Economics", kind: "major", member_ids: ["u-2"] },
    ];
    act(() =>
      tree.update(
        <FrappThemeProvider>
          <DirectoryScreen />
        </FrappThemeProvider>,
      ),
    );
    expect(sheet(tree).filter.groupId).toBeNull();
    expect(listed(tree)).toEqual(["Andre Silva", "Marcus Reid"]);
  });

  it("says the role list hasn't answered in the Role row's options", () => {
    state.rolesError = true;
    const note = sheetRow(render(), "role")!.optionsNote!;
    expect(note.text).toBe("Couldn't load roles.");
    note.onRetry!();
    expect(refetches.roles).toHaveBeenCalled();
  });

  it("hands the sheet the actives' roles (not Alumni) and years, newest first", () => {
    const tree = render();

    expect(sheet(tree).roles.map((r) => r.name)).toEqual([
      "Member",
      "Rush Chair",
    ]);
    expect(sheet(tree).years).toEqual([2028, 2027]);
  });

  it("narrows by role, year and status, and the chip counts what is set", () => {
    const tree = render();
    expect(activesFiltersChip(tree).props.label).toBe("Filters");

    pick(tree, { roleId: "r-rush" });
    expect(listed(tree)).toEqual(["Marcus Reid"]);
    expect(activesFiltersChip(tree).props.label).toBe("Filters · 1");
    expect(activesFiltersChip(tree).props.on).toBe(true);

    pick(tree, { roleId: null, graduationYear: 2028 });
    expect(listed(tree)).toEqual(["Andre Silva"]);

    pick(tree, { graduationYear: null, status: "pending" });
    expect(listed(tree)).toEqual(["Andre Silva"]);
    pick(tree, { status: "active", roleId: "r-member" });
    expect(listed(tree)).toEqual(["Marcus Reid"]);
    expect(activesFiltersChip(tree).props.label).toBe("Filters · 2");
  });

  it("says a filter miss in one line, with Clear filters", () => {
    const tree = render();
    pick(tree, { roleId: "r-rush", status: "pending" });

    const body = () =>
      list(tree).props.ListEmptyComponent as React.ReactElement<{
        children: React.ReactElement<{
          children: React.ReactNode;
          action?: { label: string; onPress: () => void };
        }>;
      }>;
    expect(body().props.children.props.children).toBe(
      "No actives match these filters.",
    );
    act(() => body().props.children.props.action!.onPress());
    expect(listed(tree)).toEqual(["Andre Silva", "Marcus Reid"]);
    expect(activesFiltersChip(tree).props.label).toBe("Filters");
  });

  it("offers the Phone app filter only with the chapter's reach, and narrows to who a push can't reach", () => {
    const tree = render();
    expect(sheet(tree).showPhoneReach).toBe(false);
    act(() => tree.unmount());

    state.phoneReach = {
      scope: "chapter",
      byUserId: new Map([
        [
          "u-1",
          {
            user_id: "u-1",
            state: "on",
            platform: "ios",
            last_opened_at: null,
          },
        ],
        [
          "u-2",
          {
            user_id: "u-2",
            state: "web_only",
            platform: null,
            last_opened_at: null,
          },
        ],
      ]),
    };
    const officer = render();
    expect(sheet(officer).showPhoneReach).toBe(true);
    pick(officer, { phoneReach: "unreachable" });
    expect(listed(officer)).toEqual(["Andre Silva"]);
    // The count line rides in the list's header, which the FlatList stand-in
    // doesn't draw, so it is rendered on its own.
    let header!: ReactTestRenderer;
    act(() => {
      header = create(
        <FrappThemeProvider>
          {list(officer).props.ListHeaderComponent as React.ReactElement}
        </FrappThemeProvider>,
      );
    });
    expect(screenText(header)).toContain(
      "1 of 2 members can't get notifications",
    );
  });

  it("drops a pick whose role no longer exists rather than empty the list", () => {
    const tree = render();
    pick(tree, { roleId: "r-deleted" });

    expect(sheet(tree).filter.roleId).toBeNull();
    expect(listed(tree)).toEqual(["Andre Silva", "Marcus Reid"]);
  });

  it("leaves a search and the Alumni tab unfiltered", () => {
    state.search = [CHARLES, MARCUS, ANDRE];
    const tree = render();
    pick(tree, { roleId: "r-rush" });

    act(() => chips(tree).onSelect("alumni"));
    expect(listed(tree)).toEqual([
      "Charles Whitmore III",
      "Daniel Kirkpatrick",
    ]);

    const field = inHeader(
      tree,
      (element) =>
        (element.type as unknown) === SearchFieldStandIn &&
        element.props.accessibilityLabel === "Search the directory",
    ) as { onChangeText: (text: string) => void };
    act(() => field.onChangeText("a"));
    expect(listed(tree)).toHaveLength(3);
  });

  it("offers the chapter's classes under its own word, and narrows by one", () => {
    state.classes = [
      { id: "pc-alpha", name: "Alpha" },
      { id: "pc-beta", name: "Beta" },
    ];
    state.vocabulary = { class: "Line" };
    state.members = [
      { ...ACTIVES[0]!, pledge_class_id: "pc-alpha" },
      { ...ACTIVES[1]!, pledge_class_id: "pc-beta" },
      CHARLES,
      DANIEL,
    ];
    const tree = render();

    expect(sheet(tree).classes.map((c) => c.name)).toEqual(["Alpha", "Beta"]);
    expect(sheet(tree).classWord).toBe("Line");
    pick(tree, { pledgeClassId: "pc-beta" });
    expect(listed(tree)).toEqual(["Andre Silva"]);
  });

  it("tells the sheet whether the role list has answered", () => {
    expect(sheet(render()).rolesStatus).toBe("ready");

    state.rolesError = true;
    expect(sheet(render()).rolesStatus).toBe("error");
  });

  it("refreshes the role list on a pull", async () => {
    const tree = render();
    const control = list(tree).props.refreshControl as React.ReactElement<{
      refresh: () => Promise<unknown>;
    }>;
    await act(async () => {
      await control.props.refresh();
    });
    expect(refetches.roles).toHaveBeenCalledWith({ cancelRefetch: true });
  });
});

/**
 * #3939, mobile: `spec/behavior/members.md` § Pledge class and order number.
 * Read-only here. The chip is the Actives tab's trailing chip, where the
 * Alumni tab carries Filters.
 */
describe("s13's pledge classes and fraternal order (#3939)", () => {
  const CLASSES = [
    { id: "pc-alpha", name: "Alpha" },
    { id: "pc-beta", name: "Beta" },
  ];
  // Andre is in the younger class, so name order and fraternal order differ.
  const WITH_CLASSES = [
    { ...MARCUS, pledge_class_id: "pc-alpha", order_number: 1 },
    { ...ANDRE, pledge_class_id: "pc-beta", order_number: 1 },
    CHARLES,
    DANIEL,
  ];

  function metaOf(tree: ReactTestRenderer, name: string) {
    return (list(tree).props.data as DirectoryRow[]).find(
      (row) => row.displayName === name,
    )?.meta;
  }

  /** Flip between name and the chapter's order, through the Sort row. */
  function toggleOrder(tree: ReactTestRenderer) {
    const on = sheetRow(tree, "sort")!.value !== "name";
    act(() => sortSheet(tree, "Sort").props.onSelect(on ? "name" : "order"));
  }

  it("shows a chapter with no classes and no numbers none of it", () => {
    const tree = render();

    expect(sortValue(tree)).toBeNull();
    expect(metaOf(tree, "Marcus Reid")).toBeNull();
  });

  it("names a member's class on their row", () => {
    state.classes = CLASSES;
    state.members = WITH_CLASSES;
    const tree = render();

    expect(metaOf(tree, "Marcus Reid")).toBe("Alpha");
    expect(metaOf(tree, "Andre Silva")).toBe("Beta");
  });

  // #5739: the sort is a row of the Filters sheet, never counted as a filter.
  it("puts the sort in the Filters sheet, uncounted", () => {
    state.classes = CLASSES;
    state.members = WITH_CLASSES;
    const tree = render();
    expect(sheetRow(tree, "sort")!.isSort).toBe(true);
    toggleOrder(tree);
    expect(activesFiltersChip(tree).props.label).toBe("Filters");
    expect(trailingChips(tree).map((c) => c.props.label)).toEqual(["Filters"]);
  });

  it("offers the sort under the chapter's own word, as typed, and lists by it", () => {
    state.classes = CLASSES;
    state.members = WITH_CLASSES;
    state.vocabulary = { order: "roll number" };
    const tree = render();

    expect(sortValue(tree)).toBe("Name");
    expect(sortSheet(tree, "Sort").props.options).toEqual([
      { value: "name", label: "Name" },
      { value: "order", label: "roll number" },
    ]);
    expect(listed(tree)).toEqual(["Andre Silva", "Marcus Reid"]);

    toggleOrder(tree);

    expect(sortValue(tree)).toBe("roll number");
    expect(listed(tree)).toEqual(["Marcus Reid", "Andre Silva"]);
    // Sorted by class, the rows still name it.
    expect(metaOf(tree, "Marcus Reid")).toBe("Alpha");

    toggleOrder(tree);
    expect(listed(tree)).toEqual(["Andre Silva", "Marcus Reid"]);
  });

  // #6529: a typed number no longer makes an order; classes do.
  it("doesn't offer the sort to a chapter that keeps numbers and no classes", () => {
    state.members = [
      { ...MARCUS, order_number: 2 },
      { ...ANDRE, order_number: 5 },
    ];
    const tree = render();

    // With Name the only order, the Sort row isn't drawn.
    expect(sortValue(tree)).toBeNull();
    expect(listed(tree)).toEqual(["Andre Silva", "Marcus Reid"]);
  });

  it("keeps the Alumni tab's trailing chip as Filters, and its list by name", () => {
    state.classes = CLASSES;
    state.members = WITH_CLASSES;
    const tree = render();
    toggleOrder(tree);

    act(() => chips(tree).onSelect("alumni"));

    expect(chips(tree).trailing!.props.label).toBe("Filters");
    expect(listed(tree)).toEqual([
      "Charles Whitmore III",
      "Daniel Kirkpatrick",
    ]);
  });

  function rerender(tree: ReactTestRenderer) {
    act(() =>
      tree.update(
        <FrappThemeProvider>
          <DirectoryScreen />
        </FrappThemeProvider>,
      ),
    );
  }

  it("waits for the class list: no sort and no names while it loads, though the roster has", () => {
    state.classes = CLASSES;
    state.members = WITH_CLASSES;
    state.classesPending = true;
    const tree = render();

    expect(listed(tree)).toEqual(["Andre Silva", "Marcus Reid"]);
    expect(sortValue(tree)).toBeNull();
    expect(metaOf(tree, "Marcus Reid")).toBeNull();

    state.classesPending = false;
    rerender(tree);
    expect(sortValue(tree)).not.toBeNull();
    expect(metaOf(tree, "Marcus Reid")).toBe("Alpha");
  });

  it("drops the sort and the class names when the class list can't be read", () => {
    state.classes = CLASSES;
    state.members = WITH_CLASSES;
    state.classesFailed = "never";
    const tree = render();

    expect(sortValue(tree)).toBeNull();
    expect(listed(tree)).toEqual(["Andre Silva", "Marcus Reid"]);
    expect(metaOf(tree, "Marcus Reid")).toBeNull();
  });

  it("keeps the list it has, and the sort, when a refresh of it fails", () => {
    state.classes = CLASSES;
    state.members = WITH_CLASSES;
    const tree = render();
    toggleOrder(tree);

    state.classesFailed = "refetch";
    rerender(tree);

    expect(sortValue(tree)).toBe("Fraternal order");
    expect(listed(tree)).toEqual(["Marcus Reid", "Andre Silva"]);
    expect(metaOf(tree, "Marcus Reid")).toBe("Alpha");
  });

  it("offers no sort when only alumni hold a number: it would sort nothing", () => {
    state.members = [MARCUS, ANDRE, { ...CHARLES, order_number: 3 }, DANIEL];
    const tree = render();

    expect(sortValue(tree)).toBeNull();
  });

  it("lists a search by name even while the sort is on", () => {
    state.classes = CLASSES;
    state.members = WITH_CLASSES;
    state.search = WITH_CLASSES.slice(0, 2);
    const tree = render();
    toggleOrder(tree);
    expect(listed(tree)).toEqual(["Marcus Reid", "Andre Silva"]);

    const field = inHeader(
      tree,
      (element) =>
        (element.type as unknown) === SearchFieldStandIn &&
        element.props.accessibilityLabel === "Search the directory",
    ) as { onChangeText: (text: string) => void };
    act(() => field.onChangeText("r"));

    expect(listed(tree)).toEqual(["Andre Silva", "Marcus Reid"]);
  });
});

describe("s13's member rows", () => {
  const ROW: DirectoryRow = {
    memberId: "m-u-1",
    userId: "u-1",
    displayName: "Marcus Reid",
    initials: "MR",
    meta: null,
    avatarUrl: null,
    pledgeClassId: null,
    orderNumber: null,
    fraternalPosition: null,
    firstName: null,
    lastName: null,
  };

  function pressableOf(onPress?: () => void) {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(
        <FrappThemeProvider>
          <MemberRow row={ROW} onPress={onPress} />
        </FrappThemeProvider>,
      );
    });
    return tree.root.find((node) => (node.type as unknown) === "Pressable");
  }

  // Every list row answers a press the same way (`usePressFeedback`); these
  // rows used to give none at all.
  it("ripples on Android and lifts on iOS while held, never fading", () => {
    const row = pressableOf(vi.fn());
    const held = Object.assign(
      {},
      ...[row.props.style({ pressed: true })].flat(Infinity),
    ) as Record<string, unknown>;

    expect(row.props.android_ripple?.color).toMatch(/^rgba\(/);
    // The suite's react-native stub runs as iOS.
    expect(held.backgroundColor).toBe(signetDarkTokens.color.surface.surface1);
    expect(held).not.toHaveProperty("opacity");
  });

  // The row pads itself by `sm` and bleeds that same `sm` into the screen
  // gutter, as Chat home's channel rows do: without the padding the ripple
  // and lift stop flush at the avatar and text, and without the bleed the
  // content moves off the gutter line.
  it("bleeds its own padding into the screen gutter", () => {
    const row = pressableOf(vi.fn());
    const resting = Object.assign(
      {},
      ...[row.props.style({ pressed: false })].flat(Infinity),
    ) as Record<string, unknown>;

    expect(resting.paddingHorizontal).toBe(signetDarkTokens.spacing.sm);
    expect(resting.marginHorizontal).toBe(-signetDarkTokens.spacing.sm);
  });

  it("gives a row with nothing to open no feedback", () => {
    const row = pressableOf(undefined);
    expect(row.props.android_ripple).toBeUndefined();
    expect(JSON.stringify(row.props.style({ pressed: true }))).not.toContain(
      signetDarkTokens.color.surface.card,
    );
  });
});

describe("s13's loading state", () => {
  // components.md §10: the skeleton is the rows it becomes, on the row's own
  // frame and hairline, with the avatar's circle where the initials land.
  it("draws member rows on the member row's frame", () => {
    let real!: ReactTestRenderer;
    let skeleton!: ReactTestRenderer;
    act(() => {
      real = create(
        <FrappThemeProvider>
          <MemberRow
            row={{
              memberId: "m-1",
              userId: "u-1",
              displayName: "Marcus Reid",
              initials: "MR",
              meta: null,
              avatarUrl: null,
              pledgeClassId: null,
              orderNumber: null,
              fraternalPosition: null,
              firstName: null,
              lastName: null,
            }}
            onPress={vi.fn()}
          />
        </FrappThemeProvider>,
      );
      skeleton = create(
        <FrappThemeProvider>
          <MemberListSkeleton label="Loading chapter members" rows={2} />
        </FrappThemeProvider>,
      );
    });
    const flat = (style: unknown) =>
      Object.assign({}, ...[style].flat(Infinity)) as Record<string, unknown>;
    const pressable = real.root.find(
      (node) => (node.type as unknown) === "Pressable",
    );
    const realRow = flat(pressable.props.style({ pressed: false }));
    const [region, firstRow] = skeleton.root.findAllByType("View" as never);

    expect(region!.props.accessibilityRole).toBe("progressbar");
    expect(region!.props.accessibilityLabel).toBe("Loading chapter members");
    const row = flat(firstRow!.props.style);
    for (const key of [
      "paddingVertical",
      "paddingHorizontal",
      "marginHorizontal",
      "minHeight",
      "borderBottomWidth",
      "gap",
    ]) {
      expect(row[key]).toBe(realRow[key]);
    }
    const [avatar] = skeleton.root.findAllByType("Animated.View" as never);
    expect(flat(avatar!.props.style).width).toBe(40);
    expect(flat(avatar!.props.style).borderRadius).toBe(20);
  });
});

describe("s13's loading label", () => {
  // writing.md §7: the skeleton is named for the list that loads. A search
  // looks across both lists, so it names neither tab's.
  const label = (tree: ReactTestRenderer) =>
    (
      list(tree).props.ListEmptyComponent as React.ReactElement<{
        label: string;
      }>
    ).props.label;

  it("marks the Directory fully shown for Sentry once the members answer (#4342)", () => {
    state.pending = true;
    const loading = render();
    expect(loading.root.findByType(ScreenReady).props.ready).toBe(false);
    act(() => loading.unmount());

    state.pending = false;
    const loaded = render();
    expect(loaded.root.findByType(ScreenReady).props.ready).toBe(true);
    act(() => loaded.unmount());

    // No chapter: its reads never go out, so the query stays pending for good.
    state.pending = true;
    state.chapterId = null;
    const noChapter = render();
    expect(noChapter.root.findByType(ScreenReady).props.ready).toBe(true);
    act(() => noChapter.unmount());
  });

  it("names the tab's list, or the search", () => {
    state.pending = true;
    const tree = render();
    expect(label(tree)).toBe("Loading chapter members");

    act(() => chips(tree).onSelect("alumni"));
    expect(label(tree)).toBe("Loading alumni directory");

    const field = inHeader(
      tree,
      (element) =>
        (element.type as unknown) === SearchFieldStandIn &&
        element.props.accessibilityLabel === "Search the directory",
    ) as { onChangeText: (text: string) => void };
    act(() => field.onChangeText("r"));
    expect(label(tree)).toBe("Searching chapter members");
  });
});

describe("s13's frame (#2485)", () => {
  it("takes the top safe-area inset itself, since no navigator header does", () => {
    // s13 opts out of ScreenShell for its FlatList, so it can't inherit the
    // shell's edges.
    const tree = render();
    const frame = tree.root.findByType(
      "SafeAreaView" as unknown as React.ElementType,
    );

    expect(frame.props.edges).toContain("top");
  });

  it("marks its title as the screen's heading, which no header supplies now", () => {
    const tree = render();
    const title = inHeader(
      tree,
      (element) => element.props.accessibilityRole === "header",
    );

    expect(title.children).toBe("Directory");
    // The same headline as every ScreenShell title: s13's own header spreads
    // the shell's screenTitleStyle because its body is a FlatList.
    expect(title.style).toEqual(
      expect.objectContaining({
        ...typeRole(getSignetTokens().typography.role.headline),
        letterSpacing: -0.3,
      }),
    );
  });
});

/** #3022. s13 draws its own header, so it draws the board's `‹ You` itself. */
describe("s13's back row (#3022)", () => {
  it("pins ‹ You above the title, outside the scrolling list", () => {
    const tree = render();
    // Pinned like every screen's capsule, so it never scrolls away: it sits
    // before the list in the tree, and the list's header starts at the title.
    expectBackRow(tree, "You", "/you");
    expect(screenText(tree).startsWith("You")).toBe(true);
    let header!: ReactTestRenderer;
    act(() => {
      header = create(
        <FrappThemeProvider>
          {list(tree).props.ListHeaderComponent}
        </FrappThemeProvider>,
      );
    });
    expect(screenText(header).startsWith("Directory")).toBe(true);
    header.unmount();
    tree.unmount();
  });
});

/** Owner ask 2026-11-06: the phone had no way in to invite. */
describe("s13's Invite members button", () => {
  function inviteButton(tree: ReactTestRenderer) {
    return tree.root.findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        node.props.accessibilityLabel === "Invite members",
    );
  }

  it("is drawn only for a role that can invite", () => {
    const member = render();
    expect(inviteButton(member)).toHaveLength(0);
    member.unmount();

    state.permissions = ["members:invite"];
    const president = render();
    expect(inviteButton(president)).toHaveLength(1);
    president.unmount();
  });

  it("opens Invite members with ‹ Directory under it", () => {
    state.permissions = ["*"];
    const tree = render();
    const push = vi.mocked(useRouter().push);
    push.mockClear();
    act(() => inviteButton(tree)[0].props.onPress());
    expect(push).toHaveBeenCalledWith({
      pathname: "/invite",
      params: { from: "directory" },
    });
    tree.unmount();
  });

  it("pads the list so the last row clears the button", () => {
    const without = render();
    const bottom = (tree: ReactTestRenderer) =>
      (
        list(tree).props.contentContainerStyle as { paddingBottom?: number }[]
      ).reduce((sum, style) => sum + (style?.paddingBottom ?? 0), 0);
    const plain = bottom(without);
    without.unmount();
    state.permissions = ["members:invite"];
    const withButton = render();
    expect(bottom(withButton)).toBeGreaterThan(plain);
    withButton.unmount();
  });
});

/**
 * #5568 (Paul, 2026-11-19): one layout, rows, as iOS Contacts and Slack's
 * member directory list people; the List | Grid round of #4175 came out under
 * the ban on view switchers. A row pushes the member's profile screen, and
 * the chips above the list light quietly, so the rows read louder.
 */
describe("s13's rows, profile and quiet chips (#5568)", () => {
  const row = (n: number): DirectoryRow => ({
    memberId: `m-${n}`,
    userId: `u-${n}`,
    displayName: `Member ${n}`,
    initials: "M",
    meta: n === 1 ? "Treasurer · CS '27" : null,
    avatarUrl: null,
    pledgeClassId: null,
    orderNumber: null,
    fraternalPosition: null,
    firstName: null,
    lastName: null,
  });

  function renderNode(node: React.ReactElement): ReactTestRenderer {
    let tree!: ReactTestRenderer;
    act(() => {
      tree = create(<FrappThemeProvider>{node}</FrappThemeProvider>);
    });
    return tree;
  }

  const pressables = (tree: ReactTestRenderer) =>
    tree.root.findAll((node) => (node.type as unknown) === "Pressable");

  it("draws no List | Grid control, and hands the list rows, not lines", () => {
    const tree = render();
    expect(() =>
      inHeader(tree, (element) => element.props.screen === "directory"),
    ).toThrow("not in the list header");
    expect(list(tree).props.numColumns).toBeUndefined();
    expect(listed(tree).length).toBeGreaterThan(0);
  });

  it("pushes the member's profile screen when a row is tapped", () => {
    const push = vi.mocked(useRouter().push);
    push.mockClear();
    const tree = render();
    const renderItem = list(tree).props.renderItem as (info: {
      item: DirectoryRow;
      index: number;
    }) => React.ReactElement;
    const first = (list(tree).props.data as DirectoryRow[])[0]!;
    const item = renderNode(renderItem({ item: first, index: 0 }));
    act(() => pressables(item)[0]!.props.onPress());
    expect(push).toHaveBeenCalledWith({
      pathname: "/member",
      params: { userId: first.userId },
    });
  });

  it("lights the Filters chip quietly", () => {
    const tree = render();
    const beside = trailingChips(tree);
    expect(beside.length).toBeGreaterThan(0);
    for (const chip of beside) expect(chip.props.quiet).toBe(true);
  });

  it("draws the Alumni tab's Filters chip quiet too", () => {
    const tree = render();
    act(() => chips(tree).onSelect("alumni"));
    expect(chips(tree).trailing!.props).toMatchObject({
      label: "Filters",
      quiet: true,
    });
  });

  it("draws Add roles quiet", () => {
    state.pickable = [{ id: "r-im", name: "Intramurals" }] as never;
    const tree = render();
    expect(
      inHeader(tree, (element) => element.props.label === "Add roles"),
    ).toMatchObject({ quiet: true });
  });

  it("marks the viewer's own row with the addressed overlay, its content unmoved (#5579)", () => {
    const standing: RowStanding = {
      rank: 1,
      tied: 2,
      showsRank: true,
      figure: "12 points",
      period: "This semester",
      isViewer: true,
    };
    const own = renderNode(
      <MemberRow row={row(1)} standing={standing} onPress={vi.fn()} />,
    );
    expect(
      own.root.findAllByProps({ testID: "directory-own-row" }),
    ).not.toHaveLength(0);
    // The tie said once, beside the total of the row that carries the place.
    const text = JSON.stringify(own.toJSON());
    expect(text).toContain("#1");
    expect(text).toContain(" · 2 tied");

    const other = renderNode(
      <MemberRow
        row={row(2)}
        standing={{ ...standing, isViewer: false, showsRank: false }}
        onPress={vi.fn()}
      />,
    );
    expect(
      other.root.findAllByProps({ testID: "directory-own-row" }),
    ).toHaveLength(0);
    const otherText = JSON.stringify(other.toJSON());
    expect(otherText).not.toContain('"#1"');
    // Drawn once; the row still says the tie aloud.
    expect(otherText).not.toContain(" · 2 tied");
    expect(otherText).toContain("tied with 1 other");
  });

  it("names a row with its member's words", () => {
    const rowTree = renderNode(<MemberRow row={row(1)} onPress={vi.fn()} />);
    expect(pressables(rowTree)[0]!.props.accessibilityLabel).toBe(
      memberPressLabel(row(1)),
    );
  });
  /**
   * #4137: the row carries the member's custom status line under the name and
   * their presence dot on the avatar, as web's Directory row and the member
   * sheet do (`components.md` § Chat member list: "The Directory row carries the
   * same line under the name"). Nothing until presence has synced: no dot, no
   * claim of Offline.
   */
  describe("Directory row presence and status line (#4137)", () => {
    const AWAY = { status: "idle" as const, line: "At practice till 6" };

    /** Chapter presence synced, with every member Idle on AWAY's line. */
    function syncAway() {
      act(() =>
        setChapterPresence({
          statusOf: () => AWAY.status,
          lineOf: () => AWAY.line,
          isReady: true,
        }),
      );
    }

    afterEach(() => {
      act(() => setChapterPresence(PRESENCE_NOT_READY));
    });

    it("draws the status line under the name and the dot on the avatar", () => {
      syncAway();
      const tree = renderNode(<MemberRow row={row(1)} onPress={vi.fn()} />);
      const text = screenText(tree);
      expect(text).toContain("At practice till 6");
      expect(text.indexOf("Member 1")).toBeLessThan(
        text.indexOf("At practice till 6"),
      );
      expect(
        tree.root.findAll(
          (node) => node.props.testID === "member-presence-idle",
        ),
      ).not.toHaveLength(0);
      expect(pressables(tree)[0]!.props.accessibilityLabel).toBe(
        memberPressLabel(row(1), AWAY),
      );
    });

    it("speaks presence and the status line before the meta line", () => {
      expect(memberPressLabel(row(1), AWAY)).toBe(
        "View Member 1's profile, Idle, At practice till 6, Treasurer · CS '27",
      );
    });

    it("draws neither before presence has synced", () => {
      const tree = renderNode(<MemberRow row={row(1)} onPress={vi.fn()} />);
      expect(screenText(tree)).not.toContain("At practice");
      expect(
        tree.root.findAll((node) =>
          String(node.props.testID ?? "").startsWith("member-presence-"),
        ),
      ).toHaveLength(0);
    });

    it("asks to search members, led by the lens, as web's search does", () => {
      const field = inHeader(
        render(),
        (element) =>
          (element.type as unknown) === SearchFieldStandIn &&
          element.props.accessibilityLabel === "Search the directory",
      ) as { placeholder: string; searchGlyph?: boolean };
      expect(field.placeholder).toBe("Search members");
      expect(field.searchGlyph).toBe(true);
    });

    describe("from the screen's chapter presence", () => {
      afterEach(() => {
        act(() => setChapterPresence(PRESENCE_NOT_READY));
      });

      function renderedItem(tree: ReturnType<typeof render>) {
        const renderItem = list(tree).props.renderItem as (info: {
          item: unknown;
          index: number;
        }) => React.ReactElement;
        const item = (list(tree).props.data as unknown[])[0];
        return renderNode(renderItem({ item, index: 0 }));
      }

      function presenceDots(tree: ReturnType<typeof renderNode>) {
        return tree.root.findAll((node) =>
          String(node.props.testID ?? "").startsWith("member-presence-"),
        );
      }

      it("hands each row its member's dot and status line once synced", () => {
        act(() =>
          setChapterPresence({
            statusOf: () => "idle",
            lineOf: () => "At practice till 6",
            isReady: true,
          }),
        );
        const item = renderedItem(render());
        expect(screenText(item)).toContain("At practice till 6");
        expect(presenceDots(item)).not.toHaveLength(0);
      });

      it("draws no Offline dot before the first sync", () => {
        // Unsynced, the store answers "offline" for everyone; the screen must
        // not pass that on as a fact.
        act(() => setChapterPresence(PRESENCE_NOT_READY));
        expect(presenceDots(renderedItem(render()))).toHaveLength(0);
      });
    });

    /**
     * #4633: a row reads its own member's presence, so a heartbeat, or
     * another member's change, re-renders no row but that member's.
     */
    it("re-renders a row only when its own member's presence changes", () => {
      const status: Record<string, "online" | "idle"> = {
        "u-1": "online",
        "u-2": "online",
      };
      const lines: Record<string, string> = {};
      const publish = () =>
        act(() =>
          setChapterPresence({
            statusOf: (id) => status[id] ?? "offline",
            lineOf: (id) => lines[id] ?? null,
            isReady: true,
          }),
        );
      publish();
      const commits = vi.fn();
      const profiled = renderNode(
        <React.Profiler id="row" onRender={commits}>
          <MemberRow row={row(1)} onPress={vi.fn()} />
        </React.Profiler>,
      );
      const mounted = commits.mock.calls.length;

      // A heartbeat re-publish with nothing changed, then another member's.
      publish();
      status["u-2"] = "idle";
      publish();
      expect(commits).toHaveBeenCalledTimes(mounted);

      // This member's own change does reach the row: its status, then its
      // line alone.
      status["u-1"] = "idle";
      publish();
      expect(commits).toHaveBeenCalledTimes(mounted + 1);
      expect(screenText(profiled)).not.toContain("At practice");
      lines["u-1"] = "At practice till 6";
      publish();
      expect(commits).toHaveBeenCalledTimes(mounted + 2);
      expect(screenText(profiled)).toContain("At practice till 6");
    });

    it("re-renders nothing above the rows on a presence change", () => {
      const commits = vi.fn();
      renderNode(
        <React.Profiler id="screen" onRender={commits}>
          <DirectoryScreen />
        </React.Profiler>,
      );
      const mounted = commits.mock.calls.length;
      // A heartbeat and a member's change: the screen root reads no presence,
      // so neither commits it (each row reads its own, #4633).
      for (const status of ["online", "idle"] as const) {
        act(() =>
          setChapterPresence({
            statusOf: () => status,
            lineOf: () => null,
            isReady: true,
          }),
        );
      }
      expect(commits).toHaveBeenCalledTimes(mounted);
    });
  });
});

describe("Add roles on the Directory (#4958, placement provisional)", () => {
  const addRoles = (tree: ReactTestRenderer) =>
    inHeader(tree, (element) => element.props.label === "Add roles");

  it("offers Add roles when the chapter has roles members pick", () => {
    state.pickable = [{ id: "im", name: "Intramurals", held: false }];
    const tree = render();
    expect(addRoles(tree).accessibilityRole).toBe("button");
  });

  it("offers nothing in a chapter with none", () => {
    const tree = render();
    expect(() => addRoles(tree)).toThrow("not in the list header");
  });
});

describe("s13 standings (#5950)", () => {
  beforeEach(() => {
    state.modules = { points: true, hours: true };
  });

  it("offers the standings in the Sort sheet while their modules are on", () => {
    const tree = render();
    expect(sortSheet(tree, "Sort").props.options.map((o) => o.label)).toEqual([
      "Name",
      "Most points",
      "Most service hours",
    ]);
  });

  it("ranks the actives by points this semester, highest first, with their place", () => {
    state.boards.points = { "u-2": 30, "u-1": 12 };
    const tree = render();
    act(() => sortSheet(tree, "Sort").props.onSelect("points"));

    expect(standingsAsked.at(-1)).toEqual(["points", "semester"]);
    expect(sortValue(tree)).toBe("Most points");
    expect(listed(tree)).toEqual(["Andre Silva", "Marcus Reid"]);
    // The period is a row under Sort, uncounted, and the standing stays in
    // sight under the search with the sheet closed, as web's count line.
    expect(sheetRow(tree, "period")!.isSort).toBe(true);
    expect(
      inHeader(
        tree,
        (el) => el.props.children === "Most points · This semester",
      ),
    ).toBeTruthy();
    act(() => sortSheet(tree, "Period").props.onSelect("all"));
    expect(standingsAsked.at(-1)).toEqual(["points", "all"]);
  });

  it("leads each row with its place and ends it with the period's total", () => {
    state.boards.points = { "u-2": 30, "u-1": 12 };
    const tree = render();
    act(() => sortSheet(tree, "Sort").props.onSelect("points"));
    const renderItem = list(tree).props.renderItem as (info: {
      item: DirectoryRow;
      index: number;
    }) => React.ReactElement<{ standing?: unknown }>;
    const rows = list(tree).props.data as DirectoryRow[];
    expect(renderItem({ item: rows[0]!, index: 0 }).props.standing).toEqual({
      rank: 1,
      tied: 1,
      showsRank: true,
      figure: "30 points",
      period: "This semester",
      isViewer: false,
    });
    // Marcus is the viewer here.
    expect(
      renderItem({ item: rows[1]!, index: 1 }).props.standing,
    ).toMatchObject({ rank: 2, isViewer: true });
  });

  it("draws a tied place's number once, and says the tie on each row (#5579)", () => {
    state.boards.points = { "u-2": 12, "u-1": 12 };
    const tree = render();
    act(() => sortSheet(tree, "Sort").props.onSelect("points"));
    const renderItem = list(tree).props.renderItem as (info: {
      item: DirectoryRow;
      index: number;
    }) => React.ReactElement<{ standing?: RowStanding; row: DirectoryRow }>;
    const rows = list(tree).props.data as DirectoryRow[];
    const [first, second] = [0, 1].map(
      (index) => renderItem({ item: rows[index]!, index }).props.standing!,
    );
    expect(first).toMatchObject({ rank: 1, tied: 2, showsRank: true });
    expect(second).toMatchObject({ rank: 1, tied: 2, showsRank: false });
    expect(memberPressLabel(rows[1]!, undefined, undefined, second)).toMatch(
      /^Ranked 1, tied with 1 other, /,
    );
  });

  it("opens on the standing a link names", () => {
    vi.mocked(useLocalSearchParams).mockReturnValueOnce({ sort: "points" });
    const tree = render();
    expect(sortValue(tree)).toBe("Most points");
  });

  it("offers no standing whose module is off", () => {
    state.modules = { points: false, hours: true };
    const tree = render();
    expect(sortSheet(tree, "Sort").props.options.map((o) => o.label)).toEqual([
      "Name",
      "Most service hours",
    ]);
  });

  it("draws no rows, and says so, when the standings don't load", () => {
    state.standingsError = true;
    const tree = render();
    act(() => sortSheet(tree, "Sort").props.onSelect("points"));
    expect(listed(tree)).toEqual([]);
  });
});
