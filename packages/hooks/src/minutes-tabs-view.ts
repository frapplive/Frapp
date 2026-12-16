import { useState } from "react";
import { codeOf } from "@repo/api-sdk";
import type { TaskFormSeed } from "@repo/chat-core/task-form";
import {
  AI_SUGGESTION_COPY,
  MINUTES_PAGE_COPY,
  MINUTES_TAB_COPY,
  actionItemTaskRefusalLine,
  actionItemTaskSeed,
  actionItemWhoOf,
  minutesPreviewCuts,
  type ActionItemWho,
  type MeetingActionItem,
  type MinutesTab,
} from "@repo/validation";
import { actionItemTaskIsFor, useMakeActionItemTask } from "./use-meetings";
import { useShownRows } from "./shown-rows";
import { useComingUpTracking } from "./coming-up-tracking";
import {
  filterMinutesTasks,
  type MinutesComingUpRow,
  type MinutesPeople,
  type MinutesPerson,
  type MinutesTaskRow,
  type MinutesTasksFilter,
  type PostedMinutes,
  type TabbedMinutes,
} from "./event-minutes";

/**
 * What a meeting's tabs do above their drawing, for web's and the phone's
 * `frapp/events/minutes-tabs.tsx`: which tabs show, the Show all cut, which
 * decisions are open, Tasks' filter and sections, People's sections, and a
 * draft's action item edits. Each platform draws them its own way.
 */

/** The tabs drawn: People only where the chapter shows readers attendance. */
export function minutesTabsShown(
  tabs: readonly MinutesTab[],
  people: MinutesPeople | null,
): readonly MinutesTab[] {
  return people ? tabs : tabs.filter((tab) => tab !== "people");
}

/**
 * The tabs drawn, each with its name and, on a draft's Tasks, how many of
 * its action items have nobody yet: Suggested tasks plus To tell rows with
 * nobody picked, which Post would turn into tasks for nobody. Both apps show
 * it on the tab in the warning colour until each has someone or is removed
 * (Paul, 2026-12-14), and show nothing once none is left or it has posted.
 */
export function minutesTabEntries(
  minutes: TabbedMinutes,
  people: MinutesPeople | null,
): { value: MinutesTab; label: string; unassigned: number | null }[] {
  const unassigned = () =>
    "editor" in minutes
      ? minutes.tasks.nobody.length +
        minutes.tasks.tell.filter((row) => row.to.kind === "open").length
      : 0;
  return minutesTabsShown(minutes.tabs, people).map((value) => {
    const count = value === "tasks" ? unassigned() : 0;
    return {
      value,
      label: MINUTES_TAB_COPY.tabs[value],
      unassigned: count > 0 ? count : null,
    };
  });
}

/** No dates are read for the create check: only who may make an event. */
const NO_DATES: readonly { date: string; text: string }[] = [];

/**
 * Whether Summary's Coming up offers Add to Calendar: to whoever may make an
 * event, and never on a draft, which adds nothing to the calendar before it
 * posts.
 */
export function useMinutesCanAddEvents(draft: boolean): boolean {
  return useComingUpTracking(NO_DATES).canCreateEvents && !draft;
}

/** A Coming up row's line: its words, and "On the calendar" once it has an event. */
export function minutesComingUpMeta(row: MinutesComingUpRow): string {
  return row.eventId
    ? `${row.text} · ${MINUTES_PAGE_COPY.onTheCalendar}`
    : row.text;
}

/**
 * A list that shows its first `shown`, then Show all (the minutes' preview
 * rule, `minutesPreviewCuts`): Notes' decisions and Tasks' and People's
 * sections. `moreLabel` is the Show all or Show fewer under it.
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

/** Which of Notes' decisions are open in place: the first, to begin with. */
export function useMinutesDecisionsOpened(): {
  isOpen: (index: number) => boolean;
  toggle: (index: number) => void;
} {
  const [opened, setOpened] = useState<ReadonlySet<number>>(() => new Set([0]));
  return {
    isOpen: (index) => opened.has(index),
    toggle: (index) =>
      setOpened((now) => {
        const next = new Set(now);
        if (next.has(index)) next.delete(index);
        else next.add(index);
        return next;
      }),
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
   * Holds the Filter button: Open, while the reader has tasks of their own to
   * filter to. A filterable section draws even with no rows.
   */
  filterable: boolean;
}

/**
 * A posted meeting's Tasks under its Filter: Open with how many are overdue,
 * Done, then what never became a task, and the Filter's two choices.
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
        // Open always heads the list while there is a Filter to hold.
        filterable: tasks.mine > 0,
      },
      {
        key: "done",
        title: copy.done,
        count: shown.done.length,
        rows: shown.done,
        filterable: false,
      },
      {
        key: "not-tasks",
        title: copy.notTasks,
        count: shown.notTasks.length,
        rows: shown.notTasks,
        filterable: false,
      },
    ],
    options: [
      { value: "all", label: copy.everyones, count: tasks.total },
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
 * removed where `update` gives `null`: what the draft's Tasks hands its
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
 * Whether a Tasks row offers Assign and Make a task (#6062): an item that
 * never became a task, for a reader who may give tasks. A row already a
 * task, made here or accepted through Suggested tasks, has neither.
 */
export function minutesRowMakeable(
  row: Pick<MinutesTaskRow, "status">,
  tasks: { canMake: boolean },
): boolean {
  return tasks.canMake && row.status === null;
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
  | { ok: true; line: string }
  | { ok: false; line: string; detail: string };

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
