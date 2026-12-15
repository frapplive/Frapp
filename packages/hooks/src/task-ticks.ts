"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { TOAST_UNDO_WORD } from "@repo/validation";
import {
  TASK_VIEW_WORDS,
  type TaskViewRow,
  type TaskViewSection,
} from "./calendar-task-view";
import { errorCopy } from "./error-copy";
import type { TaskRowModel } from "./task-page";
import { useTaskStatusMoves } from "./use-task-page";

/**
 * The Tasks view's circle on one's own task, on web
 * (`apps/web/frapp/calendar/tasks-view.tsx`) and the phone
 * (`apps/mobile/frapp/calendar/tasks-view.tsx`), worked out once.
 *
 * Paul, 2026-12-15: a stray press on the circle marked a task done and it
 * left the list at once, with nothing to take it back. So the tick saves at
 * once and says so with Undo, the way channel edits do (#7847), and the
 * row stays where it was, ticked, for `TASK_TICK_LINGER_MS` before it
 * leaves for where it now belongs: Handed in when an officer still has to
 * confirm it, else Mine's Done list (`DONE_LIST_DAYS`). Its ticked circle
 * takes it back while it stays, and from either list after that, while the
 * task has no proof to lose (`untickOf` in `calendar-task-view.ts`).
 * Taking it back says so with Undo too, which ticks it again.
 *
 * Undo is a real write, not a held one: `COMPLETED → IN_PROGRESS`, which the
 * server lets the assignee make on their own completion until an officer
 * confirms it, and on one signed off as it was marked (`checkboxSequence`).
 * A task that was To do comes back In progress: the server keeps no way
 * back to To do.
 */

/** How long a ticked row stays in place before it leaves. */
export const TASK_TICK_LINGER_MS = 2000;

/** A toast, as each app's `toast` takes it. */
export interface TaskTickNotice {
  line: string;
  action?: { label: string; onAction: () => void };
}

type TaskRowView = Extract<TaskViewRow, { kind: "task" }>;

/** A row just ticked, held where it was drawn. */
export interface LingeringRow {
  row: TaskRowView;
  /** The section it was in, and where, so it is drawn there again. */
  sectionKey: string;
  sectionTitle: string;
  sectionAt: number;
  index: number;
  /** Its tick's one Undo, once the write has landed: what its circle runs. */
  undo?: () => void;
}

/** Where a tick was pressed: the row, its section, and their places. */
export interface TickPlace {
  row: TaskRowView;
  section: TaskViewSection;
  sectionAt: number;
  index: number;
}

/**
 * The sections with every lingering row back where it was: in its own
 * section (which comes back for the while if the tick emptied it), drawn
 * ticked, and kept out of whichever section it has moved to meanwhile, so
 * it shows once.
 */
export function lingerInView(
  sections: readonly TaskViewSection[],
  lingering: Readonly<Record<string, LingeringRow>>,
): TaskViewSection[] {
  const held = Object.values(lingering);
  if (held.length === 0) return [...sections];
  const out = sections.map((section) => {
    const rows = section.rows.flatMap((row) => {
      const hold = lingering[row.key];
      if (!hold) return [row];
      return hold.sectionKey === section.key ? [hold.row] : [];
    });
    return { ...section, rows };
  });
  for (const hold of [...held].sort((a, b) => a.sectionAt - b.sectionAt)) {
    let section = out.find((s) => s.key === hold.sectionKey);
    if (!section) {
      section = {
        key: hold.sectionKey,
        title: hold.sectionTitle,
        count: null,
        rows: [],
      };
      out.splice(Math.min(hold.sectionAt, out.length), 0, section);
    }
    if (!section.rows.some((row) => row.key === hold.row.key)) {
      section.rows.splice(
        Math.min(hold.index, section.rows.length),
        0,
        hold.row,
      );
    }
  }
  return out.filter((section) => section.rows.length > 0);
}

/**
 * The circle's two presses and the rows they hold. `notify` is the app's
 * `toast`. Mount it once per Tasks view, above the sections, so a row that
 * leaves doesn't take its timer or its Undo with it.
 */
export function useTaskTicks(notify: (notice: TaskTickNotice) => void) {
  const moves = useTaskStatusMoves();
  const [lingering, setLingering] = useState<Record<string, LingeringRow>>({});
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  // Each tick's Undo runs once, whichever of its toast, Ctrl+Z or the held
  // row's circle gets there first: a second would ask the server to reopen
  // a task already open, and fail.
  const takenBack = useRef(new Set<number>());
  const nextTick = useRef(0);
  // Rows whose reopen is on its way: a second press would ask again, fail.
  const reopening = useRef(new Set<string>());
  useEffect(() => {
    const own = timers.current;
    return () => {
      for (const timer of own.values()) clearTimeout(timer);
      own.clear();
    };
  }, []);

  const drop = useCallback((key: string) => {
    const timer = timers.current.get(key);
    if (timer !== undefined) clearTimeout(timer);
    timers.current.delete(key);
    setLingering((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);

  const untick = useCallback(
    async (task: TaskRowModel, key: string) => {
      drop(key);
      if (reopening.current.has(key)) return;
      reopening.current.add(key);
      try {
        await moves.reopen(task);
      } catch (error) {
        notify({ line: `${TASK_VIEW_WORDS.failed} ${errorCopy(error)}` });
        return;
      } finally {
        reopening.current.delete(key);
      }
      // Its own Undo ticks it again, once; that one offers no Undo of its own.
      let redone = false;
      notify({
        line: TASK_VIEW_WORDS.markedNotDone,
        action: {
          label: TOAST_UNDO_WORD,
          onAction: () => {
            if (redone) return;
            redone = true;
            moves.markDone(task, { photoPaths: [] }).then(
              () => notify({ line: TASK_VIEW_WORDS.markedDone }),
              (error: unknown) =>
                notify({
                  line: `${TASK_VIEW_WORDS.failed} ${errorCopy(error)}`,
                }),
            );
          },
        },
      });
    },
    [drop, moves, notify],
  );

  const tick = useCallback(
    async (task: TaskRowModel, place: TickPlace) => {
      const key = place.row.key;
      const id = nextTick.current++;
      const undoOnce = () => {
        if (takenBack.current.has(id)) return;
        takenBack.current.add(id);
        void untick(task, key);
      };
      const held: LingeringRow = {
        // Ticked at once; its circle takes it back only once the write
        // has landed, so Undo never races the Mark done it undoes.
        row: {
          ...place.row,
          done: true,
          overdue: false,
          tick: null,
          untick: null,
        },
        sectionKey: place.section.key,
        sectionTitle: place.section.title,
        sectionAt: place.sectionAt,
        index: place.index,
      };
      setLingering((prev) => ({ ...prev, [key]: held }));
      const old = timers.current.get(key);
      if (old !== undefined) clearTimeout(old);
      timers.current.set(
        key,
        setTimeout(() => drop(key), TASK_TICK_LINGER_MS),
      );
      try {
        await moves.markDone(task, { photoPaths: [] });
      } catch (error) {
        drop(key);
        notify({ line: `${TASK_VIEW_WORDS.failed} ${errorCopy(error)}` });
        return;
      }
      setLingering((prev) =>
        prev[key]
          ? {
              ...prev,
              [key]: {
                ...prev[key],
                row: { ...prev[key].row, untick: task },
                undo: undoOnce,
              },
            }
          : prev,
      );
      notify({
        line: TASK_VIEW_WORDS.markedDone,
        action: { label: TOAST_UNDO_WORD, onAction: undoOnce },
      });
    },
    [drop, moves, notify, untick],
  );

  /**
   * A done row's circle: on a row just ticked, that tick's one Undo; on any
   * other done row, Mark not done.
   */
  const untickRow = useCallback(
    (key: string, task: TaskRowModel) => {
      const held = lingering[key]?.undo;
      if (held) held();
      else void untick(task, key);
    },
    [lingering, untick],
  );

  return { lingering, tick, untickRow };
}
