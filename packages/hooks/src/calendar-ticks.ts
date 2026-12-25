"use client";

import { useMemo } from "react";
import { tickOf } from "./calendar-task-view";
import type { ScheduleDay, ScheduleRow } from "./calendar-view";
import { type PaperBox, taskTickBox } from "./paper-box";
import { readTaskRows } from "./task-page";
import { useHeldTicks } from "./task-ticks";
import type { Notice } from "./use-failure-line";

type DayTask = Extract<ScheduleRow, { kind: "task" }>;

/** A task just ticked, and the day and place it was in. */
interface TickedAt {
  day: Omit<ScheduleDay, "rows">;
  row: DayTask;
  index: number;
}

/**
 * The days with each task just ticked back where it was, so a note doesn't
 * leave under the finger that ticked it. A day it was the last of comes back
 * with it.
 */
export function heldOnDays(
  days: readonly ScheduleDay[],
  held: readonly TickedAt[],
): ScheduleDay[] {
  if (held.length === 0) return [...days];
  const out = days.map((day) => ({ ...day, rows: [...day.rows] }));
  for (const { day, row, index } of held) {
    let on = out.find((one) => one.day === day.day);
    if (!on) {
      on = { ...day, rows: [] };
      out.push(on);
    }
    if (!on.rows.some(({ key }) => key === row.key)) {
      on.rows.splice(Math.min(index, on.rows.length), 0, row);
    }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

/** What a press on a box is recorded as (#8313): its label is the task's name. */
const TICK_TRACK = "Tick";

/**
 * The box on a task's note, on Calendar's days: one's own task that is done in
 * one press has one, as on the Tasks page. The tick saves at once with Undo.
 */
export function useDayTicks(
  days: readonly ScheduleDay[],
  /** The tasks' own read (`useCalendarData`'s `taskRows`). */
  taskRows: unknown,
  notify: (notice: Notice) => void,
) {
  const { held, tick, untickRow } = useHeldTicks<TickedAt>(notify);
  const byId = useMemo(
    () => new Map(readTaskRows(taskRows).map((task) => [task.id, task])),
    [taskRows],
  );
  const shown = useMemo(
    () =>
      heldOnDays(
        days,
        Object.values(held).map(({ at }) => at),
      ),
    [days, held],
  );
  return {
    days: shown,
    /** Its box, or nothing for a task that isn't theirs to tick. */
    boxOf: (day: ScheduleDay, row: DayTask): PaperBox | null => {
      if (row.task.kind !== "mine") return null;
      const ticked = held[row.key];
      if (ticked) {
        return taskTickBox(row.task.title, {
          done: true,
          track: TICK_TRACK,
          onPress: () => untickRow(row.key, ticked.task),
        });
      }
      const own = byId.get(row.task.taskId);
      const task = own && tickOf(own);
      if (!task) return null;
      const { rows, ...on } = day;
      return taskTickBox(row.task.title, {
        done: false,
        track: TICK_TRACK,
        onPress: () =>
          void tick(task, row.key, { day: on, row, index: rows.indexOf(row) }),
      });
    },
  };
}
