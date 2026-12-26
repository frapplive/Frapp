"use client";

import { useMemo } from "react";
import { codeOf } from "@repo/api-sdk";
import type { TaskFormSeed } from "@repo/chat-core/task-form";
import {
  AI_SUGGESTION_COPY,
  MINUTES_PAGE_COPY,
  actionItemTaskRefusalLine,
  actionItemTaskSeed,
  actionItemWhoOf,
  isModuleEnabled,
  minutesPreviewCuts,
  type ActionItemWho,
  type MeetingActionItem,
} from "@repo/validation";
import { tickOf } from "./calendar-task-view";
import { AGENDA_WORDS } from "./event-agenda";
import {
  filterMinutesTasks,
  type MinutesPartRow,
  type MinutesPeople,
  type MinutesPerson,
  type MinutesTaskRow,
  type MinutesTasksFilter,
  type MinutesYoursRow,
  type PostedMinutes,
} from "./event-minutes";
import { EVENT_PAGE_WORDS } from "./event-page";
import { type PaperBox, taskTickBox } from "./paper-box";
import { useShownRows } from "./shown-rows";
import { readTaskRows } from "./task-page";
import { useHeldTicks } from "./task-ticks";
import type { Notice } from "./use-failure-line";
import { actionItemTaskIsFor, useMakeActionItemTask } from "./use-meetings";
import { useCurrentChapter } from "./use-chapters";
import { useTasks } from "./use-tasks";
import { useViewerUserId } from "./use-user";

/**
 * What a meeting's page does above its drawing, for web's and the phone's
 * `frapp/events/`: its rows, the Show all cut, the box on the reader's own
 * tasks, Tasks' filter and sections, and People's sections. Each platform
 * draws them its own way.
 */

/**
 * The rows under the minutes, each opening a page of its own: what the
 * minutes hold, then the meeting's agenda, and who came where nothing on the
 * ticket says it (`people`).
 */
export function minutesPageRows(
  parts: readonly MinutesPartRow[],
  { agenda, people }: { agenda: boolean; people: boolean },
): MinutesPartRow[] {
  return [
    ...parts,
    ...(agenda
      ? [{ part: "agenda" as const, label: AGENDA_WORDS.heading, count: null }]
      : []),
    ...(people
      ? [
          {
            part: "people" as const,
            label: EVENT_PAGE_WORDS.people,
            count: null,
          },
        ]
      : []),
  ];
}

/** What a box needs of the task it is on, on the page or in Tasks. */
type MinutesBoxRow = Pick<MinutesYoursRow, "taskId" | "title"> &
  Pick<MinutesTaskRow, "status">;

/**
 * The box on each of the reader's own tasks: ticked in place where one press
 * is all it takes, saved at once with Undo as everywhere else
 * (`useHeldTicks`), and otherwise only drawn. One the minutes never made a
 * task has a box too: it is theirs, open.
 */
export function useYoursBoxes(
  rows: readonly MinutesBoxRow[],
  notify: (notice: Notice) => void,
  /** The app's `usePaidWriteHold`: a task can't be changed right now. */
  isHeld: boolean,
): (row: MinutesBoxRow) => PaperBox | "open" | "done" {
  const viewerId = useViewerUserId();
  const chapter = useCurrentChapter().data as
    { enabled_modules?: Record<string, boolean> } | undefined;
  const refused =
    isHeld ||
    (chapter !== undefined &&
      !isModuleEnabled(chapter.enabled_modules, "tasks"));
  const { held, tick, untickRow } = useHeldTicks<null>(notify);
  const tasks = useTasks({ enabled: rows.some(({ taskId }) => !!taskId) });
  const byId = useMemo(
    () => new Map(readTaskRows(tasks.data).map((task) => [task.id, task])),
    [tasks.data],
  );
  return (row) => {
    const { taskId, title, status } = row;
    const ticked = taskId ? held[taskId] : undefined;
    if (taskId && ticked) {
      return taskTickBox(title, {
        done: true,
        track: "Tick",
        onPress: () => untickRow(taskId, ticked.task),
      });
    }
    if (status === "done") return "done";
    const own = taskId ? byId.get(taskId) : undefined;
    // Minutes link one task for an item with several people, a copy each, and
    // an officer reads them all: only the reader's own copy is theirs to tick.
    const task =
      own && !refused && own.assigneeId === viewerId ? tickOf(own) : null;
    if (!taskId || !task) return "open";
    return taskTickBox(title, {
      done: false,
      track: "Tick",
      onPress: () => void tick(task, taskId, null),
    });
  };
}

/**
 * A list that shows its first `shown`, then Show all (the minutes' preview
 * rule, `minutesPreviewCuts`): decisions, and Tasks' and People's sections.
 * `moreLabel` is the Show all or Show fewer under it.
 */
export function useMinutesShownRows<T>(
  rows: readonly T[],
  shown: number,
): {
  visible: readonly T[];
  cuts: boolean;
  moreLabel: string;
  toggleAll: () => void;
} {
  const list = useShownRows(
    rows,
    shown,
    MINUTES_PAGE_COPY,
    minutesPreviewCuts(rows.length, shown),
  );
  return {
    visible: list.visible,
    cuts: list.cuts,
    moreLabel: list.label,
    toggleAll: list.toggle,
  };
}

type ReadyMinutesTasks = Extract<PostedMinutes["tasks"], { status: "ready" }>;

/** One of a posted meeting's Tasks sections, in the order they draw. */
export interface MinutesTasksSection {
  key: "open" | "done" | "not-tasks";
  title: string;
  count: string | number;
  rows: MinutesTaskRow[];
  /**
   * Its heading holds All or Mine, while the reader has tasks of their own:
   * the first section with rows, or Open, drawn with none.
   */
  filterable: boolean;
}

/**
 * A posted meeting's Tasks, All or Mine: Open with how many are overdue,
 * Done, then what never became a task, and the two choices.
 */
export function minutesTasksView(
  tasks: ReadyMinutesTasks,
  filter: MinutesTasksFilter,
): {
  sections: MinutesTasksSection[];
  options: { value: MinutesTasksFilter; label: string; count: number }[];
} {
  const copy = MINUTES_PAGE_COPY.tasks;
  const shown = filterMinutesTasks(tasks, filter);
  // Whose is asked for once, in the first heading there is.
  const first =
    shown.open.length > 0
      ? "open"
      : shown.done.length > 0
        ? "done"
        : shown.notTasks.length > 0
          ? "not-tasks"
          : "open";
  const holdsFilter = (key: MinutesTasksSection["key"]) =>
    tasks.mine > 0 && key === first;
  return {
    sections: [
      {
        key: "open",
        title: copy.open,
        count:
          shown.overdue > 0
            ? `${shown.open.length} · ${copy.overdue(shown.overdue)}`
            : shown.open.length,
        rows: shown.open,
        filterable: holdsFilter("open"),
      },
      {
        key: "done",
        title: copy.done,
        count: shown.done.length,
        rows: shown.done,
        filterable: holdsFilter("done"),
      },
      {
        key: "not-tasks",
        title: copy.notTasks,
        count: shown.notTasks.length,
        rows: shown.notTasks,
        filterable: holdsFilter("not-tasks"),
      },
    ],
    options: [
      { value: "all", label: copy.all, count: tasks.total },
      { value: "mine", label: copy.mine, count: tasks.mine },
    ],
  };
}

/** People's sections: Didn't come, then Came. */
export function minutesPeopleSections(
  people: Extract<MinutesPeople, { status: "ready" }>,
): { key: "missed" | "came"; title: string; rows: MinutesPerson[] }[] {
  const copy = MINUTES_PAGE_COPY.people;
  return [
    { key: "missed", title: copy.didntCome, rows: people.missed },
    { key: "came", title: copy.came, rows: people.came },
  ];
}

/**
 * A draft's action items with the one at `index` changed by `update`, or
 * removed where `update` gives `null`: what the writing page hands its
 * editor.
 */
export function withDraftActionItem(
  items: readonly MeetingActionItem[],
  index: number,
  update: (item: MeetingActionItem) => MeetingActionItem | null,
): MeetingActionItem[] {
  return items.flatMap((item, at) => {
    if (at !== index) return [item];
    const changed = update(item);
    return changed ? [changed] : [];
  });
}

/**
 * Make a task's form, opened on an action item (#6062): its words cut to a
 * name, the people the minutes named and the day they gave, each editable
 * before Create task.
 */
export function actionItemFormSeed(item: MeetingActionItem): TaskFormSeed {
  const seed = actionItemTaskSeed(item);
  const who = actionItemWhoOf(item);
  return {
    title: seed.title,
    description: null,
    assigneeIds: who.kind === "people" ? [...who.userIds] : [],
    due: seed.dueDay,
  };
}

/** Why making an item a task was refused, in words an officer can act on. */
export function actionItemTaskRefusal(error: unknown): string {
  return (
    actionItemTaskRefusalLine(codeOf(error)) ?? AI_SUGGESTION_COPY.tryAgain
  );
}

/** What making an item a task came to, for the app to say. */
export type MinutesItemTaskOutcome =
  { ok: true; line: string } | { ok: false; line: string; detail: string };

/**
 * Assign and Make a task on posted minutes' Tasks rows (#6062), over the
 * action-item route (`useMakeActionItemTask`), so the task links to the
 * minutes by id and an item gets one task however it got it: one with a
 * suggestion waiting accepts that suggestion, and one already a task is
 * answered with it, said as such. The row turns into an Open task at once.
 */
export function useMinutesItemTask(meetingId: string) {
  const make = useMakeActionItemTask();
  const send = async (
    row: Pick<MinutesTaskRow, "index" | "item">,
    fields: { assigneeIds: string[]; title?: string; due?: string | null },
  ): Promise<string> => {
    const mark = await make.mutateAsync({
      meetingId,
      index: row.index,
      body: {
        text: row.item.text,
        assignee_ids: fields.assigneeIds,
        ...(fields.title !== undefined ? { title: fields.title } : {}),
        // Left out, the server keeps the day the minutes named.
        ...(fields.due !== undefined ? { due_date: fields.due } : {}),
      },
    });
    // An item already a task is answered with that task, unchanged.
    return actionItemTaskIsFor(mark, fields.assigneeIds)
      ? AI_SUGGESTION_COPY.created
      : (actionItemTaskRefusalLine("meeting.action_item.already_task") ??
          AI_SUGGESTION_COPY.created);
  };
  return {
    pending: make.isPending,
    /**
     * The row's Assign: a task for the people picked, on the minutes' day.
     * Nothing while nobody is picked, or while one is being made.
     */
    assign: async (
      row: Pick<MinutesTaskRow, "index" | "item">,
      who: ActionItemWho,
    ): Promise<MinutesItemTaskOutcome | null> => {
      const assigneeIds = who.kind === "people" ? [...who.userIds] : [];
      if (assigneeIds.length === 0 || make.isPending) return null;
      try {
        return { ok: true, line: await send(row, { assigneeIds }) };
      } catch (error) {
        return {
          ok: false,
          line: AI_SUGGESTION_COPY.acceptFailed,
          detail: actionItemTaskRefusal(error),
        };
      }
    },
    /**
     * Make a task's Create task, with what the form holds; throws when
     * refused (`actionItemTaskRefusal` words it), answers the toast's line.
     */
    create: (
      row: Pick<MinutesTaskRow, "index" | "item">,
      form: { title: string; assigneeIds: string[]; due: string | null },
    ): Promise<string> =>
      send(row, {
        assigneeIds: form.assigneeIds,
        title: form.title,
        due: form.due,
      }),
  };
}
