import type { DirectoryRow } from "./use-directory";

/**
 * For specs only: a Directory row and a whole `useDirectory` answer, as web's
 * `directory-page.spec.tsx` and the phone's `directory-screen.spec.tsx` both
 * stand them in (`@repo/hooks/directory-fixtures`); no product code does.
 * Each spec passes its own mock maker (`vi.fn`) and keeps what differs as
 * overrides.
 */

/** A row of the list: a member with a name, every mark off. */
export function directoryRowFixture(
  userId: string,
  name: string,
  extra: Partial<DirectoryRow> = {},
): DirectoryRow {
  return {
    member: { id: `m-${userId}`, user_id: userId } as DirectoryRow["member"],
    name,
    line: null,
    columns: { office: null, className: null, year: null },
    emailLocked: false,
    missingBase: false,
    lineReady: true,
    pending: false,
    rank: null,
    tied: 0,
    figure: null,
    own: false,
    ...extra,
  };
}

/**
 * The three rows the specs draw: one with a line, one pending, one whose
 * line is still being worked out. `over` adds to each by its place.
 */
export function directoryRowsFixture(
  over: readonly Partial<DirectoryRow>[] = [],
): DirectoryRow[] {
  return [
    directoryRowFixture("u1", "Aaron Blake", {
      line: "Spring 2025",
      columns: { office: null, className: "Spring 2025", year: null },
      ...over[0],
    }),
    directoryRowFixture("u2", "Andre Whitfield", {
      pending: true,
      line: "New Member",
      columns: { office: "New Member", className: null, year: null },
      ...over[1],
    }),
    directoryRowFixture("u3", "Ben Castillo", { lineReady: false, ...over[2] }),
  ];
}

/**
 * A ready Directory of Actives sorted by name: 47 actives, 212 alumni and
 * 3 invited, nothing the viewer may do, no filters and no search. `shown`
 * and `total` count `rows`, whatever `overrides` then puts in their place.
 */
export function directoryFixture(
  {
    fn,
    rows = directoryRowsFixture(),
    showRole = fn(),
    setQuery = fn(),
  }: {
    fn: () => unknown;
    rows?: readonly DirectoryRow[];
    showRole?: unknown;
    setQuery?: unknown;
  },
  overrides: Record<string, unknown> = {},
) {
  return {
    status: "ready",
    error: null,
    retry: fn(),
    read: { data: [] },
    chapterName: "Northfield",
    classWord: "Pledge class",
    orderWord: "Fraternal order",
    split: false,
    labels: { actives: "Members", newMembers: "New members" },
    counts: { actives: 47, newMembers: 0, alumni: 212, all: 47, invited: 3 },
    asked: null,
    can: {
      invite: false,
      giveRole: false,
      order: false,
      seesPhoneReach: false,
      copyEmails: false,
    },
    order: {
      can: false,
      draggable: false,
      saving: false,
      error: null,
      drop: fn(),
    },
    modules: { points: true, service: true },
    roles: [],
    includes: () => true,
    givableRoles: [],
    givableRolesFor: () => [],
    takeableRolesFor: () => [],
    rowFor: (userId: string) =>
      rows.find((row) => row.member.user_id === userId) ?? null,
    sort: "name:asc",
    sortOptions: [
      { value: "name:asc", label: "Name", says: "Sorted by name" },
      { value: "office", label: "Office", says: "Sorted by office" },
    ],
    standing: null,
    filters: [],
    filterCount: 0,
    clearFilters: fn(),
    showRole,
    shown: rows.length,
    total: rows.length,
    emails: { text: "", count: 0, hidden: 0, missing: 0, coming: false },
    rows,
    offices: [],
    classSections: [],
    search: {
      query: "",
      setQuery,
      on: false,
      words: [],
      loading: false,
      isError: false,
      retry: fn(),
      actives: [],
      alumni: [],
    },
    invited: { status: "ready", waiting: [], recent: [] },
    ...overrides,
  };
}
