import { describe, expect, it } from "vitest";
import type { EventAttendanceFields } from "@repo/validation";
import type { CalendarItem } from "./calendar-tasks";
import { monthCellSummary, type MonthCellEvent } from "./month-cell";

function event(id: string, name: string, required = false): MonthCellEvent {
  return {
    id,
    name,
    attendance: { required } as unknown as EventAttendanceFields,
  };
}

const requiredOf = (fields: EventAttendanceFields) =>
  (fields as unknown as { required: boolean }).required;

function task(key: string, overdue = false): CalendarItem {
  return {
    kind: "mine",
    key,
    title: key,
    day: "2026-11-16",
    dueAt: null,
    dueMinute: null,
    timeLabel: null,
    state: overdue ? "overdue" : "open",
    taskId: key,
    label: overdue ? "Overdue" : "To do",
    createdBy: null,
  };
}

function birthday(key: string, title: string): CalendarItem {
  return { kind: "birthdays", key, title, userId: key, day: "2026-11-16" };
}

describe("monthCellSummary", () => {
  it("writes the day's events in the order given, then its birthdays", () => {
    const cell = monthCellSummary(
      [event("a", "Exec Sync"), event("b", "Chapter Meeting", true)],
      [birthday("u1", "Ava Chen")],
      requiredOf,
    );
    expect(cell.lines).toEqual([
      { kind: "event", key: "a", title: "Exec Sync", required: false },
      { kind: "event", key: "b", title: "Chapter Meeting", required: true },
      { kind: "birthday", key: "u1", title: "Ava Chen" },
    ]);
    expect(cell.hidden).toBe(0);
    expect(cell.birthdayNames).toEqual(["Ava Chen"]);
  });

  it("folds what doesn't fit into a count when the line under is needed", () => {
    const cell = monthCellSummary(
      [event("a", "One"), event("b", "Two"), event("c", "Three")],
      [task("t1")],
      requiredOf,
    );
    expect(cell.lines.map((line) => line.title)).toEqual(["One", "Two"]);
    expect(cell.hidden).toBe(1);
    expect(cell.taskCount).toBe(1);
    // Spoken, every event is named, not only the two drawn.
    expect(cell.eventTitles).toEqual(["One", "Two", "Three"]);
  });

  it("shows a third title instead of +1 when no task needs the line", () => {
    const cell = monthCellSummary(
      [event("a", "One"), event("b", "Two"), event("c", "Three")],
      [],
      requiredOf,
    );
    expect(cell.lines).toHaveLength(3);
    expect(cell.hidden).toBe(0);
  });

  it("folds everything past two titles once there are two or more over", () => {
    const cell = monthCellSummary(
      ["a", "b", "c", "d"].map((id) => event(id, id)),
      [],
      requiredOf,
    );
    expect(cell.lines).toHaveLength(2);
    expect(cell.hidden).toBe(2);
  });

  it("keeps a line for a birthday on a busy day", () => {
    const withTask = monthCellSummary(
      [event("a", "One"), event("b", "Two")],
      [task("t1"), birthday("u1", "Ava Chen")],
      requiredOf,
    );
    expect(withTask.lines.map((line) => line.title)).toEqual([
      "One",
      "Ava Chen",
    ]);
    expect(withTask.hidden).toBe(1);

    const crowded = monthCellSummary(
      ["a", "b", "c"].map((id) => event(id, id)),
      [birthday("u1", "Ava Chen"), birthday("u2", "Ben Ortiz")],
      requiredOf,
    );
    expect(crowded.lines.map((line) => line.kind)).toEqual([
      "event",
      "birthday",
    ]);
    expect(crowded.hidden).toBe(3);
  });

  it("counts tasks apart from birthdays and notes an overdue one", () => {
    const cell = monthCellSummary(
      [],
      [task("t1"), task("t2", true), birthday("u1", "Ava Chen")],
      requiredOf,
    );
    expect(cell.taskCount).toBe(2);
    expect(cell.overdue).toBe(true);
    expect(cell.eventTitles).toEqual([]);
  });

  it("is empty for an empty day", () => {
    expect(monthCellSummary([], [], requiredOf)).toEqual({
      lines: [],
      hidden: 0,
      eventTitles: [],
      birthdayNames: [],
      taskCount: 0,
      overdue: false,
    });
  });
});
