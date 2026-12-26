import { describe, expect, it, vi } from "vitest";
import { localIsoDate } from "@repo/formatting";
import type { EventAttendanceFields } from "@repo/validation";
import type { CalendarTask } from "./calendar-tasks";
import {
  DEFAULT_CALENDAR_PICKS,
  calendarFilterCount,
  calendarKinds,
  calendarShown,
  calendarMonth,
  calendarSchedule,
  calendarTaskStub,
  clearCalendarFilters,
  nothingOnSchedule,
  readCalendarEvent,
  readCalendarEvents,
  readCalendarTypes,
  requiredMark,
  scheduleMinutesLines,
  shiftMonth,
  type CalendarPicks,
  type CalendarScheduleInput,
} from "./calendar-view";
import type { RequiredEvent } from "./use-activity-required-events";

// Built from local parts, so the fixture's days hold in any time zone
// (`testing` § CI parity checklist).
const NOW = new Date(2026, 11, 3, 12, 0); // Thursday, December 3, noon
const day = (offset: number) =>
  localIsoDate(new Date(2026, 11, 3 + offset, 12, 0));
const at = (offset: number, hour: number, minute = 0) =>
  new Date(2026, 11, 3 + offset, hour, minute).toISOString();

function eventRow(
  id: string,
  offset: number,
  hour: number,
  extra: Record<string, unknown> = {},
) {
  return {
    id,
    name: `Event ${id}`,
    location: "Chapter house",
    start_time: at(offset, hour),
    end_time: at(offset, hour + 1),
    point_value: 5,
    event_type_id: "type-a",
    is_mandatory: false,
    ...extra,
  };
}

function task(
  key: string,
  offset: number,
  extra: Partial<CalendarTask> = {},
): CalendarTask {
  return {
    kind: "mine",
    key,
    taskId: key,
    title: `Task ${key}`,
    day: day(offset),
    dueAt: null,
    dueMinute: null,
    timeLabel: null,
    state: "open",
    label: "To do",
    createdBy: null,
    ...extra,
  } as CalendarTask;
}

const invitedIds = new Set(["mine", "req"]);
const invited = (event: EventAttendanceFields & { id?: string }) =>
  invitedIds.has((event as unknown as { __id: string }).__id);

/** Tags each event's attendance with its id, so `invited` can tell them apart. */
function events(rows: ReturnType<typeof eventRow>[]) {
  return readCalendarEvents(rows).map((event) => ({
    ...event,
    attendance: {
      ...event.attendance,
      __id: event.id,
    } as EventAttendanceFields,
  }));
}

function input(
  over: Partial<Omit<CalendarScheduleInput, "picks">> & {
    picks?: Partial<CalendarPicks>;
  } = {},
): CalendarScheduleInput {
  return {
    events: [],
    tasks: [],
    birthdays: [],
    types: [{ id: "type-a", name: "Chapter", color: "amber" }],
    invited,
    required: (event) => (event as unknown as { __id: string }).__id === "req",
    now: NOW,
    ...over,
    picks: { ...DEFAULT_CALENDAR_PICKS, ...over.picks },
  };
}

describe("readCalendarEvent", () => {
  it("drops a row it can't draw", () => {
    expect(readCalendarEvent({ id: "x", name: "No times" })).toBeNull();
    expect(readCalendarEvent(null)).toBeNull();
    expect(readCalendarEvents("nope")).toEqual([]);
  });

  it("keeps who made it, so its menu gives them Edit (2026-12-16)", () => {
    expect(
      readCalendarEvent({ ...eventRow("a", 1, 9), created_by: "charlie" })
        ?.created_by,
    ).toBe("charlie");
    expect(readCalendarEvent(eventRow("a", 1, 9))?.created_by).toBeNull();
  });

  it("sorts by start", () => {
    const rows = readCalendarEvents([eventRow("b", 2, 9), eventRow("a", 1, 9)]);
    expect(rows.map((row) => row.id)).toEqual(["a", "b"]);
  });
});

describe("readCalendarTypes", () => {
  it("keeps a known colour key and drops an unknown one", () => {
    expect(
      readCalendarTypes([
        { id: "1", name: "Chapter", color_key: "amber" },
        { id: "2", name: "New", color_key: "violet" },
        { name: "No id" },
      ]),
    ).toEqual([
      { id: "1", name: "Chapter", color: "amber" },
      { id: "2", name: "New", color: null },
    ]);
  });
});

describe("calendarSchedule", () => {
  it("opens on Today, even with nothing on it", () => {
    const schedule = calendarSchedule(input());
    expect(schedule.days).toHaveLength(1);
    expect(schedule.days[0]).toMatchObject({
      day: day(0),
      heading: "Today",
      rows: [],
    });
    expect(schedule.overdue).toBeNull();
  });

  it("holds nothing only with no event, no task and nothing overdue (#9088)", () => {
    const nothing = (over: Partial<CalendarScheduleInput>) =>
      nothingOnSchedule(calendarSchedule(input(over)));
    expect(nothing({})).toBe(true);
    expect(nothing({ events: events([eventRow("mine", 2, 20)]) })).toBe(false);
    expect(nothing({ tasks: [task("late", -3, { state: "overdue" })] })).toBe(
      false,
    );
  });

  it("shows under Mine only what invites the viewer, and the rest under All", () => {
    const list = events([eventRow("mine", 1, 20), eventRow("other", 1, 21)]);
    const mine = calendarSchedule(input({ events: list }));
    expect(mine.days[1]!.rows.map((row) => row.key)).toEqual([
      `event:mine:${day(1)}`,
    ]);
    const chapter = calendarSchedule(
      input({ events: list, picks: { scope: "chapter" } }),
    );
    expect(chapter.days[1]!.rows).toHaveLength(2);
  });

  it("lists a day's tasks above its timed events, and colours an event by its type", () => {
    const schedule = calendarSchedule(
      input({
        events: events([eventRow("mine", 0, 19)]),
        tasks: [task("t1", 0)],
      }),
    );
    const rows = schedule.days[0]!.rows;
    expect(rows.map((row) => row.kind)).toEqual(["task", "event"]);
    expect(rows[1]).toMatchObject({ kind: "event", color: "amber" });
    expect(rows[0]).toMatchObject({ meta: "Due today" });
  });

  it("gathers overdue tasks into one row under Today", () => {
    const schedule = calendarSchedule(
      input({
        tasks: [
          task("late1", -3, { state: "overdue" }),
          task("late2", -1, { state: "overdue" }),
        ],
      }),
    );
    expect(schedule.overdue?.count).toBe(2);
    expect(schedule.overdue?.line).toMatch(/^The oldest was due /);
    expect(schedule.days[0]!.rows).toEqual([]);
  });

  it("opens Mine for one's own late tasks, else All", () => {
    const late = (kinds: ("mine" | "assigned")[]) =>
      calendarSchedule(
        input({
          picks: { scope: "chapter" },
          tasks: kinds.map((kind, at) => ({
            ...task(`late${at}`, -2, { state: "overdue" }),
            kind,
          })) as CalendarScheduleInput["tasks"],
        }),
      ).overdue?.whose;
    expect(late(["mine", "mine"])).toBe("mine");
    expect(late(["mine", "assigned"])).toBe("chapter");
  });

  // Paul, 2026-12-15: today's tasks were folded into "N overdue tasks", so
  // finishing them meant opening Tasks.
  it("keeps today's tasks as rows under Today, even once one is late", () => {
    const evening = new Date(2026, 11, 3, 21, 30);
    const schedule = calendarSchedule(
      input({
        now: evening,
        tasks: [
          task("late", -2, { state: "overdue" }),
          task("tonight", 0),
          task("passed", 0, {
            state: "overdue",
            dueAt: at(0, 17),
            dueMinute: 17 * 60,
            timeLabel: "5 PM",
          }),
          task("later", 0, {
            dueAt: at(0, 23),
            dueMinute: 23 * 60,
            timeLabel: "11 PM",
          }),
          task("tomorrow", 1),
        ],
      }),
    );
    // One late task is itself; two or more are a note between them.
    expect(schedule.overdue).toBeNull();
    const today = schedule.days[0]!;
    expect(today.day).toBe(day(0));
    expect(
      today.rows.map((row) => (row.kind === "task" ? [row.key, row.late] : [])),
    ).toEqual([
      ["late", true],
      ["passed", true],
      ["later", false],
      ["tonight", false],
    ]);
    expect(schedule.days[1]!.rows[0]).toMatchObject({
      key: "tomorrow",
      late: false,
    });
  });

  it("files a task by its date, whatever its status says", () => {
    const schedule = calendarSchedule(
      input({ tasks: [task("ahead", 2, { state: "overdue" })] }),
    );
    expect(schedule.overdue).toBeNull();
    expect(schedule.days[1]!.rows[0]).toMatchObject({ key: "ahead" });
  });

  it("leaves a done task out, and Mine leaves out what the viewer handed out", () => {
    const assigned = {
      ...task("given", 1),
      kind: "assigned",
      assignees: [],
      doneCount: 0,
      progress: "0 of 3 done",
    } as unknown as CalendarTask;
    const list = [task("done", 1, { state: "waiting" }), assigned];
    expect(calendarSchedule(input({ tasks: list })).days).toHaveLength(1);
    const chapter = calendarSchedule(
      input({ tasks: list, picks: { scope: "chapter" } }),
    );
    expect(chapter.days[1]!.rows[0]).toMatchObject({
      kind: "task",
      meta: "Due tomorrow · 0 of 3 done",
    });
  });

  it("hides a type, tasks and birthdays the viewer switched off", () => {
    const schedule = calendarSchedule(
      input({
        events: events([eventRow("mine", 1, 9)]),
        tasks: [task("t", 1)],
        birthdays: [
          {
            kind: "birthdays",
            key: "b",
            title: "Jordan",
            userId: "u",
            day: day(1),
          },
        ],
        picks: {
          hiddenTypes: new Set(["type-a"]),
          showTasks: false,
          showBirthdays: false,
        },
      }),
    );
    expect(schedule.days).toHaveLength(1);
  });

  it("marks an event required of the viewer", () => {
    const schedule = calendarSchedule(
      input({ events: events([eventRow("req", 2, 14)]) }),
    );
    expect(schedule.days[1]!.rows[0]).toMatchObject({ required: true });
  });

  describe("Required", () => {
    const required = (
      id: string,
      offset: number,
      status: RequiredEvent["status"],
    ): RequiredEvent =>
      ({
        event: eventRow(id, offset, 18),
        status,
        marked_by: null,
        excuse_pending: false,
      }) as unknown as RequiredEvent;

    it("lists what is coming, then the semester's closed ones newest first with how each went", () => {
      const schedule = calendarSchedule(
        input({
          tasks: [task("t", 1)],
          picks: { required: true },
          requiredEvents: [
            required("a", -14, "PRESENT"),
            required("b", -7, "ABSENT"),
            required("c", 3, null),
          ],
        }),
      );
      expect(schedule.overdue).toBeNull();
      expect(schedule.days.map((d) => d.day)).toEqual([day(3)]);
      expect(schedule.days[0]!.rows[0]).toMatchObject({
        required: false,
        mark: null,
      });
      expect(schedule.earlier.map((d) => d.day)).toEqual([day(-7), day(-14)]);
      expect(schedule.earlier[0]!.rows[0]).toMatchObject({
        mark: { status: "absent", word: "Missed" },
      });
    });

    it("keeps an event that hasn't happened under what is coming, with a mark set ahead", () => {
      const schedule = calendarSchedule(
        input({
          picks: { required: true },
          requiredEvents: [required("x", 2, "EXCUSED")],
        }),
      );
      expect(schedule.earlier).toEqual([]);
      expect(schedule.days[0]!.rows[0]).toMatchObject({
        mark: { status: "excused" },
      });
    });

    it("draws no mark while an excuse is still pending", () => {
      const schedule = calendarSchedule(
        input({
          picks: { required: true },
          requiredEvents: [
            { ...required("p", -2, null), excuse_pending: true },
          ],
        }),
      );
      expect(schedule.earlier[0]!.rows[0]).toMatchObject({ mark: null });
    });
  });

  it("reads a busy week for 50 members in one pass", () => {
    const rows = Array.from({ length: 40 }, (_, index) =>
      eventRow(index % 2 ? "mine" : `e${index}`, index % 7, 8 + (index % 12)),
    ).map((row, index) => ({ ...row, id: `${row.id}-${index}` }));
    const tasks = Array.from({ length: 60 }, (_, index) =>
      task(`t${index}`, (index % 9) - 2, {
        state: index % 9 < 2 ? "overdue" : "open",
      }),
    );
    const schedule = calendarSchedule(
      input({
        events: readCalendarEvents(rows),
        tasks,
        picks: { scope: "chapter" },
      }),
    );
    expect(schedule.overdue?.count).toBeGreaterThan(0);
    const listed = schedule.days.flatMap((d) => d.rows);
    expect(listed.filter((row) => row.kind === "event")).toHaveLength(40);
    // Every day is in order, and Today leads.
    expect(schedule.days[0]!.day).toBe(day(0));
    expect([...schedule.days.map((d) => d.day)].sort()).toEqual(
      schedule.days.map((d) => d.day),
    );
  });
});

describe("calendarMonth", () => {
  it("draws the weeks holding the month, with each day's events and open tasks", () => {
    const month = calendarMonth(
      input({
        events: events([eventRow("mine", 2, 9)]),
        tasks: [task("t", 2), task("done", 2, { state: "confirmed" })],
      }) as never as Parameters<typeof calendarMonth>[0],
    );
    expect(month.title).toMatch(/December/);
    // December 2026 starts on a Tuesday and ends on a Thursday: five weeks.
    expect(month.weeks).toHaveLength(5);
    const cell = month.weeks.flat().find((d) => d.day === day(2))!;
    expect(cell.events).toHaveLength(1);
    expect(cell.tasks).toHaveLength(1);
    expect(month.weeks.flat().find((d) => d.today)?.day).toBe(day(0));
  });

  it("shows on the wall only what the picks show: Mine, Required, the types", () => {
    const list = events([
      eventRow("mine", 2, 9),
      eventRow("other", 2, 10),
      eventRow("req", 2, 11),
    ]);
    const cell = (picks: Partial<CalendarPicks>) =>
      calendarMonth({
        ...input({ events: list, tasks: [task("t", 2)], picks }),
        month: day(0),
      })
        .weeks.flat()
        .find((d) => d.day === day(2))!;
    expect(cell({}).events.map((e) => e.event.id)).toEqual(["mine", "req"]);
    expect(cell({ scope: "chapter" }).events).toHaveLength(3);
    const required = cell({ required: true });
    expect(required.events.map((e) => e.event.id)).toEqual(["req"]);
    expect(required.tasks).toEqual([]);
    expect(cell({ hiddenTypes: new Set(["type-a"]) }).events).toEqual([]);
  });

  it("moves a month at a time", () => {
    expect(shiftMonth("2026-12-14", 1)).toBe("2027-01-01");
    expect(shiftMonth("2026-01-31", -1)).toBe("2025-12-01");
  });
});

describe("a day picked", () => {
  const opened = (change: Parameters<typeof input>[0], from: string) =>
    calendarSchedule({ ...input(change), from });

  it("lists a past day's open task on its day, as the wall counts it there", () => {
    const late = task("late", -2, { state: "overdue" });
    const { days, overdue } = opened({ tasks: [late] }, day(-2));
    expect(days[0]!.rows.map((row) => row.key)).toEqual(["late"]);
    // On its own day, so not under Today a second time.
    expect(overdue).toBeNull();
    expect(days.at(-1)).toMatchObject({ day: day(0), rows: [] });
    const month = calendarMonth({ ...input({ tasks: [late] }), month: day(0) });
    expect(
      month.weeks.flat().find((d) => d.day === day(-2))!.tasks,
    ).toHaveLength(1);
  });

  it("follows Required as the dots do", () => {
    const list = events([eventRow("mine", 1, 9), eventRow("req", 1, 10)]);
    const { days } = opened(
      {
        events: list,
        tasks: [task("t", 1)],
        birthdays: [
          {
            kind: "birthdays",
            key: "b",
            title: "Jordan",
            userId: "u",
            day: day(1),
          },
        ],
        picks: { required: true },
      },
      day(1),
    );
    expect(days[0]!.rows.map((row) => row.key)).toEqual([
      `event:req:${day(1)}`,
    ]);
  });

  it("is where the list starts, whatever is on it, and it runs on", () => {
    const list = events([eventRow("mine", 1, 9), eventRow("req", 5, 10)]);
    expect(opened({ events: list }, day(3)).days.map((d) => d.day)).toEqual([
      day(3),
      day(5),
    ]);
  });

  it("can be far past the weeks listed from today", () => {
    const far = 200;
    const { days } = opened(
      { events: events([eventRow("mine", far, 9)]) },
      day(far),
    );
    expect(days[0]!.rows).toHaveLength(1);
  });
});

describe("filters", () => {
  it("counts what is on", () => {
    expect(calendarFilterCount(DEFAULT_CALENDAR_PICKS)).toBe(0);
    expect(
      calendarFilterCount({
        ...DEFAULT_CALENDAR_PICKS,
        required: true,
        hiddenTypes: new Set(["a", "b"]),
      }),
    ).toBe(2);
  });

  it("words a required event's mark", () => {
    expect(requiredMark(null)).toBeNull();
    expect(requiredMark("EXCUSED")).toEqual({
      status: "excused",
      word: "Excused",
    });
  });

  it("says whose it shows, or Required, and lights for anything left out", () => {
    const shown = (change: Partial<typeof DEFAULT_CALENDAR_PICKS>) =>
      calendarShown({ ...DEFAULT_CALENDAR_PICKS, ...change });
    expect(shown({})).toEqual({ word: "Mine", lit: false });
    expect(shown({ scope: "chapter" })).toEqual({
      word: "All",
      lit: false,
    });
    expect(shown({ showTasks: false })).toEqual({ word: "Mine", lit: true });
    expect(shown({ scope: "chapter", required: true })).toEqual({
      word: "Required",
      lit: true,
    });
  });
});

describe("posted minutes on Schedule (3B12, #7290; R7Phones)", () => {
  const meetings = [
    { id: "m1", event_id: "mine", status: "posted" as const },
    { id: "m2", event_id: "other", status: "posted" as const },
    { id: "m3", event_id: "drafted", status: "draft" as const },
    { id: "m4", event_id: null, status: "posted" as const },
  ];

  it("says the minutes are posted and how many tasks are the viewer's", () => {
    const lines = scheduleMinutesLines(meetings, new Map([["m1", 2]]));
    expect(Object.fromEntries(lines)).toEqual({
      mine: "Minutes posted · 2 tasks for you",
      other: "Minutes posted",
    });
    expect(scheduleMinutesLines(undefined, new Map()).size).toBe(0);
  });

  it("draws the line in place of the meeting row's time and place", () => {
    const minutesLines = scheduleMinutesLines(meetings, new Map([["m1", 2]]));
    const schedule = calendarSchedule(
      input({
        events: events([eventRow("mine", 0, 18), eventRow("req", 0, 20)]),
        minutesLines,
      }),
    );
    const today = schedule.days.find((entry) => entry.day === day(0))!;
    expect(
      today.rows.map((row) => (row.kind === "event" ? row.meta : null)),
    ).toEqual([
      "Minutes posted · 2 tasks for you",
      expect.not.stringContaining("Minutes"),
    ]);
    const { days } = calendarSchedule({
      ...input({ events: events([eventRow("mine", -4, 18)]), minutesLines }),
      from: day(-4),
    });
    expect(days[0]!.rows[0]).toMatchObject({
      meta: "Minutes posted · 2 tasks for you",
    });
  });
});

describe("a council's event (#8909)", () => {
  it("says how many the chapter still sends, until it has sent them", () => {
    const meta = (needed: number) => {
      const event = {
        ...events([eventRow("visit", 0, 18)])[0]!,
        council: { name: "Interfraternity Council", mine: true, needed },
      };
      const [row] = calendarSchedule(input({ events: [event] })).days[0]!.rows;
      return row?.kind === "event" ? row.meta : null;
    };
    expect(meta(8)).toContain("Interfraternity Council");
    expect(meta(8)).toContain("8 from us");
    expect(meta(0)).not.toContain("from us");
  });
});

describe("clearCalendarFilters", () => {
  it("offers a way back only with a filter on, and keeps the scope", () => {
    const setPicks = vi.fn();
    const picks = { ...DEFAULT_CALENDAR_PICKS, scope: "chapter" as const };
    expect(clearCalendarFilters({ picks, setPicks })).toBeUndefined();
    clearCalendarFilters({
      picks: { ...picks, required: true, showTasks: false },
      setPicks,
    })!();
    expect(setPicks).toHaveBeenCalledWith(picks);
  });
});

describe("calendarKinds", () => {
  it("lists every type, then Tasks and Birthdays, each with its picture and dot", () => {
    const setPicks = vi.fn();
    const picks = {
      ...DEFAULT_CALENDAR_PICKS,
      hiddenTypes: new Set(["social"]),
      showTasks: false,
    };
    const kinds = calendarKinds({
      types: [
        { id: "chapter", name: "Chapter meeting", color: "amber" },
        { id: "social", name: "Social", color: null },
      ],
      picks,
      setPicks,
    });
    expect(
      kinds.map(({ name, picture, dot, on }) => [name, picture, dot, on]),
    ).toEqual([
      ["Chapter meeting", "gavel", "amber", true],
      ["Social", "mugs", "plain", false],
      ["Tasks", "taskCards", "plain", false],
      ["Birthdays", "cake", "plain", true],
    ]);
    kinds[0]!.show(false);
    expect(setPicks).toHaveBeenLastCalledWith({
      hiddenTypes: new Set(["social", "chapter"]),
    });
    kinds[1]!.show(true);
    expect(setPicks).toHaveBeenLastCalledWith({ hiddenTypes: new Set() });
    kinds[2]!.show(true);
    expect(setPicks).toHaveBeenLastCalledWith({ showTasks: true });
  });
});

describe("calendarTaskStub", () => {
  const own = (state: string) =>
    ({ kind: "mine", state }) as unknown as CalendarTask;
  const given = (state: string, ...people: string[]) =>
    ({
      kind: "assigned",
      state,
      assignees: people.map((userId) => ({ userId })),
    }) as unknown as CalendarTask;

  it("is a box on one's own, ticked once done", () => {
    expect(calendarTaskStub(own("todo"))).toEqual({ box: "open" });
    expect(calendarTaskStub(own("waiting"))).toEqual({ box: "done" });
    expect(calendarTaskStub(own("confirmed"))).toEqual({ box: "done" });
  });

  it("is who has it on somebody else's, done or not", () => {
    expect(calendarTaskStub(given("todo", "a", "b", "a"))).toEqual({
      people: ["a", "b"],
    });
    expect(calendarTaskStub(given("waiting", "a"))).toEqual({ people: ["a"] });
  });
});
