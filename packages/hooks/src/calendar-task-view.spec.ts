import { describe, expect, it } from "vitest";
import type { OpenTask } from "./use-open-tasks";
import type { AiSuggestion } from "./use-ai-suggestions";
import type { MeetingSummary } from "./use-meetings";
import {
  calendarTaskView,
  dueTasks,
  taskNudgeBatches,
  taskViewScopeOf,
  taskViewScopes,
} from "./calendar-task-view";
import { readTaskRows } from "./task-page";

// Thursday, December 3, at noon, from local parts.
const NOW = new Date(2026, 11, 3, 12, 0);
const pad = (value: number) => String(value).padStart(2, "0");
const day = (offset: number) => {
  const d = new Date(2026, 11, 3 + offset, 12, 0);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

function read(id: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    title: `Task ${id}`,
    status: "TODO",
    stored_status: "TODO",
    due_date: day(2),
    assignee_id: "me",
    created_by: "officer",
    points_awarded: false,
    point_reward: null,
    proof_kind: "none",
    ...extra,
  };
}

function posting(id: string, extra: Partial<OpenTask> = {}): OpenTask {
  return {
    id,
    title: `Posting ${id}`,
    status: "open",
    scope: "chapter",
    created_by: "officer",
    due_date: day(3),
    viewer_can_claim: true,
    ...extra,
  } as OpenTask;
}

function view(
  scope: "mine" | "given" | "chapter",
  tasks: Record<string, unknown>[],
  open: OpenTask[] = [],
  canManage = false,
) {
  return calendarTaskView({
    tasks: readTaskRows(tasks),
    open,
    scope,
    viewerId: "me",
    canManage,
    nameFor: (id) => id,
    now: NOW,
  });
}

describe("Calendar's Tasks view (#7004)", () => {
  it("offers Given to an officer only, and names a member's last list for what is in it", () => {
    expect(taskViewScopes(false)).toEqual([
      { value: "mine", label: "Mine" },
      { value: "chapter", label: "Up for grabs" },
    ]);
    expect(taskViewScopes(true).map((s) => s.label)).toEqual([
      "Mine",
      "Given",
      "All",
    ]);
  });

  it("files a member's own open tasks by when they're due, handed-in ones after, Up for grabs last", () => {
    const sections = view(
      "mine",
      [
        read("late", { status: "OVERDUE", due_date: day(-2) }),
        read("today", { due_date: day(0) }),
        read("later", { due_date: day(20) }),
        read("undated", { due_date: null }),
        read("handed", {
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: new Date(2026, 11, 2).toISOString(),
          proof_kind: "photo",
        }),
        read("someone", { assignee_id: "other" }),
      ],
      [posting("o-1"), posting("o-2", { viewer_can_claim: false })],
    );
    expect(sections.map((s) => s.title)).toEqual([
      "Overdue",
      "Today",
      "Later",
      "No due date",
      "Waiting on an officer",
      "Up for grabs",
    ]);
    expect(sections.at(-1)!.rows).toHaveLength(1);
  });

  it("gives the tick only to one's own task that needs no proof", () => {
    const rows = view("mine", [
      read("plain"),
      read("photo", { proof_kind: "photo" }),
    ]).flatMap((s) => s.rows);
    const tick = (id: string) =>
      rows.find((r) => r.kind === "task" && r.taskId === id);
    expect(tick("plain")).toMatchObject({ tick: expect.anything() });
    expect(tick("photo")).toMatchObject({ tick: null });
  });

  it("keeps one's own tasks signed off this week in Done, newest first, whose boxs take them back (Paul, 2026-12-15)", () => {
    const signedOff = (id: string, daysAgo: number) => {
      const at = new Date(2026, 11, 3 - daysAgo, 9, 0).toISOString();
      return read(id, {
        status: "COMPLETED",
        stored_status: "COMPLETED",
        points_awarded: true,
        completed_at: at,
        confirmed_at: at,
      });
    };
    const sections = view("mine", [
      read("open"),
      signedOff("old", 8),
      signedOff("monday", 3),
      signedOff("now", 0),
      // Paid by an officer: done and kept, but no longer the member's to take back.
      read("paid", {
        status: "COMPLETED",
        stored_status: "COMPLETED",
        points_awarded: true,
        point_reward: 5,
        completed_at: new Date(2026, 11, 2, 9).toISOString(),
        confirmed_at: new Date(2026, 11, 2, 18).toISOString(),
      }),
    ]);
    const done = sections.find((s) => s.key === "done")!;
    expect(done.title).toBe("Done");
    expect(done.rows.map((r) => r.kind === "task" && r.taskId)).toEqual([
      "now",
      "paid",
      "monday",
    ]);
    const [now, paid, monday] = done.rows;
    expect(now).toMatchObject({
      done: true,
      overdue: false,
      tick: null,
      untick: expect.objectContaining({ id: "now" }),
      meta: "Done today",
    });
    expect(monday).toMatchObject({ meta: "Done November 30" });
    expect(paid).toMatchObject({ done: true, untick: null });
    expect(sections.at(-1)!.key).toBe("done");
  });

  it("draws a handed-in task ticked, and lets its assignee take it back until an officer confirms it", () => {
    const handed = view("mine", [
      read("handed", {
        status: "COMPLETED",
        stored_status: "COMPLETED",
        point_reward: 5,
        completed_at: new Date(2026, 11, 2).toISOString(),
      }),
    ]).find((s) => s.key === "handed-in")!;
    expect(handed.rows[0]).toMatchObject({
      done: true,
      untick: expect.objectContaining({ id: "handed" }),
      meta: "Done December 2",
    });
  });

  it("keeps a handed-in proof task's box still: reopening would drop its proof", () => {
    const handed = view("mine", [
      read("photo", {
        status: "COMPLETED",
        stored_status: "COMPLETED",
        proof_kind: "photo",
        completed_at: new Date(2026, 11, 2).toISOString(),
      }),
    ]).find((s) => s.key === "handed-in")!;
    expect(handed.rows[0]).toMatchObject({ done: true, untick: null });
  });

  it("shows a member nothing of everyone's but Up for grabs (Paul, #7004)", () => {
    const sections = view(
      "chapter",
      [read("mine")],
      [posting("o-1"), posting("o-2", { viewer_can_claim: false })],
    );
    expect(sections.map((s) => s.title)).toEqual(["Up for grabs"]);
    expect(sections[0]!.rows).toHaveLength(1);
  });

  it("leads an officer's view with what waits on them, and folds a group into one row", () => {
    const group = {
      id: "g-1",
      audience: "people",
      total: 3,
      done: 1,
      confirmed: 0,
    };
    const sections = view(
      "given",
      [
        read("done", {
          assignee_id: "jordan",
          created_by: "me",
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: new Date(2026, 11, 3, 0).toISOString(),
          proof_kind: "photo",
        }),
        ...["a", "b", "c"].map((who) =>
          read(`g-${who}`, {
            assignee_id: who,
            created_by: "me",
            group_id: "g-1",
            group,
          }),
        ),
        read("g-d", {
          assignee_id: "d",
          created_by: "me",
          group_id: "g-1",
          group,
          status: "COMPLETED",
          stored_status: "COMPLETED",
          points_awarded: true,
        }),
      ],
      [posting("mine-posted", { created_by: "me" }), posting("theirs")],
      true,
    );
    expect(sections.map((s) => s.title)).toEqual([
      "Waiting on you",
      "Open",
      "Up for grabs",
    ]);
    const open = sections[1]!;
    expect(open.rows).toHaveLength(1);
    expect(open.rows[0]).toMatchObject({
      kind: "group",
      faces: ["a", "b", "c"],
      // Its page opens any of them, the one who is done too.
      copies: ["g-a", "g-b", "g-c", "g-d"],
    });
    expect(open.rows[0]!.kind === "group" && open.rows[0]!.meta).toMatch(
      /3 people · 1 done/,
    );
    expect(sections[2]!.rows).toHaveLength(1);
  });

  it("lists sixty open tasks, all of them, for the view to page", () => {
    const sections = view(
      "chapter",
      Array.from({ length: 60 }, (_, i) =>
        read(`t${i}`, { assignee_id: `m${i}` }),
      ),
      [],
      true,
    );
    expect(sections.flatMap((s) => s.rows)).toHaveLength(60);
  });

  it("keeps the tick off a task sent back, which needs a change first", () => {
    const rows = view("mine", [
      read("back", {
        status: "IN_PROGRESS",
        stored_status: "IN_PROGRESS",
        sent_back_at: new Date(2026, 11, 2).toISOString(),
        sent_back_reason: "Wrong room",
      }),
    ]).flatMap((s) => s.rows);
    expect(rows[0]).toMatchObject({ kind: "task", tick: null });
  });

  it("puts an ask for more time under Waiting on you", () => {
    const sections = view(
      "chapter",
      [
        read("asks", {
          assignee_id: "sam",
          extension: {
            id: "x-1",
            status: "pending",
            reason: "Two exams",
            to_due_date: day(6),
            created_at: new Date(2026, 11, 2).toISOString(),
          },
        }),
      ],
      [],
      true,
    );
    expect(sections[0]!.title).toBe("Waiting on you");
    expect(sections[0]!.rows[0]).toMatchObject({ taskId: "asks" });
  });

  it("says Someone while whose it is has no name", () => {
    const [waiting] = calendarTaskView({
      tasks: readTaskRows([
        read("done", {
          assignee_id: "sam",
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: new Date(2026, 11, 2).toISOString(),
          proof_kind: "photo",
        }),
      ]),
      open: [],
      scope: "mine",
      viewerId: "me",
      canManage: true,
      nameFor: () => null,
      now: NOW,
    });
    expect(waiting!.rows[0]).toMatchObject({ meta: "Someone finished it" });
  });

  it("orders a timed task by its local day, not its UTC instant", () => {
    // Due the evening of December 5 in California, already December 6 in
    // UTC, and a task due by December 6: the evening one comes first.
    const rows = view("mine", [
      read("by-day", { due_date: "2026-12-06" }),
      read("evening", {
        due_date: "2026-12-05",
        due_at: "2026-12-06T07:30:00.000Z",
      }),
    ]).flatMap((s) => s.rows);
    expect(
      rows.map((r) => (r.kind === "task" || r.kind === "group") && r.taskId),
    ).toEqual(["evening", "by-day"]);
  });

  describe("Suggested (#7460)", () => {
    const suggestion = (
      id: string,
      source: { type: string; id: string },
      kind = "task",
    ) =>
      ({
        id,
        kind,
        status: "pending",
        source,
        task: kind === "task" ? { title: `Suggested ${id}` } : null,
      }) as unknown as AiSuggestion;
    const meeting = (id: string, extra: Partial<MeetingSummary> = {}) =>
      ({
        id,
        event_id: `event-${id}`,
        event_name: `Meeting ${id}`,
        event_start_time: new Date(2026, 11, 1, 19, 0).toISOString(),
        status: "posted",
        ...extra,
      }) as MeetingSummary;
    const suggestions = [
      suggestion("a", { type: "meeting", id: "m1" }),
      suggestion("b", { type: "meeting", id: "m2" }),
      suggestion("c", { type: "meeting", id: "m1" }),
      suggestion("d", { type: "request", id: "r1" }),
      suggestion("e", { type: "event", id: "ev1" }, "event"),
    ];
    const meetings = [
      meeting("m1"),
      meeting("m2", {
        event_id: null,
        event_start_time: new Date(2026, 11, 2, 19, 0).toISOString(),
      }),
    ];
    const officer = (scope: "mine" | "given" | "chapter") =>
      calendarTaskView({
        // A completion to confirm, so Waiting on you shows too.
        tasks: readTaskRows([
          read("t1", {
            assignee_id: "someone",
            status: "COMPLETED",
            stored_status: "COMPLETED",
            completed_at: NOW.toISOString(),
            proof_kind: "photo",
          }),
        ]),
        open: [],
        suggestions,
        meetings,
        scope,
        viewerId: "me",
        canManage: true,
        nameFor: (id) => id,
        now: NOW,
      });

    it("ends an officer's view on every scope, Waiting on you leading it, one row per minutes, newest meeting first", () => {
      for (const scope of ["mine", "given", "chapter"] as const) {
        const sections = officer(scope);
        expect(sections.map((s) => s.key)).toEqual(["waiting", "suggested"]);
        const first = sections.at(-1);
        expect(first?.title).toBe("Suggested");
        expect(first?.count).toBe("3");
        expect(first?.rows).toEqual([
          {
            kind: "suggested",
            key: "suggested:m2",
            meetingId: "m2",
            // No event: the minutes' own page (#7809).
            opening: { kind: "meeting", meetingId: "m2" },
            title: "Meeting m2",
            meta: "December 2 · 1 suggested task",
          },
          {
            kind: "suggested",
            key: "suggested:m1",
            meetingId: "m1",
            opening: { kind: "event", eventId: "event-m1", meetingId: "m1" },
            title: "Meeting m1",
            meta: "December 1 · 2 suggested tasks",
          },
        ]);
      }
    });

    it("waits for the minutes that name its rows", () => {
      const sections = calendarTaskView({
        tasks: [],
        open: [],
        suggestions,
        meetings: null,
        scope: "mine",
        viewerId: "me",
        canManage: true,
        nameFor: (id) => id,
        now: NOW,
      });
      expect(sections).toEqual([]);
    });

    it("names minutes it can't find as meeting minutes, opening today's page", () => {
      const [first] = calendarTaskView({
        tasks: [],
        open: [],
        suggestions: [suggestion("a", { type: "meeting", id: "gone" })],
        meetings: [],
        scope: "mine",
        viewerId: "me",
        canManage: true,
        nameFor: (id) => id,
        now: NOW,
      });
      expect(first?.rows[0]).toMatchObject({
        title: "Meeting minutes",
        meta: "1 suggested task",
        opening: { kind: "today", meetingId: "gone" },
      });
    });

    it("shows a member none, and an officer none when nothing waits", () => {
      for (const scope of ["mine", "chapter"] as const) {
        const sections = calendarTaskView({
          tasks: [],
          open: [],
          suggestions,
          meetings,
          scope,
          viewerId: "me",
          canManage: false,
          nameFor: (id) => id,
          now: NOW,
        });
        expect(sections.some((s) => s.key === "suggested")).toBe(false);
      }
      const none = calendarTaskView({
        tasks: [],
        open: [],
        suggestions: [
          suggestion("d", { type: "request", id: "r1" }),
          suggestion("e", { type: "event", id: "ev1" }, "event"),
        ],
        meetings,
        scope: "mine",
        viewerId: "me",
        canManage: true,
        nameFor: (id) => id,
        now: NOW,
      });
      expect(none).toEqual([]);
    });
  });

  describe("This time last year (#7811)", () => {
    const lastYear = [
      {
        id: "ly-event",
        kind: "event",
        status: "pending",
        source: { type: "event", id: "ev-2025" },
        task: null,
        event: {
          name: "Winter Formal",
          last_year_at: new Date(2025, 11, 14, 18).toISOString(),
          last_year_date: null,
          times: 1,
        },
      },
      {
        id: "ly-task",
        kind: "task",
        status: "pending",
        source: { type: "task", id: "t-2025" },
        task: {
          title: "Book the formal venue",
          last_year_on: "2025-12-10",
          due_date: "2026-12-20",
          assignee_id: "tess",
        },
      },
      {
        id: "minutes",
        kind: "task",
        status: "pending",
        source: { type: "meeting", id: "m1" },
        task: { title: "From the minutes", last_year_on: null },
      },
    ] as unknown as AiSuggestion[];
    const view = (canManage: boolean) =>
      calendarTaskView({
        tasks: [],
        open: [],
        suggestions: lastYear,
        meetings: [],
        scope: "mine",
        viewerId: "me",
        canManage,
        nameFor: (id) => id,
        now: NOW,
      });

    it("lists last year's events, then its tasks, under Suggested, for an officer", () => {
      const sections = view(true);
      expect(sections.map((s) => s.key)).toEqual(["suggested", "last-year"]);
      const section = sections[1]!;
      expect(section.title).toBe("This time last year");
      expect(section.count).toBe("2");
      expect(section.rows).toEqual([
        {
          kind: "last-year",
          what: "event",
          key: "last-year:ly-event",
          suggestionId: "ly-event",
          title: "Winter Formal",
          meta: "Held on December 14, 2025. I don’t see it on this year’s calendar.",
          seed: null,
        },
        {
          kind: "last-year",
          what: "task",
          key: "last-year:ly-task",
          suggestionId: "ly-task",
          title: "Book the formal venue",
          meta: "This time last year: done by December 10, 2025. I don’t see it on this year’s board. Correct me if it’s already handled.",
          seed: expect.objectContaining({
            suggestionId: "ly-task",
            title: "Book the formal venue",
            due: "2026-12-20",
          }),
        },
      ]);
    });

    it("shows an event editor who doesn't manage tasks what the server lists them, without Suggested", () => {
      // The server lists only what this viewer may decide (#4549).
      expect(view(false).map((s) => s.key)).toEqual(["last-year"]);
    });

    it("shows none when nothing of last year's waits", () => {
      const sections = calendarTaskView({
        tasks: [],
        open: [],
        suggestions: [],
        meetings: [],
        scope: "mine",
        viewerId: "me",
        canManage: true,
        nameFor: (id) => id,
        now: NOW,
      });
      expect(sections.some((s) => s.key === "last-year")).toBe(false);
    });
  });

  it("reads whose tasks an address names", () => {
    expect(taskViewScopeOf("chapter")).toBe("chapter");
    expect(taskViewScopeOf("given")).toBe("given");
    expect(taskViewScopeOf("everyone")).toBe("mine");
    expect(taskViewScopeOf(null)).toBe("mine");
  });
});

describe("Nudge all on the Overdue heading under All (#8003)", () => {
  it("names every open overdue task of someone else's not nudged today, and its people once each", () => {
    const sections = view(
      "chapter",
      [
        read("late-a", { assignee_id: "sam", due_date: day(-2) }),
        read("late-b", { assignee_id: "sam", due_date: day(-1) }),
        read("late-c", { assignee_id: "lee", due_date: day(-3) }),
        read("mine", { due_date: day(-2) }),
        read("nudged", {
          assignee_id: "kim",
          due_date: day(-2),
          last_nudged_at: new Date(2026, 11, 3, 8, 0).toISOString(),
        }),
        read("later", { assignee_id: "kim", due_date: day(4) }),
      ],
      [],
      true,
    );
    const overdue = sections.find((s) => s.key === "chapter:overdue");
    expect(overdue?.nudgeAll).toEqual({
      taskIds: ["late-a", "late-b", "late-c"],
      byPerson: [["late-a", "late-b"], ["late-c"]],
      people: ["sam", "lee"],
    });
    expect(
      sections.filter((s) => s.nudgeAll !== undefined).map((s) => s.key),
    ).toEqual(["chapter:overdue"]);
  });

  it("offers no Nudge all when every overdue task is the officer's own, and All nudged when every one was nudged", () => {
    const own = view(
      "chapter",
      [read("mine", { due_date: day(-2) })],
      [],
      true,
    );
    expect(own.some((s) => s.nudgeAll !== undefined)).toBe(false);
    const nudged = view(
      "chapter",
      [
        read("nudged", {
          assignee_id: "kim",
          due_date: day(-2),
          last_nudged_at: new Date(2026, 11, 3, 8, 0).toISOString(),
        }),
      ],
      [],
      true,
    );
    expect(nudged.find((s) => s.key === "chapter:overdue")?.nudgeAll).toEqual({
      taskIds: [],
      byPerson: [],
      people: [],
    });
  });

  it("sends a long list in requests under the limit, never splitting a person", () => {
    expect(taskNudgeBatches([["a", "b"], ["c"], ["d", "e"]], 3)).toEqual([
      ["a", "b", "c"],
      ["d", "e"],
    ]);
    // One person alone over the limit is split, as nothing else could send it.
    expect(taskNudgeBatches([["a"], ["b", "c", "d", "e"]], 3)).toEqual([
      ["a"],
      ["b", "c", "d"],
      ["e"],
    ]);
    expect(taskNudgeBatches([], 3)).toEqual([]);
  });

  it("puts no Nudge all on the viewer's own Overdue", () => {
    const sections = view("mine", [read("late", { due_date: day(-2) })]);
    expect(sections.some((s) => s.nudgeAll !== undefined)).toBe(false);
  });
});

/** The Calendar row's count (#8300): their own Overdue and Today. */
describe("dueTasks", () => {
  const count = (
    rows: Record<string, unknown>[],
    viewer: string | null = "me",
  ) => dueTasks(readTaskRows(rows), viewer, NOW).length;

  it("counts the viewer's open tasks overdue or due today", () => {
    expect(
      count([
        read("late", { due_date: day(-2) }),
        read("today", { due_date: day(0) }),
        read("soon", { due_date: day(2) }),
        read("open-ended", { due_date: null }),
      ]),
    ).toBe(2);
  });

  it("leaves out done tasks and other people's", () => {
    expect(
      count([
        read("done", {
          due_date: day(-1),
          status: "COMPLETED",
          stored_status: "COMPLETED",
          completed_at: new Date(2026, 11, 2).toISOString(),
        }),
        read("theirs", { due_date: day(0), assignee_id: "someone" }),
      ]),
    ).toBe(0);
  });

  it("counts a task due at a time that has passed today", () => {
    const at = new Date(2026, 11, 3, 9, 0).toISOString();
    expect(count([read("morning", { due_date: null, due_at: at })])).toBe(1);
  });

  it("is 0 with no viewer", () => {
    expect(count([read("late", { due_date: day(-2) })], null)).toBe(0);
  });
});
