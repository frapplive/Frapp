"use client";

import { useSearchParams } from "next/navigation";
import { localIsoDate } from "@repo/formatting";
import {
  CALENDAR_WORDS,
  clearCalendarFilters,
  useCalendarData,
  useCalendarSchedule,
  useNow,
  useWallPage,
} from "@repo/hooks";
import { useWaitingOnYou } from "@repo/hooks/calendar-task-view";
import { useShellLook } from "@repo/hooks/shell-look";
import {
  EVENT_CREATE_PERMISSIONS,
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
import { useCameBack, useSettleHere } from "../shell/place-address";
import { ReadOnlyRow } from "../shell/read-only-row";
import { TaskMenuHost } from "../tasks/task-menu";
import { CALENDAR_TASKS_PATH, newEventOnPath } from "../tasks/task-paths";
import { Pane, PaneBody } from "../ui/pane";
import { NewButton, PaneHeader } from "../ui/pane-header";
import { ErrorCard } from "@repo/ui/web/error-card";
import { DayBars } from "./calendar-bars";
import { CalendarColumns, useWallBeside } from "./calendar-columns";
import { CalendarDays, WaitingOnYou } from "./calendar-days";
import { useCalendarMoves } from "./calendar-moves";
import {
  calendarDayAddress,
  openFromList,
  PANEL_LIST_MARK,
  validDayParam,
} from "./calendar-panel";
import { ShownMenu } from "./shown-menu";
import { WallCalendar } from "./wall-calendar";
import { useRouter } from "@repo/ui/web/page-move";

/**
 * Calendar on web (#9143), at `/events`, the phone's
 * `calendar/calendar-screen.tsx`: the calendar on the wall and what waits on
 * an officer, with what is on from the day picked beside them, or under them
 * where there is no room. Whose it shows and what is on it are the word
 * beside its name. Tasks have a page of their own (`TasksPage`), which that
 * word's list and the notes here open.
 *
 * `?day=` is the day picked. An event opens beside it (`?event=`, 3A6 #7005),
 * and New event its form (`?new=1`, 3A9 #7008), drawn only for who may make
 * one (`EVENT_CREATE_PERMISSIONS`) and greyed while the chapter's plan holds
 * writes. It starts on the day picked.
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
  const today = localIsoDate(now);
  const picked = validDayParam(params.get(WEB_ADDRESS_PARAMS.events.day));
  const day = picked ?? today;
  const cameBack = useCameBack();
  const wall = useWallPage(
    day,
    (next) => go.step(calendarDayAddress(params, next)),
    now,
    // Come back to, it is on the page it was left on.
    { asked: picked !== undefined && !cameBack },
  );
  const data = useCalendarData(now, [wall.page, day]);
  const schedule = useCalendarSchedule(data, now, day);
  const waiting = useWaitingOnYou(data.taskRows);
  // As this browser last saw them until the live ones land (#8691), so New
  // doesn't arrive late. The form it opens checks the live ones.
  const { permissions } = useShellLook().access;
  const settle = useSettleHere();
  const hold = usePaidWriteHold();
  const room = useWallBeside();
  const { beside } = room;
  const showsWaiting = beside || day === today;

  const newEvent =
    canAll(EVENT_CREATE_PERMISSIONS, permissions) && !hold.chatOnly
      ? () =>
          go.open(
            picked
              ? newEventOnPath(picked)
              : newIntentPath(PLACE_PATHS.calendar),
          )
      : undefined;

  const notes =
    !data.loading && showsWaiting && waiting ? (
      <WaitingOnYou waiting={waiting} />
    ) : null;
  let days;
  if (data.failed) {
    days = (
      <ErrorCard
        title={CALENDAR_WORDS.cantLoad}
        retrying={data.retrying}
        onRetry={data.retry}
      />
    );
  } else if (data.loading || (!beside && showsWaiting && waiting === null)) {
    // Under what waits on you, the days come with it: the bars stand for both,
    // in one column, so nothing drawn is pushed down.
    days = <DayBars />;
  } else {
    days = (
      <CalendarDays
        schedule={schedule}
        taskRows={data.taskRows}
        today={day === today}
        waiting={data.tasksLoading}
        onNew={newEvent}
        unmet={hold.hold}
        onClearFilters={clearCalendarFilters(data)}
      />
    );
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
        word={
          <ShownMenu data={data} onTasks={() => go.open(CALENDAR_TASKS_PATH)} />
        }
        action={
          newEvent ? (
            <NewButton
              thing={CALENDAR_WORDS.event}
              unmet={hold.hold}
              onClick={newEvent}
            />
          ) : undefined
        }
        onClose={page.closes ? () => router.push(CHAT_PATH) : undefined}
      />
      <PaneBody keep={`calendar:${day}`}>
        <ReadOnlyRow />
        <TaskMenuHost>
          <CalendarColumns
            room={room}
            wall={
              <>
                <WallCalendar
                  data={data}
                  now={now}
                  wall={wall}
                  day={day}
                  beside={beside}
                />
                {beside ? notes : null}
              </>
            }
          >
            {beside ? null : notes}
            {days}
          </CalendarColumns>
        </TaskMenuHost>
      </PaneBody>
    </Pane>
  );
}
