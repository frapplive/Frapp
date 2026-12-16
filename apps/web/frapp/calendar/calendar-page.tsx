"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { localIsoDate, parseBareDateLocalNoon } from "@repo/formatting";
import {
  CALENDAR_WORDS,
  useCalendarData,
  useMyPermissions,
  useNow,
  type CalendarViewKey,
} from "@repo/hooks";
import {
  EVENT_CREATE_PERMISSIONS,
  TASK_CREATE_PERMISSIONS,
  WEB_ADDRESS_PARAMS,
  canAll,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import {
  CHAT_PATH,
  newIntentPath,
  PLACE_PATHS,
  shellPage,
} from "../shell/pages";
import { NewButton, PaneHeader } from "../ui/pane-header";
import { Pane, PaneBody } from "../ui/pane";
import { ViewSwitch } from "../ui/segments";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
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
import { CalendarFilters } from "./calendar-filters";
import { MonthView } from "./month-view";
import { ScheduleView } from "./schedule-view";
import { TasksView } from "./tasks-view";
import { TASK_LIST_MARK } from "../tasks/task-panel";

const VIEWS = [
  { value: "schedule", label: CALENDAR_WORDS.schedule },
  { value: "month", label: CALENDAR_WORDS.month },
  { value: "tasks", label: CALENDAR_WORDS.tasks },
] as const satisfies readonly { value: CalendarViewKey; label: string }[];

/** New event and New task (3A9, #7008): Calendar's own forms. */
const NEW_EVENT_PATH = newIntentPath(PLACE_PATHS.calendar);
const NEW_TASK_PATH = newIntentPath(PLACE_PATHS.calendar, NEW_TASK_INTENT);

/** `/events?day=2026-12-14`: that day in Schedule. */
function dayPath(day: string): string {
  return `${PLACE_PATHS.calendar}?${WEB_ADDRESS_PARAMS.events.day}=${day}`;
}

/** A day named in the address: `?day=2026-12-14`, or nothing. */
function dayParam(value: string | null): string | undefined {
  // Round-tripped, so a day the calendar has no such date for (February 31)
  // is no day at all, as today's page reads it, not March 3 drawn twice.
  const at = value ? parseBareDateLocalNoon(value) : null;
  return at && localIsoDate(at) === value ? value : undefined;
}

/**
 * Calendar in the new look (#7002 Schedule, #7003 Month; boards R2Schedule,
 * R2Month, R15Required), at `/events`. Schedule, Month and Tasks in the
 * header; under it Mine or Whole chapter, Required, and which event types
 * show (`CalendarFilters`). What each view lists is worked out once for web
 * and the phone (`@repo/hooks/calendar-view`).
 *
 * `?day=` lands on that day in Schedule (the Month's day numbers link
 * there). An event opens its new page (`?event=`, 3A6 #7005), and New
 * event its form (`?new=1`, 3A9 #7008), drawn only for who may make one
 * (`EVENT_CREATE_PERMISSIONS`) and greyed while the chapter's plan holds
 * writes; on Tasks it is New task (`?new=task`, `TASK_CREATE_PERMISSIONS`). Tasks (3A5, #7004) is its own view and its own reads
 * (`TasksView`); `?view=tasks` opens on it, and `?posting=<id>` opens it on
 * Whole chapter with that posting held in Up for grabs (#7713).
 */
export function CalendarPage({
  hidden = false,
}: {
  /**
   * Under a task open in its place, in a narrow window (#8003): kept
   * mounted, so closing the task finds the list as it was.
   */
  hidden?: boolean;
} = {}) {
  const router = useRouter();
  const params = useSearchParams();
  const page = shellPage(PLACE_PATHS.calendar);
  const now = new Date(useNow());
  const day = dayParam(params.get(WEB_ADDRESS_PARAMS.events.day));
  // `?posting=<id>` (a task up for grabs, today's `/activity?posting=`,
  // #7713) opens Tasks on Whole chapter, where Up for grabs lists every
  // posting, with that one held (and open beside it, #7840). Read once, as
  // the view and scope are; the posting open now is read live below.
  const [posting] = useState(
    () => params.get(CALENDAR_POSTING_PARAM)?.trim() || undefined,
  );
  // `?view=tasks` (an old Activity or Tasks link, #7004) opens on Tasks.
  // A task's address (`?task=`, a link, a push or a chat chip) opens
  // Tasks with that task beside it (#8003).
  const tasksAsked =
    posting !== undefined ||
    params.get(WEB_ADDRESS_PARAMS.events.view) === CALENDAR_TASKS_VIEW ||
    params.get(WEB_ADDRESS_PARAMS.events.task) !== null;
  const [view, setView] = useState<CalendarViewKey>(
    tasksAsked ? "tasks" : "schedule",
  );
  // `?whose=chapter` (Everyone's tasks or a group's, from an old link)
  // opens Tasks on Whole chapter.
  const [taskScope, setTaskScope] = useState<TaskViewScope>(() =>
    posting
      ? "chapter"
      : taskViewScopeOf(params.get(WEB_ADDRESS_PARAMS.events.whose)),
  );
  const taskView = useCalendarTaskView(taskScope, {
    enabled: view === "tasks",
  });
  const [month, setMonth] = useState(() => day ?? localIsoDate(now));
  const data = useCalendarData(now, parseBareDateLocalNoon(month) ?? now);
  const permissions = useMyPermissions();
  const canCreate = canAll(
    EVENT_CREATE_PERMISSIONS,
    permissions.data?.permissions,
  );
  const canGive = canAll(
    TASK_CREATE_PERMISSIONS,
    permissions.data?.permissions,
  );
  const hold = usePaidWriteHold();

  // A day's number on Month opens it in Schedule: the address changes, and
  // the view follows it below.
  const [landed, setLanded] = useState(day);
  if (day !== landed) {
    setLanded(day);
    if (day) setView("schedule");
  }

  let body;
  if (view === "tasks") {
    body = (
      <TasksView
        view={taskView}
        scope={taskScope}
        onScope={setTaskScope}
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
  } else if (data.loading) {
    body = (
      <Skeleton label={CALENDAR_WORDS.loading}>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Skeleton>
    );
  } else if (view === "schedule") {
    body = (
      <ScheduleView
        data={data}
        now={now}
        day={day}
        onOverdue={() => setView("tasks")}
      />
    );
  } else {
    body = (
      <MonthView
        data={data}
        now={now}
        month={month}
        dayHref={dayPath}
        // The same day again changes no address, so the view follows the
        // press as well as the address.
        onDay={() => setView("schedule")}
      />
    );
  }

  return (
    <Pane hidden={hidden} {...{ [TASK_LIST_MARK]: "" }}>
      <PaneHeader
        title={page.title}
        views={
          <ViewSwitch
            label={CALENDAR_WORDS.views}
            views={VIEWS}
            value={view}
            onChange={setView}
          />
        }
        action={
          view === "tasks" ? (
            canGive ? (
              <NewButton
                thing={CALENDAR_WORDS.task}
                unmet={hold.hold}
                onClick={() => router.push(NEW_TASK_PATH)}
              />
            ) : undefined
          ) : canCreate ? (
            <NewButton
              thing={CALENDAR_WORDS.event}
              unmet={hold.hold}
              onClick={() => router.push(NEW_EVENT_PATH)}
            />
          ) : undefined
        }
        onClose={page.closes ? () => router.push(CHAT_PATH) : undefined}
      />
      <PaneBody>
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
