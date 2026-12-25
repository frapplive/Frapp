"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { localIsoDate, parseBareDateLocalNoon } from "@repo/formatting";
import {
  CALENDAR_WORDS,
  calendarTaskOpenId,
  useCalendarData,
  useCalendarDay,
  useNow,
  type CalendarViewKey,
} from "@repo/hooks";
import {
  EVENT_CREATE_PERMISSIONS,
  TASK_CREATE_PERMISSIONS,
  WEB_ADDRESS_PARAMS,
  canAll,
} from "@repo/validation";
import { useKeptView } from "@repo/hooks/kept-view";
import { useShellLook } from "@repo/hooks/shell-look";
import { usePaidWriteHold } from "../chat/chapter-modules";
import {
  CHAT_PATH,
  newIntentPath,
  PLACE_PATHS,
  shellPage,
} from "../shell/pages";
import { useCameBack, useSettleHere } from "../shell/place-address";
import { ReadOnlyRow } from "../shell/read-only-row";
import { NewButton, PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { ViewSwitch } from "../ui/segments";
import { ErrorCard } from "../ui/states";
import {
  taskViewScopeOf,
  useCalendarTaskView,
  type TaskViewScope,
} from "@repo/hooks/calendar-task-view";
import {
  CALENDAR_POSTING_PARAM,
  CALENDAR_TASKS_VIEW,
  NEW_TASK_INTENT,
} from "../tasks/task-paths";
import { ScheduleBars } from "./calendar-bars";
import { CalendarFilters } from "./calendar-filters";
import { MonthView } from "./month-view";
import { useCalendarMoves } from "./calendar-moves";
import { ScheduleView } from "./schedule-view";
import { TasksView } from "./tasks-view";
import {
  PANEL_LIST_MARK,
  openFromList,
  useRegisterDayItems,
  validDayParam,
  type PanelItem,
} from "./calendar-panel";

const VIEWS = [
  { value: "schedule", label: CALENDAR_WORDS.schedule },
  { value: "month", label: CALENDAR_WORDS.month },
  { value: "tasks", label: CALENDAR_WORDS.tasks },
] as const satisfies readonly { value: CalendarViewKey; label: string }[];

/** New event and New task (3A9, #7008): Calendar's own forms. */
const NEW_EVENT_PATH = newIntentPath(PLACE_PATHS.calendar);
const NEW_TASK_PATH = newIntentPath(PLACE_PATHS.calendar, NEW_TASK_INTENT);

/**
 * Calendar in the new look (#7002 Schedule, #7003 Month; boards R2Schedule,
 * R2Month, R15Required), at `/events`. Schedule, Month and Tasks in the
 * header; under it Mine or Whole chapter, Required, and which event types
 * show (`CalendarFilters`). What each view lists is worked out once for web
 * and the phone (`@repo/hooks/calendar-view`).
 *
 * `?day=` opens Month with that day beside it in the side pane. An event
 * opens its new page (`?event=`, 3A6 #7005), and New event its form
 * (`?new=1`, 3A9 #7008), drawn only for who may make one
 * (`EVENT_CREATE_PERMISSIONS`) and greyed while the chapter's plan holds
 * writes; on Tasks it is New task (`?new=task`, `TASK_CREATE_PERMISSIONS`). Tasks (3A5, #7004) is its own view and its own reads
 * (`TasksView`); `?view=tasks` opens on it, and `?posting=<id>` opens it on
 * Whole chapter with that posting held in Up for grabs (#7713).
 */
export function CalendarPage({
  hidden = false,
}: {
  /**
   * Under what is open in its place, a form or, in a narrow window, a task
   * (#8003): kept mounted, so closing it finds the list as it was, and the
   * focus the button that opened it (#8888).
   */
  hidden?: boolean;
} = {}) {
  const router = useRouter();
  const go = useCalendarMoves();
  const params = useSearchParams();
  const page = shellPage(PLACE_PATHS.calendar);
  const now = new Date(useNow());
  const day = validDayParam(params.get(WEB_ADDRESS_PARAMS.events.day));
  // `?posting=<id>` (a task up for grabs, today's `/activity?posting=`,
  // #7713) opens Tasks on Whole chapter, where Up for grabs lists every
  // posting, with that one held (and open beside it, #7840). Read once, as
  // the view and scope are; the posting open now is read live below.
  const [posting] = useState(
    () => params.get(CALENDAR_POSTING_PARAM)?.trim() || undefined,
  );
  // `?view=tasks` (an old Activity or Tasks link, #7004) opens on Tasks.
  // A task's address (`?task=`, a link, a push or a chat chip) opens
  // Tasks with that task beside it (#8003). `?day=` opens Month with that
  // day beside it.
  const tasksAsked =
    posting !== undefined ||
    params.get(WEB_ADDRESS_PARAMS.events.view) === CALENDAR_TASKS_VIEW ||
    (params.get(WEB_ADDRESS_PARAMS.events.task) !== null && day === undefined);
  // The view, the month and whose tasks are there again when the Calendar is
  // (#8644): after a form took its place, or a visit to another page. An
  // address it wasn't left at is a link, and what that asks for wins.
  const cameBack = useCameBack();
  const [view, setView] = useKeptView<CalendarViewKey>(
    "calendar:view",
    "schedule",
    cameBack ? undefined : tasksAsked ? "tasks" : day ? "month" : undefined,
  );
  // `?whose=chapter` (Everyone's tasks or a group's, from an old link)
  // opens Tasks on Whole chapter.
  const whose = params.get(WEB_ADDRESS_PARAMS.events.whose);
  const [taskScope, setTaskScope] = useKeptView<TaskViewScope>(
    "calendar:tasks",
    "mine",
    cameBack
      ? undefined
      : posting
        ? "chapter"
        : whose !== null
          ? taskViewScopeOf(whose)
          : undefined,
  );
  const taskView = useCalendarTaskView(taskScope, {
    enabled: view === "tasks",
  });
  const [month, setMonth] = useKeptView(
    "calendar:month",
    localIsoDate(now),
    cameBack ? undefined : day,
  );
  const data = useCalendarData(now, parseBareDateLocalNoon(month) ?? now);
  const dayEntry = useCalendarDay(data, now, day ?? month);
  const dayItems = useMemo<readonly PanelItem[] | null>(() => {
    if (!day) return null;
    const items: PanelItem[] = [];
    for (const row of dayEntry.rows) {
      if (row.kind === "event") {
        items.push({
          kind: row.event.council ? "council" : "event",
          id: row.event.id,
        });
      } else if (row.kind === "task") {
        const taskId = calendarTaskOpenId(row.task);
        if (taskId) items.push({ kind: "task", id: taskId });
      }
    }
    return items;
  }, [day, dayEntry.rows]);
  useRegisterDayItems(dayItems);
  // As this browser last saw them until the live ones land (#8691), so New
  // doesn't arrive late and take the views' place. The form it opens checks
  // the live ones.
  const { permissions } = useShellLook().access;
  const settle = useSettleHere();
  const canCreate = canAll(EVENT_CREATE_PERMISSIONS, permissions);
  const canGive = canAll(TASK_CREATE_PERMISSIONS, permissions);
  const hold = usePaidWriteHold();

  // A day the address moves to while the page is open shows Month at that
  // day too, before it paints.
  const seenDay = useRef(day);
  useLayoutEffect(() => {
    if (day === seenDay.current) return;
    seenDay.current = day;
    if (!day) return;
    setView("month");
    setMonth(day);
  }, [day, setView, setMonth]);

  const switchView = (nextView: CalendarViewKey) => {
    setView(nextView);
    if (
      nextView !== "month" &&
      params.get(WEB_ADDRESS_PARAMS.events.day) !== null
    ) {
      const next = new URLSearchParams(params.toString());
      next.delete(WEB_ADDRESS_PARAMS.events.day);
      const query = next.toString();
      go.step(
        query ? `${PLACE_PATHS.calendar}?${query}` : PLACE_PATHS.calendar,
      );
    }
  };

  const newEvent =
    canCreate && !hold.chatOnly ? () => go.open(NEW_EVENT_PATH) : undefined;
  const newTask =
    canGive && !hold.chatOnly ? () => go.open(NEW_TASK_PATH) : undefined;

  let body;
  if (view === "tasks") {
    body = (
      <TasksView
        view={taskView}
        scope={taskScope}
        onScope={setTaskScope}
        onNew={newTask}
        unmet={hold.hold}
        posting={posting}
        // The posting open beside the list now (#7840), held grey too.
        openPosting={params.get(CALENDAR_POSTING_PARAM)?.trim() || undefined}
      />
    );
  } else if (data.failed) {
    body = (
      <ErrorCard
        title={CALENDAR_WORDS.cantLoad}
        retrying={data.retrying}
        onRetry={data.retry}
      />
    );
  } else if (data.loading && view === "schedule") {
    body = <ScheduleBars />;
  } else if (view === "schedule") {
    body = (
      <ScheduleView
        data={data}
        now={now}
        onOverdue={() => switchView("tasks")}
        onNew={newEvent}
        unmet={hold.hold}
      />
    );
  } else {
    body = <MonthView data={data} now={now} month={month} />;
  }

  return (
    <Pane
      hidden={hidden}
      onClickCapture={(event) => {
        settle();
        openFromList(event);
      }}
      {...{ [PANEL_LIST_MARK]: "" }}
    >
      <PaneHeader
        title={page.title}
        views={
          <ViewSwitch
            label={CALENDAR_WORDS.views}
            views={VIEWS}
            value={view}
            onChange={switchView}
          />
        }
        action={
          view === "tasks" ? (
            newTask ? (
              <NewButton
                thing={CALENDAR_WORDS.task}
                unmet={hold.hold}
                onClick={newTask}
              />
            ) : undefined
          ) : newEvent ? (
            <NewButton
              thing={CALENDAR_WORDS.event}
              unmet={hold.hold}
              onClick={newEvent}
            />
          ) : undefined
        }
        onClose={page.closes ? () => router.push(CHAT_PATH) : undefined}
      />
      <PaneBody keep={`calendar:${view}`}>
        <ReadOnlyRow />
        {view === "tasks" ? null : (
          <CalendarFilters
            data={data}
            month={
              view === "month"
                ? { value: month, onChange: setMonth, now }
                : undefined
            }
          />
        )}
        {body}
      </PaneBody>
    </Pane>
  );
}
