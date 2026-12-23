import { keptCalendarTasks } from "./use-tasks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ALL_CALENDAR_LAYERS,
  calendarKindOf,
  calendarTaskAccessibleLabel,
  calendarTasksByDay,
  openTasksByMeeting,
  selectCalendarTasks,
  type CalendarAssignedTask,
  type CalendarTask,
  calendarTaskMenuTarget,
} from "./calendar-tasks";

const ME = "user-me";

// The fixtures' own day, so none of them is overdue by the calendar on the wall.
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 10, 12, 12) });
});
afterEach(() => {
  vi.useRealTimers();
});

function task(overrides: Record<string, unknown> = {}) {
  return {
    id: `t-${Math.random().toString(36).slice(2)}`,
    title: "Dues form",
    assignee_id: ME,
    created_by: "officer",
    due_date: "2026-11-12",
    status: "TODO",
    stored_status: "TODO",
    points_awarded: false,
    confirmed_at: null,
    ...overrides,
  };
}

/** Due at 9 this morning, so overdue on its own day. */
const LATE_TODAY = {
  status: "OVERDUE",
  due_at: new Date(2026, 10, 12, 9).toISOString(),
};

describe("selectCalendarTasks", () => {
  // The server ends a day's task where its assignee is (#8008); this device's
  // day can end sooner or later.
  it("reads a task with only a date as overdue by this device's day", () => {
    const evening = new Date(2026, 10, 12, 21, 30);
    const [today, late] = selectCalendarTasks(
      [
        task({ id: "today", status: "OVERDUE" }),
        task({ id: "late", status: "TODO", due_date: "2026-11-11" }),
      ],
      ME,
      evening,
    );
    expect(today).toMatchObject({ state: "open", label: "To do" });
    expect(late).toMatchObject({ state: "overdue", label: "Overdue" });
  });

  it("keeps the viewer's own tasks on their due day with the shared words", () => {
    const items = selectCalendarTasks(
      [
        task({ id: "a" }),
        task({ id: "b", status: "OVERDUE", due_date: "2026-11-01" }),
        task({ id: "c", status: "COMPLETED" }),
        task({ id: "d", status: "COMPLETED", points_awarded: true }),
      ],
      ME,
    );
    expect(
      items.map((item) => [
        item.kind,
        item.day,
        item.state,
        item.kind === "mine" ? item.label : "",
      ]),
    ).toEqual([
      ["mine", "2026-11-12", "open", "To do"],
      ["mine", "2026-11-01", "overdue", "Overdue"],
      ["mine", "2026-11-12", "waiting", "Waiting on an officer"],
      ["mine", "2026-11-12", "confirmed", "Confirmed"],
    ]);
  });

  it("folds one task handed to many members into one item with progress", () => {
    // Yesterday, for every copy: one still open there is what makes the item overdue.
    vi.setSystemTime(new Date(2026, 10, 13, 12));
    const rows = [
      ...Array.from({ length: 9 }, (_, index) =>
        task({ id: `open-${index}`, assignee_id: `m${index}`, created_by: ME }),
      ),
      task({ id: "w", assignee_id: "m9", created_by: ME, status: "COMPLETED" }),
      task({
        id: "c",
        assignee_id: "m10",
        created_by: ME,
        status: "COMPLETED",
        confirmed_at: "2026-11-11T10:00:00Z",
      }),
      task({ id: "o", assignee_id: "m11", created_by: ME, status: "OVERDUE" }),
    ];
    const items = selectCalendarTasks(rows, ME);
    expect(items).toHaveLength(1);
    const group = items[0] as CalendarAssignedTask;
    expect(group.kind).toBe("assigned");
    expect(group.assignees).toHaveLength(12);
    expect(group.doneCount).toBe(2);
    expect(group.progress).toBe("2 of 12 done");
    // The group reads as its most urgent assignee.
    expect(group.state).toBe("overdue");
    expect(group.assignees[0]!.state).toBe("overdue");
  });

  it("names the one assignee's status when a task went to one member", () => {
    const [group] = selectCalendarTasks(
      [task({ assignee_id: "m1", created_by: ME, status: "COMPLETED" })],
      ME,
    ) as CalendarAssignedTask[];
    expect(group!.progress).toBe("Waiting on an officer");
    expect(group!.state).toBe("waiting");
  });

  it("keeps the same title on different days apart", () => {
    const items = selectCalendarTasks(
      [
        task({ assignee_id: "m1", created_by: ME }),
        task({ assignee_id: "m2", created_by: ME, due_date: "2026-11-19" }),
      ],
      ME,
    );
    expect(items.map((item) => item.day)).toEqual(["2026-11-12", "2026-11-19"]);
  });

  it("shows a self-assigned task once, as the viewer's own", () => {
    const items = selectCalendarTasks([task({ created_by: ME })], ME);
    expect(items.map((item) => item.kind)).toEqual(["mine"]);
  });

  it("leaves out other people's tasks an officer can see but did not assign", () => {
    expect(
      selectCalendarTasks([task({ assignee_id: "m1", created_by: "x" })], ME),
    ).toEqual([]);
  });

  it("drops rows it can't draw and waits for the viewer", () => {
    expect(selectCalendarTasks([task()], null)).toEqual([]);
    expect(selectCalendarTasks(undefined, ME)).toEqual([]);
    expect(
      selectCalendarTasks(
        [task({ due_date: null }), task({ status: "WEIRD" }), { id: "x" }],
        ME,
      ),
    ).toEqual([]);
  });
});

describe("calendarTasksByDay", () => {
  const items = selectCalendarTasks(
    [
      task({ id: "1", title: "Zeta", status: "COMPLETED" }),
      task({ id: "2", title: "Alpha" }),
      task({ id: "3", title: "Beta", ...LATE_TODAY }),
      task({ id: "4", title: "Aaa", assignee_id: "m1", created_by: ME }),
    ],
    ME,
  );

  it("lists own before assigned, most urgent first", () => {
    const day = calendarTasksByDay(items, ALL_CALENDAR_LAYERS).get(
      "2026-11-12",
    );
    expect(day?.map((item) => item.title)).toEqual([
      "Beta",
      "Alpha",
      "Zeta",
      "Aaa",
    ]);
  });

  it("hides a layer that is switched off", () => {
    const day = calendarTasksByDay(items, new Set(["events", "assigned"])).get(
      "2026-11-12",
    );
    expect(day?.map((item) => item.kind)).toEqual(["assigned"]);
  });
});

describe("colour key kinds (#5560)", () => {
  it("files own and assigned tasks as Tasks, and birthdays as Birthdays", () => {
    const [mine, assigned] = selectCalendarTasks(
      [task(), task({ assignee_id: "m1", created_by: ME })],
      ME,
    );
    expect(calendarKindOf(mine!)).toBe("tasks");
    expect(calendarKindOf(assigned!)).toBe("tasks");
    expect(
      calendarKindOf({
        kind: "birthdays",
        key: "b",
        title: "Dana",
        userId: "u",
        day: "2026-11-12",
      }),
    ).toBe("birthdays");
  });
});

describe("calendarTaskAccessibleLabel", () => {
  it("says whose task it is and where it stands", () => {
    const [mine, assigned] = selectCalendarTasks(
      [
        task({ status: "OVERDUE", due_date: "2026-11-11" }),
        task({ assignee_id: "m1", created_by: ME }),
        task({ assignee_id: "m2", created_by: ME, status: "COMPLETED" }),
      ],
      ME,
    );
    expect(calendarTaskAccessibleLabel(mine!)).toBe(
      "Dues form, your task, overdue",
    );
    expect(calendarTaskAccessibleLabel(assigned!)).toBe(
      "Dues form, assigned by you, 1 of 2 done",
    );
  });
});

describe("tasks due at a time (#5116)", () => {
  // A local wall-clock moment, as the API returns `due_at`.
  const at = (day: number, hour: number, minute = 0) =>
    new Date(2026, 10, day, hour, minute).toISOString();

  it("says the time, files the task on that moment's local day, and keeps untimed ones as they were", () => {
    const [timed, untimed] = selectCalendarTasks(
      [
        task({ id: "a", due_date: "2026-11-12", due_at: at(12, 17) }),
        task({ id: "b", due_date: "2026-11-12", due_at: null }),
      ],
      ME,
    );
    expect(timed).toMatchObject({
      day: "2026-11-12",
      dueMinute: 17 * 60,
      timeLabel: "5 PM",
      dueAt: at(12, 17),
    });
    expect(untimed).toMatchObject({
      day: "2026-11-12",
      dueAt: null,
      dueMinute: null,
      timeLabel: null,
    });
  });

  it("files a task by its due moment's local day, not the day it was written with", () => {
    // Written as Nov 12 on a device a zone away; here the moment is Nov 13.
    const [item] = selectCalendarTasks(
      [task({ due_date: "2026-11-12", due_at: at(13, 0, 30) })],
      ME,
    );
    expect(item).toMatchObject({ day: "2026-11-13", dueMinute: 30 });
  });

  it("falls back to the due day when the time can't be read", () => {
    const [item] = selectCalendarTasks(
      [task({ due_date: "2026-11-12", due_at: "not a time" })],
      ME,
    );
    expect(item).toMatchObject({ day: "2026-11-12", timeLabel: null });
  });

  it("keeps an officer's same task at two times as two items", () => {
    const items = selectCalendarTasks(
      [
        task({
          id: "1",
          assignee_id: "m1",
          created_by: ME,
          due_at: at(12, 9, 30),
        }),
        task({
          id: "2",
          assignee_id: "m2",
          created_by: ME,
          due_at: at(12, 9, 30),
        }),
        task({
          id: "3",
          assignee_id: "m3",
          created_by: ME,
          due_at: at(12, 17),
        }),
        task({ id: "4", assignee_id: "m4", created_by: ME }),
      ],
      ME,
    );
    expect(
      items.map((item) =>
        item.kind === "assigned"
          ? [item.timeLabel, item.assignees.length]
          : null,
      ),
    ).toEqual([
      ["9:30 AM", 2],
      ["5 PM", 1],
      [null, 1],
    ]);
  });

  it("lists a day's timed tasks first by time, then the untimed ones, as Tasks does", () => {
    const items = selectCalendarTasks(
      [
        task({ id: "1", title: "Late", due_at: at(12, 20) }),
        task({ id: "2", title: "Anytime", status: "COMPLETED" }),
        task({
          id: "3",
          title: "Early, assigned",
          assignee_id: "m1",
          created_by: ME,
          due_at: at(12, 8),
        }),
      ],
      ME,
    );
    const day = calendarTasksByDay(items, ALL_CALENDAR_LAYERS).get(
      "2026-11-12",
    );
    expect(day?.map((item) => item.title)).toEqual([
      "Early, assigned",
      "Late",
      "Anytime",
    ]);
  });

  it("says the time to a screen reader", () => {
    const [item] = selectCalendarTasks([task({ due_at: at(12, 17) })], ME);
    expect(calendarTaskAccessibleLabel(item as CalendarTask)).toBe(
      "Dues form, due 5 PM, your task, to do",
    );
  });
});

describe("openTasksByMeeting (3B12, #7290)", () => {
  it("counts the viewer's open tasks by the minutes they came from, dated or not", () => {
    const counts = openTasksByMeeting(
      [
        task({ meeting_id: "m1" }),
        task({ meeting_id: "m1", status: "IN_PROGRESS", due_date: null }),
        task({ meeting_id: "m1", status: "OVERDUE" }),
        task({ meeting_id: "m2" }),
        // Done, someone else's, from no minutes: not counted.
        task({ meeting_id: "m1", status: "COMPLETED" }),
        task({ meeting_id: "m1", assignee_id: "someone" }),
        task({ meeting_id: null }),
      ],
      ME,
    );
    expect(Object.fromEntries(counts)).toEqual({ m1: 3, m2: 1 });
  });

  it("counts nothing without a viewer or a list", () => {
    expect(openTasksByMeeting([task({ meeting_id: "m1" })], null).size).toBe(0);
    expect(openTasksByMeeting(undefined, ME).size).toBe(0);
  });
});

describe("calendarTaskMenuTarget (#8003)", () => {
  const assigned = (groups: (string | null)[]) => ({
    kind: "assigned" as const,
    key: "k",
    title: "Pay dues",
    day: "2026-12-15",
    dueAt: null,
    dueMinute: null,
    timeLabel: null,
    state: "open" as const,
    doneCount: 0,
    progress: "",
    assignees: groups.map((groupId, index) => ({
      taskId: `t${index}`,
      userId: `u${index}`,
      groupId,
      state: "open" as const,
      label: "To do",
    })),
  });

  it("acts on the one task, or on the group every copy belongs to", () => {
    expect(calendarTaskMenuTarget(assigned([null]))).toEqual({
      taskId: "t0",
      group: false,
    });
    expect(calendarTaskMenuTarget(assigned(["g", "g"]))).toEqual({
      taskId: "t0",
      group: true,
    });
  });

  it("has no menu for a row that merged different tasks by title", () => {
    expect(calendarTaskMenuTarget(assigned(["g", "g", null]))).toBeNull();
    expect(calendarTaskMenuTarget(assigned(["g", "h"]))).toBeNull();
    expect(calendarTaskMenuTarget(assigned([null, null]))).toBeNull();
  });
});

describe("keptCalendarTasks (#8691, #7607)", () => {
  const given = (id: string, overrides: Record<string, unknown> = {}) =>
    task({ id, assignee_id: `m-${id}`, created_by: ME, ...overrides });

  it("draws a task handed to many as the live read will, its finished copies counted", () => {
    const rows = [
      given("a"),
      given("b", { title: "dues form " }),
      given("c", { status: "COMPLETED" }),
      given("d", { status: "COMPLETED", confirmed_at: "2026-11-11T10:00:00Z" }),
    ];
    const kept = keptCalendarTasks(rows, ME);
    expect(selectCalendarTasks(kept, ME)).toEqual(
      selectCalendarTasks(rows, ME),
    );
    expect(
      (selectCalendarTasks(kept, ME)[0] as CalendarAssignedTask).progress,
    ).toBe("2 of 4 done");
  });

  it("keeps the member's own and given tasks only, and nothing all done", () => {
    const rows = [
      task({ id: "mine" }),
      task({ id: "mine-done", status: "COMPLETED" }),
      task({ id: "theirs", assignee_id: "someone", description: "private" }),
      given("a"),
      given("another-day", { due_date: "2026-11-13", status: "COMPLETED" }),
      null,
    ];
    const kept = keptCalendarTasks(rows, ME) as { id: string }[];
    expect(kept.map((row) => row.id)).toEqual(["mine", "a"]);
    expect(keptCalendarTasks(rows, null)).toBeUndefined();
    expect(keptCalendarTasks({ error: "no" }, ME)).toBeUndefined();
  });
});
