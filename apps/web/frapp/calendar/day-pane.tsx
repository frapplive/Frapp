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
} from "@repo/hooks";
import {
  EVENT_CREATE_PERMISSIONS,
  TASK_CREATE_PERMISSIONS,
  canAll,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { useEventMenu } from "../events/event-menu";
import { TaskMenuHost } from "../tasks/task-menu";
import { newEventOnPath, newTaskOnPath } from "../tasks/task-paths";
import { Pane, PaneBody } from "../ui/pane";
import { NewButton, PaneHeader } from "../ui/pane-header";
import { Group } from "../ui/row";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { useCalendarMoves } from "./calendar-moves";
import { openFromList, PANEL_MARK, usePanelBack } from "./calendar-panel";
import { DayArt } from "./day-art";
import { ScheduleDayView } from "./schedule-view";

/**
 * One day opened beside Calendar's Month (`/events?day=YYYY-MM-DD`). Renders
 * the day's rows through Schedule's shared `ScheduleDayView`, without the
 * day's name column since the header names the day; an empty day draws
 * `DayArt`, the quiet line, and small New task / New event buttons for
 * whoever may make one.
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

  const empty = (
    <div className="fr:flex fr:flex-col fr:items-center fr:gap-4 fr:py-8 fr:text-center">
      <DayArt day={day} />
      <p className="fr:m-0 fr:text-label fr:text-text-muted">
        {isToday ? CALENDAR_WORDS.nothingToday : CALENDAR_WORDS.nothingThisDay}
      </p>
      {(canGive || canCreate) && !hold.chatOnly ? (
        <div className="fr:flex fr:flex-wrap fr:items-center fr:justify-center fr:gap-2">
          {canGive ? (
            <NewButton
              size="small"
              thing={CALENDAR_WORDS.task}
              unmet={hold.hold}
              onClick={() => open(newTaskOnPath(day))}
            />
          ) : null}
          {canCreate ? (
            <NewButton
              size="small"
              thing={CALENDAR_WORDS.event}
              unmet={hold.hold}
              onClick={() => open(newEventOnPath(day))}
            />
          ) : null}
        </div>
      ) : null}
    </div>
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
