import { useState } from "react";
import {
  MINUTES_PAGE_COPY,
  MINUTES_TAB_COPY,
  minutesPreviewCuts,
  type MeetingActionItem,
  type MinutesTab,
} from "@repo/validation";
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
 * The tabs drawn, each with its name and, on a draft's Tasks with action
 * items, how many it holds (R7Phones 8: "Tasks 18"), which the phone shows
 * on the tab and web doesn't.
 */
export function minutesTabEntries(
  minutes: TabbedMinutes,
  people: MinutesPeople | null,
): { value: MinutesTab; label: string; draftCount: number | null }[] {
  return minutesTabsShown(minutes.tabs, people).map((value) => ({
    value,
    label: MINUTES_TAB_COPY.tabs[value],
    draftCount:
      value === "tasks" && "editor" in minutes && minutes.tasks.total > 0
        ? minutes.tasks.total
        : null,
  }));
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
  const [all, setAll] = useState(false);
  const cuts = minutesPreviewCuts(rows.length, shown);
  return {
    visible: all || !cuts ? rows : rows.slice(0, shown),
    cuts,
    moreLabel: all
      ? MINUTES_PAGE_COPY.showFewer
      : MINUTES_PAGE_COPY.showAll(rows.length),
    toggleAll: () => setAll(!all),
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
