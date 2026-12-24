"use client";

import {
  formatWeekdayDay,
  localIsoDate,
  parseBareDateLocalNoon,
} from "@repo/formatting";
import {
  CALENDAR_WORDS,
  useCalendarData,
  useCalendarDay,
  useMyPermissions,
  useNow,
  clearCalendarFilters,
} from "@repo/hooks";
import {
  EVENT_CREATE_PERMISSIONS,
  TASK_CREATE_PERMISSIONS,
  canAll,
  newThingLabel,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { useEventMenu } from "../events/event-menu";
import { TaskMenuHost } from "../tasks/task-menu";
import { newEventOnPath, newTaskOnPath } from "../tasks/task-paths";
import { Button } from "../ui/button";
import { EmptyPlace, NothingFound } from "../ui/empty-place";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group } from "../ui/row";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { useCalendarMoves } from "./calendar-moves";
import { openFromList, PANEL_MARK, usePanelBack } from "./calendar-panel";
import { ScheduleDayView } from "./schedule-view";

/**
 * One day opened beside Calendar's Month (`/events?day=YYYY-MM-DD`). Renders
 * the day's rows through Schedule's shared `ScheduleDayView`, without the
 * day's name column since the header names the day; an empty day is the
 * Calendar's empty place, its buttons making a thing on that day.
 */
export function DayPane({
  day,
  narrow = false,
}: {
  /** `YYYY-MM-DD`. */
  day: string;
  narrow?: boolean;
}) {
  const { open } = useCalendarMoves();
  const back = usePanelBack();
  const now = new Date(useNow());
  const at = parseBareDateLocalNoon(day);
  const data = useCalendarData(now, at ?? now);
  const entry = useCalendarDay(data, now, day);
  const menu = useEventMenu();
  const permissions = useMyPermissions();
  const canGive = canAll(
    TASK_CREATE_PERMISSIONS,
    permissions.data?.permissions,
  );
  const canCreate = canAll(
    EVENT_CREATE_PERMISSIONS,
    permissions.data?.permissions,
  );
  const hold = usePaidWriteHold();

  const docked = !narrow;
  const isToday = day === localIsoDate(now);
  const title = formatWeekdayDay(at, now) ?? day;

  const newTask =
    canGive && !hold.chatOnly ? () => open(newTaskOnPath(day)) : undefined;
  const clear = clearCalendarFilters(data);
  const empty = clear ? (
    <NothingFound
      query=""
      line={CALENDAR_WORDS.nothingFits}
      label={CALENDAR_WORDS.clearFilters}
      onClear={clear}
    />
  ) : (
    <EmptyPlace
      place="calendar"
      onAdd={
        canCreate && !hold.chatOnly
          ? () => open(newEventOnPath(day))
          : undefined
      }
      unmet={hold.hold}
      also={
        newTask ? (
          <Button
            track={newThingLabel(CALENDAR_WORDS.task)}
            unmet={hold.hold}
            onClick={newTask}
          >
            {newThingLabel(CALENDAR_WORDS.task)}
          </Button>
        ) : undefined
      }
    />
  );

  return (
    <Pane
      width={docked ? "side" : "fill"}
      aria-label={title}
      onClickCapture={openFromList}
      {...{ [PANEL_MARK]: "" }}
    >
      <PaneHeader
        compact={docked}
        title={title}
        back={docked ? undefined : back}
        onClose={docked ? back.onBack : undefined}
      />
      <PaneBody>
        {data.failed ? (
          <ErrorCard
            title={CALENDAR_WORDS.cantLoad}
            retrying={data.retrying}
            onRetry={data.retry}
          />
        ) : data.loading ? (
          <Skeleton label={CALENDAR_WORDS.loading}>
            <Group>
              <SkeletonRow lead="time" />
              <SkeletonRow lead="time" width="short" />
            </Group>
          </Skeleton>
        ) : (
          <TaskMenuHost>
            {menu.dialogs}
            <ScheduleDayView
              entry={entry}
              isToday={isToday}
              showHeading={false}
              empty={empty}
              waiting={data.tasksLoading}
              menu={menu}
            />
          </TaskMenuHost>
        )}
      </PaneBody>
    </Pane>
  );
}
