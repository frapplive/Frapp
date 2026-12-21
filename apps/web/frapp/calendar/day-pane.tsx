"use client";

import { useRouter } from "next/navigation";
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
  WEB_ADDRESS_PARAMS,
  canAll,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { useEventMenu } from "../events/event-menu";
import { newIntentPath, PLACE_PATHS, shellPage } from "../shell/pages";
import { TaskMenuHost } from "../tasks/task-menu";
import { NEW_TASK_INTENT } from "../tasks/task-paths";
import { Pane, PaneBody } from "../ui/pane";
import { NewButton, PaneHeader } from "../ui/pane-header";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { PANEL_MARK, useClosePanel } from "./calendar-panel";
import { DayArt } from "./day-art";
import { ScheduleDayView } from "./schedule-view";

const NEW_EVENT_PATH = newIntentPath(PLACE_PATHS.calendar);
const NEW_TASK_PATH = newIntentPath(PLACE_PATHS.calendar, NEW_TASK_INTENT);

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
  const router = useRouter();
  const closePanel = useClosePanel();
  const calendar = shellPage(PLACE_PATHS.calendar);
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
      {canGive || canCreate ? (
        <div className="fr:flex fr:flex-wrap fr:items-center fr:justify-center fr:gap-2">
          {canGive ? (
            <NewButton
              size="small"
              thing={CALENDAR_WORDS.task}
              unmet={hold.hold}
              onClick={() =>
                router.push(
                  `${NEW_TASK_PATH}&${WEB_ADDRESS_PARAMS.events.day}=${day}`,
                )
              }
            />
          ) : null}
          {canCreate ? (
            <NewButton
              size="small"
              thing={CALENDAR_WORDS.event}
              unmet={hold.hold}
              onClick={() =>
                router.push(
                  `${NEW_EVENT_PATH}&${WEB_ADDRESS_PARAMS.events.day}=${day}`,
                )
              }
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
      {...{ [PANEL_MARK]: "" }}
    >
      <PaneHeader
        compact={docked}
        title={title}
        back={
          docked ? undefined : { to: calendar.title, onBack: closePanel }
        }
        onClose={docked ? closePanel : undefined}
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
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
          </Skeleton>
        ) : (
          <TaskMenuHost>
            {menu.dialogs}
            <ScheduleDayView
              entry={entry}
              isToday={isToday}
              showHeading={false}
              empty={empty}
              menu={menu}
            />
          </TaskMenuHost>
        )}
      </PaneBody>
    </Pane>
  );
}
