import type { SemesterArchive } from "./use-semesters";

/**
 * For specs only: what web's Semester spec
 * (`apps/web/frapp/settings/semester-page.spec.tsx`) and the phone's
 * (`apps/mobile/frapp/settings/semester-screen.spec.tsx`) both build: two
 * archived semesters, an officer's permissions, and the stand-in for
 * `@repo/hooks/use-semesters`. A `.ts` file, like `rush-fixtures.ts`, so
 * the apps' specs can import it (`@repo/hooks/semester-fixtures`); no
 * product code does.
 *
 * A `vi.mock` factory is hoisted above the spec's imports, so one that uses
 * `semestersModuleMock` imports this file inside itself (`await import(...)`).
 */

/** Who can start a new semester and promote with it. */
export const SEMESTER_OFFICER = [
  "members:view",
  "semester:rollover",
  "roles:manage",
];

export const SPRING_2026: SemesterArchive = {
  id: "a1",
  label: "Spring 2026",
  start_date: "2026-01-12",
  end_date: "2026-05-09",
  created_at: "2026-05-10T12:00:00.000Z",
};

export const FALL_2025: SemesterArchive = {
  id: "a0",
  label: "Fall 2025",
  start_date: "2025-08-25",
  end_date: "2025-12-13",
  created_at: "2025-12-14T12:00:00.000Z",
};

/**
 * `@repo/hooks/use-semesters` read from the spec's state, which its
 * `vi.hoisted` block holds. The draft rule reads it at its own path, past
 * the `@repo/hooks` barrel, so this is the module the spec mocks.
 */
export function semestersModuleMock(state: {
  data: SemesterArchive[] | undefined;
  isError: boolean;
  fetchStatus: "idle" | "fetching" | "paused";
  refetch: unknown;
  rollover: unknown;
  rolloverPending?: boolean;
}) {
  return {
    useSemesters: () => ({
      data: state.data,
      isError: state.isError,
      fetchStatus: state.fetchStatus,
      refetch: state.refetch,
    }),
    useSemesterRollover: () => ({
      mutateAsync: state.rollover,
      isPending: state.rolloverPending ?? false,
    }),
  };
}
