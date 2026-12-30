/**
 * The posted-minutes line reaching Schedule through the hooks both Calendars
 * mount (3B12, #7290; R7Phones): `useCalendarData` reads the chapter's
 * minutes (while the meetings module is on) and the viewer's tasks, and
 * `useCalendarSchedule` draws the line on the meeting's row. The rules
 * themselves are `calendar-view.spec.ts`'s and `calendar-tasks.spec.ts`'s;
 * this is the wiring between the reads and the rows.
 */
import { renderHook } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localIsoDate } from "@repo/formatting";
import {
  eventsInScope,
  useCalendarData,
  useCalendarSchedule,
} from "./calendar-view";
import { KeptShellContextProvider, keptShellFrom } from "./kept-shell";

const ME = "user-me";
// Built from local parts, so the days hold in any time zone.
const NOW = new Date(2026, 11, 3, 12, 0);
const MEETING_DAY = localIsoDate(new Date(2026, 11, 1, 12, 0));

const reads = vi.hoisted(() => ({
  meetingsOn: true,
  meetings: [] as unknown[],
  tasks: [] as unknown[] | undefined,
  tasksFetchStatus: "fetching",
  tasksFailures: 0,
  events: [] as unknown[] | undefined,
  eventsFailed: false,
  visits: undefined as unknown[] | undefined,
}));

const answered = (data: unknown) => ({
  data,
  isError: false,
  isFetching: false,
  refetch: vi.fn(),
});

// The chapter's word for points (#7551): "points" unless a test sets its own.
const pointWords = vi.hoisted(() => ({
  current: { point: "point", points: "points" },
}));
vi.mock("@repo/hooks/use-point-words", () => ({
  usePointWords: () => pointWords.current,
  pointWordsOf: () => pointWords.current,
}));

vi.mock("./use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-events")>()),
  useEvents: () => ({
    ...answered(reads.events),
    isError: reads.eventsFailed,
  }),
}));
vi.mock("./use-council-visits", () => ({
  useCouncilVisits: () => ({ data: reads.visits }),
}));
vi.mock("./use-event-types", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-event-types")>()),
  useEventTypes: () => answered([]),
}));
vi.mock("./use-tasks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-tasks")>()),
  useTasks: () => ({
    ...answered(reads.tasks),
    isPending: reads.tasks === undefined,
    fetchStatus: reads.tasksFetchStatus,
    failureCount: reads.tasksFailures,
    errorUpdateCount: 0,
  }),
}));
vi.mock("./use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-meetings")>()),
  // Answers only when the module gate lets it read.
  useMeetings: (options: { enabled?: boolean } = {}) =>
    answered(options.enabled === false ? undefined : reads.meetings),
}));
vi.mock("./chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./chapter-gates")>()),
  useMeetingsOn: () => reads.meetingsOn,
}));
vi.mock("./use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-user")>()),
  useViewerUserId: () => ME,
}));
vi.mock("./use-frapp-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-frapp-client")>()),
  useActiveChapterId: () => "chapter-1",
}));
vi.mock("./use-event-excuses", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-event-excuses")>()),
  useAttendanceOfViewer: () => ({ invited: () => true, required: () => false }),
}));
vi.mock("./use-activity-required-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-activity-required-events")>()),
  useRequiredEvents: () => answered([]),
}));
vi.mock("./calendar-birthdays", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./calendar-birthdays")>()),
  useCalendarBirthdays: () => [],
}));

function task(meetingId: string | null, overrides: Record<string, unknown>) {
  return {
    id: `t-${Math.random().toString(36).slice(2)}`,
    title: "From the minutes",
    assignee_id: ME,
    created_by: "officer",
    due_date: null,
    status: "TODO",
    stored_status: "TODO",
    points_awarded: false,
    confirmed_at: null,
    meeting_id: meetingId,
    ...overrides,
  };
}

/** The meeting's row on its day, with the list opened on it. */
function render() {
  const { result } = renderHook(() => {
    const data = useCalendarData(NOW);
    return {
      data,
      day: useCalendarSchedule(data, NOW, MEETING_DAY).days[0]!,
    };
  });
  const row = result.current.day.rows.find(
    (entry) => entry.kind === "event" && entry.event.id === "ev-1",
  );
  return {
    data: result.current.data,
    lines: result.current.data.minutesLines,
    meta: row?.kind === "event" ? row.meta : undefined,
  };
}

describe("the tasks this device kept", () => {
  it("are marked as the copy only while the first read is out", () => {
    const KEPT = keptShellFrom(
      (part) => (part === "tasks" ? [task(null, {})] : undefined),
      null,
    );
    const onlyKept = () =>
      renderHook(() => useCalendarData(NOW), {
        wrapper: ({ children }: { children: ReactNode }) =>
          createElement(KeptShellContextProvider, { value: KEPT }, children),
      }).result.current.onlyKept;
    reads.tasks = undefined;
    expect(onlyKept()).toBe(true);
    // Offline or refused, the days are drawn from the copy.
    reads.tasksFetchStatus = "paused";
    expect(onlyKept()).toBe(false);
    reads.tasksFetchStatus = "fetching";
    reads.tasks = [];
    expect(onlyKept()).toBe(false);
  });
});

/** The Calendar drawn while its events are still being read (#8691). */
describe("the events this device kept", () => {
  const KEPT = keptShellFrom(
    (part) =>
      part === "events"
        ? [
            {
              id: "ev-kept",
              name: "Kept meeting",
              start_time: new Date(2026, 11, 1, 18, 0).toISOString(),
              end_time: new Date(2026, 11, 1, 19, 0).toISOString(),
            },
          ]
        : undefined,
    null,
  );
  const names = () => {
    const { result } = renderHook(() => useCalendarData(NOW), {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(KeptShellContextProvider, { value: KEPT }, children),
    });
    const { events, loading, failed } = result.current;
    return { names: events.map((event) => event.name), loading, failed };
  };
  beforeEach(() => {
    reads.events = undefined;
    reads.eventsFailed = false;
  });
  afterEach(() => {
    reads.eventsFailed = false;
  });

  it("are drawn while the read is out, with no loading shape", () => {
    expect(names()).toEqual({
      names: ["Kept meeting"],
      loading: false,
      failed: false,
    });
  });

  it("give way to the answer, an empty one too", () => {
    reads.events = [];
    expect(names().names).toEqual([]);
  });

  it("never cover a read that failed", () => {
    reads.eventsFailed = true;
    expect(names()).toMatchObject({ names: [], failed: true });
  });
});

describe("posted minutes on Schedule, through the hooks (3B12, #7290)", () => {
  beforeEach(() => {
    reads.meetingsOn = true;
    reads.events = [
      {
        id: "ev-1",
        name: "Chapter meeting",
        location: "Chapter house",
        start_time: new Date(2026, 11, 1, 18, 0).toISOString(),
        end_time: new Date(2026, 11, 1, 19, 0).toISOString(),
        point_value: 5,
        event_type_id: null,
        is_mandatory: false,
      },
    ];
    reads.meetings = [{ id: "m1", event_id: "ev-1", status: "posted" }];
    reads.tasks = [
      task("m1", {}),
      task("m1", { status: "OVERDUE" }),
      // Done, someone else's, another meeting's: not counted.
      task("m1", { status: "COMPLETED" }),
      task("m1", { assignee_id: "someone" }),
      task("m2", {}),
    ];
  });

  it("says the minutes are posted and the viewer's open tasks from them on the past meeting's row", () => {
    const { lines, meta } = render();
    expect(lines.get("ev-1")).toBe("Minutes posted · 2 tasks for you");
    expect(meta).toBe("Minutes posted · 2 tasks for you");
  });

  it("says nothing of minutes while the meetings module is off", () => {
    reads.meetingsOn = false;
    const { lines, meta } = render();
    expect(lines.size).toBe(0);
    expect(meta).toBeDefined();
    expect(meta).not.toContain("Minutes");
  });
});

describe("events that land before the tasks (#7607)", () => {
  const loading = () =>
    renderHook(() => useCalendarData(NOW)).result.current.loading;
  beforeEach(() => {
    reads.events = [];
    reads.tasks = undefined;
  });
  afterEach(() => {
    reads.tasks = [];
    reads.tasksFetchStatus = "fetching";
    reads.tasksFailures = 0;
  });

  it("wait for them, so a day's tasks don't push its events down", () => {
    expect(loading()).toBe(true);
    reads.tasks = [];
    expect(loading()).toBe(false);
  });

  it("wait for no read that failed once or can't be sent", () => {
    reads.tasksFailures = 1;
    expect(loading()).toBe(false);
    reads.tasksFailures = 0;
    reads.tasksFetchStatus = "paused";
    expect(loading()).toBe(false);
  });
});

describe("tasks that aren't read yet", () => {
  const loading = () =>
    renderHook(() => useCalendarData(NOW)).result.current.tasksLoading;

  afterEach(() => {
    reads.tasks = [];
    reads.tasksFetchStatus = "fetching";
  });

  it("says so while they are out, or wait for a connection, and not once they are in", () => {
    reads.tasks = undefined;
    expect(loading()).toBe(true);
    reads.tasksFetchStatus = "paused";
    expect(loading()).toBe(true);
    reads.tasks = [];
    expect(loading()).toBe(false);
  });

  it("never waits on a read nobody sent, as in a council", () => {
    reads.tasks = undefined;
    reads.tasksFetchStatus = "idle";
    expect(loading()).toBe(false);
  });
});

describe("the council's events on Calendar (#8909)", () => {
  const names = (scope: "mine" | "chapter") => {
    const { result } = renderHook(() => useCalendarData(NOW));
    return eventsInScope(result.current.events, scope, () => true).map(
      (event) => event.name,
    );
  };
  const visit = (id: string, needKind: string) => ({
    id,
    name: id,
    location: null,
    starts_at: new Date(2026, 11, 4, 19).toISOString(),
    ends_at: new Date(2026, 11, 4, 20).toISOString(),
    need_kind: needKind,
    going: 0,
    my_pick: null,
    my_roles: [],
    council: { id: "c", name: "Interfraternity Council", mark_text: "IFC" },
  });

  afterEach(() => {
    reads.visits = undefined;
  });

  it("sit with the chapter's, and Mine holds only the ones that ask the viewer", () => {
    reads.events = [];
    reads.visits = [
      visit("Workshop", "percent"),
      visit("Round table", "roles"),
    ];
    expect(names("chapter")).toEqual(["Workshop", "Round table"]);
    expect(names("mine")).toEqual(["Workshop"]);
  });
});
