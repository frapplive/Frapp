"use client";

import { useState } from "react";
import { nudgePeopleLine, TASK_NUDGE_WORDS } from "@repo/validation";
import {
  shownTaskViewRows,
  TASK_VIEW_WORDS,
  type CalendarTaskViewData,
  type TaskNudgeAll,
  type TaskViewRow,
  type TaskViewScope,
  type TaskViewSection,
} from "./calendar-task-view";
import { failureLine } from "./error-copy";
import { useKeptView } from "./kept-view";
import { type PaperBox, taskTickBox } from "./paper-box";
import type { TaskRowModel } from "./task-page";
import { useClaimPosting } from "./use-claim-posting";
import type { SaysToasts } from "./use-failure-line";
import { useNudgeTasks } from "./use-task-nudges";

/**
 * What the Tasks page decides and does, on web
 * (`apps/web/frapp/calendar/tasks-view.tsx`) and the phone
 * (`apps/mobile/frapp/calendar/tasks-view.tsx`), which only draw it. What
 * each scope lists is `calendarTaskView`; the tick is `useTaskTicks`.
 */

/**
 * Which empty place a scope with nothing in it shows. Someone who can't manage
 * tasks sees only what is up for grabs under All, so nothing there
 * doesn't mean the chapter's board is clear.
 */
export function tasksEmptyPlace(
  scope: TaskViewScope,
  { canManage }: Pick<CalendarTaskViewData, "canManage">,
) {
  if (scope === "mine") return "myTasks";
  if (scope === "given") return "givenTasks";
  return canManage ? "chapterTasks" : "openTasks";
}

/** A section, with its place in the view for a tick to hold (`TickPlace`). */
export type PlacedSection = { section: TaskViewSection; at: number };

/** What nobody has to do yet: beside the rest on a wide page, else after it. */
const ASIDE = new Set(["up-for-grabs", "suggested", "last-year"]);

/**
 * The Tasks page's two columns (#9143). `main` is never empty while there is
 * anything.
 */
export function taskColumns(sections: readonly TaskViewSection[]): {
  main: PlacedSection[];
  aside: PlacedSection[];
} {
  const placed = sections.map((section, at) => ({ section, at }));
  const aside = placed.filter(({ section }) => ASIDE.has(section.key));
  const main = placed.filter(({ section }) => !ASIDE.has(section.key));
  return main.length === 0 ? { main: aside, aside: [] } : { main, aside };
}

/**
 * The rows a section draws and its Show all, kept for the visit. A held
 * posting past the first few opens the section whole, worked out each
 * render, so one a refetch adds later is still shown.
 */
export function useTasksViewSection(
  section: TaskViewSection,
  scope: TaskViewScope,
  posting: string | undefined,
) {
  const [showAll, setShowAll] = useKeptView(
    `calendar:tasks:${scope}:${section.key}`,
    false,
  );
  const { rows, many, whole, holds } = shownTaskViewRows(section.rows, {
    showAll,
    posting,
  });
  return {
    rows,
    /** Whether the held posting is one of them. */
    holds,
    /** Show all, or Show fewer; `null` while every row fits. */
    more: many
      ? {
          label: whole
            ? TASK_VIEW_WORDS.showFewer
            : TASK_VIEW_WORDS.showAll(section.rows.length),
          toggle: () => setShowAll(!whole),
        }
      : null,
  };
}

/** What a task's card has on its cream end. */
export type TaskRowLead =
  /** A box to press: Mark done, or with `done` Mark not done. */
  | { kind: "tick"; task: TaskRowModel; done: boolean }
  | { kind: "box"; done: boolean }
  /** Whose it is, when it isn't the viewer's own. */
  | { kind: "face"; userId: string };

/** `ticks` is whether the row has a tick to run (`useTaskTicks`). */
export function taskRowLead(
  row: Extract<TaskViewRow, { kind: "task" }>,
  ticks: boolean,
): TaskRowLead {
  if (row.untick) return { kind: "tick", task: row.untick, done: true };
  if (row.tick && ticks && !row.done)
    return { kind: "tick", task: row.tick, done: false };
  if (row.face) return { kind: "face", userId: row.face };
  return { kind: "box", done: row.done };
}

/**
 * The box a person's card shows for its lead, or none beside a face: its tick
 * where it has one, only drawn while changes are `held`.
 */
export function taskLeadBox(
  lead: TaskRowLead,
  {
    held,
    onTick,
    onUntick,
  }: {
    held: boolean;
    onTick: (task: TaskRowModel) => void;
    onUntick: (task: TaskRowModel) => void;
  },
): PaperBox | "open" | "done" | null {
  if (lead.kind === "face") return null;
  if (lead.kind === "box" || held) return lead.done ? "done" : "open";
  const { task, done } = lead;
  return taskTickBox(task.title, {
    done,
    track: done ? "tasks-view: mark not done" : "tasks-view: mark done",
    onPress: () => (done ? onUntick : onTick)(task),
  });
}

/**
 * Nudge all on the Overdue heading under All (#8003; Paul's pick,
 * 2026-12-15), an officer's: a confirm naming who it reaches, then one push
 * a person. Tasks nudged today are left out; once every one was, it reads
 * All nudged and waits. `held` is whether the chapter's writes are on hold.
 */
export function useNudgeAll(
  nudge: TaskNudgeAll,
  {
    held,
    toasts: { toast, errorToast },
  }: { held: boolean; toasts: SaysToasts },
) {
  const send = useNudgeTasks();
  // What the confirm names is what it sends: kept as it was when it opened,
  // so a refetch meanwhile can't change the list under the press.
  const [asked, setAsked] = useState<TaskNudgeAll | null>(null);
  const none = nudge.taskIds.length === 0;
  const shown = asked ?? nudge;
  return {
    label: none ? TASK_NUDGE_WORDS.noneLeft : TASK_NUDGE_WORDS.nudgeAll,
    disabled: none || held,
    ask: () => setAsked(nudge),
    asking: asked !== null,
    cancel: () => setAsked(null),
    /** The confirm's words and its press. */
    confirm: {
      title: TASK_NUDGE_WORDS.confirmTitle(shown.people.length),
      line: `${nudgePeopleLine(shown.people)} · ${TASK_NUDGE_WORDS.confirmTasks(shown.taskIds.length)}`,
      commit: TASK_NUDGE_WORDS.nudge,
      pending: send.isPending,
      onConfirm: () => {
        if (!asked) return;
        send.mutate(asked.byPerson, {
          onSuccess: (done) => {
            setAsked(null);
            toast({
              line: TASK_NUDGE_WORDS.sentMany(done.people),
              track: "tasks-view: sent many",
            });
          },
          onError: (error) => {
            setAsked(null);
            errorToast({
              line: failureLine(error, TASK_NUDGE_WORDS.failed),
            });
          },
        });
      },
    },
  };
}

/**
 * Claim on an Up for grabs row: the task it becomes opens (`openTask`), and
 * a claim that lost says why.
 */
export function useTaskRowClaim({
  toasts: { toast, errorToast },
  openTask,
  here,
}: {
  toasts: SaysToasts;
  openTask: (taskId: string) => void;
  here?: boolean;
}) {
  return useClaimPosting({
    here,
    say: (line, outcome) => {
      if (outcome === "failed") {
        errorToast({ line, track: "tasks-view: claim problem" });
        return;
      }
      // All it says of a claim that worked, in fixed words, so the words are
      // the name it is recorded under.
      toast({ line: TASK_VIEW_WORDS.claimed });
    },
    openTask: (taskId) => {
      if (taskId) openTask(taskId);
    },
  });
}
