/**
 * For specs only: your Profile's Points and Hours as web's and the phone's
 * `profile-records.spec.tsx` both read them (#6454, 3D6, #7438). The apps
 * import it (`@repo/hooks/profile-records-fixtures`); no product code does.
 */

/** One row of `GET /v1/service-hours/me`, pending and an hour long unless overridden. */
function serviceEntryFixture(overrides: Record<string, unknown>) {
  return {
    id: "e",
    date: "2026-11-22",
    duration_minutes: 60,
    description: "Campus cleanup",
    status: "PENDING",
    proof_path: null,
    reviewed_by: null,
    review_comment: null,
    created_at: "2026-11-22T18:00:00",
    ...overrides,
  };
}

/**
 * Maya's service entries: one waiting with its proof, one Luke approved,
 * and one he said no to, in his words.
 */
export function serviceEntriesFixture() {
  return [
    serviceEntryFixture({ id: "wait", proof_path: "p/1.jpg" }),
    serviceEntryFixture({
      id: "ok",
      date: "2026-11-14",
      duration_minutes: 120,
      description: "Food bank shift",
      status: "APPROVED",
      reviewed_by: "u-luke",
    }),
    serviceEntryFixture({
      id: "no",
      date: "2026-11-01",
      description: "Tabling for the toy drive",
      status: "REJECTED",
      reviewed_by: "u-luke",
      review_comment: "The toy drive table was a chapter event.",
      proof_path: "p/2.jpg",
    }),
  ];
}

/**
 * The reads both Profile specs give `vi.mock("@repo/hooks")`: who you are,
 * Luke's name, your status, 164 points with three lines behind them, three
 * hours approved of a five-hour goal, six and a half studied this semester
 * with none owed, and the service entries and writes from `source`, read when
 * they are called. Import it inside the mock's factory (`await import(...)`),
 * which is hoisted above the spec's own imports; `viewerId` is read lazily
 * for the same reason.
 */
export function profileRecordsMocks(
  source: {
    permissions: string[];
    workflows: { key: string; enabled: boolean }[] | undefined;
    entries: Record<string, unknown>[];
    /** The numbers at the top are still on their way. */
    standingComing?: boolean;
    /** The numbers didn't load; this asks for one of them again. */
    numbersRetry?: () => void;
    create: (...args: never[]) => unknown;
    remove: (...args: never[]) => unknown;
    proofUrl: (...args: never[]) => unknown;
  },
  viewerId: () => string,
) {
  const error = { statusCode: 500 };
  const failed = () =>
    source.numbersRetry && {
      data: undefined,
      error,
      isError: true,
      errorUpdateCount: 1,
      failureCount: 1,
      fetchStatus: "idle",
      isFetching: false,
      refetch: source.numbersRetry,
    };
  return {
    useMemberByUserId: () => ({ data: undefined }),
    useMemberDisplayNames: () => ({
      avatarFor: () => null,
      avatarTintFor: () => null,
      nameFor: (id: string) => (id === "u-luke" ? "Luke Anders" : null),
    }),
    useUserSettings: () => ({ data: { status: "online" } }),
    useUpdateUserSettings: () => ({ mutate: () => {}, isPending: false }),
    useActiveChapterId: () => "chapter-1",
    useRequestAvatarUploadUrl: () => ({ mutateAsync: async () => undefined }),
    useConfirmAvatar: () => ({ mutateAsync: async () => undefined }),
    useRemoveAvatar: () => ({ mutate: () => {} }),
    useViewerUserId: () => viewerId(),
    usePermissionList: () => source.permissions,
    useOrgConfig: () => ({
      data: source.workflows ? { workflows: source.workflows } : undefined,
    }),
    useMyPoints: () =>
      failed() ?? {
        data: {
          balance: 164,
          transactions: [
            {
              id: "t1",
              amount: 10,
              category: "ATTENDANCE",
              description: "Chapter meeting",
              metadata: { event_id: "ev-1" },
              created_at: "2026-11-29T20:00:00",
            },
            {
              id: "t2",
              amount: -5,
              category: "FINE",
              description: "Missed house cleanup",
              created_at: "2026-11-21T15:00:00",
            },
            {
              id: "t3",
              amount: 2,
              category: "SERVICE",
              description: "Food bank shift",
              metadata: { service_entry_id: "ok" },
              created_at: "2026-11-15T10:00:00",
            },
          ],
        },
        isError: false,
      },
    useActivityStanding: () =>
      failed() ??
      (source.standingComing
        ? { data: undefined, failureCount: 0, fetchStatus: "fetching" }
        : {
            data: {
              points: { total: 164, rank: 3, ranked: 23, tied: 1, goal: null },
              required_events: null,
              service: {
                approved_minutes: 180,
                pending_minutes: 60,
                goal_minutes: 300,
              },
              study: {
                minutes: 120,
                week_start: "",
                goal_minutes: null,
                semester_minutes: 390,
                owed: null,
              },
              unavailable: [],
            },
          }),
    useServiceEntries: () => ({ data: source.entries, isError: false }),
    useCreateServiceEntry: () => ({ mutateAsync: source.create }),
    useDeleteServiceEntry: () => ({ mutate: source.remove, isPending: false }),
    useGetServiceProofUrl: () => ({
      mutate: source.proofUrl,
      mutateAsync: source.proofUrl,
      isPending: false,
    }),
  };
}
