"use client";

import { localIsoDate } from "@repo/formatting";
import { CALENDAR_WORDS, useCalendarSchedule, useWallPage } from "@repo/hooks";
import { useCouncilCalendarData } from "@repo/hooks/council-calendar";
import { COUNCIL_EVENT_WORDS as WORDS } from "@repo/hooks/council-events";
import { useKeptView } from "@repo/hooks/kept-view";
import { useCouncilCalendarAccess } from "@repo/hooks/use-council-events";
import { useNowDate } from "@repo/hooks/use-now";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { useRouter } from "@repo/ui/web/page-move";
import {
  hasCouncilCalendar,
  ONE_SHOT_ADDRESS_PARAMS,
  WEB_ADDRESS_PARAMS,
} from "@repo/validation";
import { addressWith } from "@/lib/address/address";
import { DayBars } from "../calendar/calendar-bars";
import { CalendarColumns, useWallBeside } from "../calendar/calendar-columns";
import { CalendarDays } from "../calendar/calendar-days";
import { WallCalendar } from "../calendar/wall-calendar";
import { useListSteps } from "../shell/list-steps";
import { PAGE_PATHS, shellPage } from "../shell/pages";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { Pane, PaneBody } from "../ui/pane";
import { NewButton, PaneHeader } from "../ui/pane-header";

/** What its tickets open, for Up and Down through them. */
const TICKETS_OPEN = ["council-event"] as const;

/**
 * A council's Calendar (#8909, #9148), the phone's
 * `council/calendar-screen.tsx` on web: its events on the wall, and the
 * tickets a chapter's Calendar has. An event, its Edit and New event open
 * over it (`event-record.tsx`).
 *
 * `members:view` reads it; `council:calendar_manage` makes events.
 */
export function CouncilEventsPage() {
  const router = useRouter();
  const { access } = useShellAccess();
  const allowed = hasCouncilCalendar(access);
  const { manage } = useCouncilCalendarAccess(access);
  const now = useNowDate();
  const today = localIsoDate(now);
  const [picked, setPicked] = useKeptView<string | null>("calendar:day", null);
  const day = picked ?? today;
  const wall = useWallPage(day, setPicked, now);
  const data = useCouncilCalendarData({ enabled: allowed });
  const schedule = useCalendarSchedule(data, now, day);
  const room = useWallBeside();
  const steps = useListSteps(TICKETS_OPEN);
  const newEvent = manage
    ? () =>
        router.push(
          addressWith(PAGE_PATHS.councilCalendar, {
            [ONE_SHOT_ADDRESS_PARAMS.new]: "1",
            [WEB_ADDRESS_PARAMS.councilEvents.day]: picked,
          }),
        )
    : undefined;

  return (
    <Pane {...steps}>
      <PaneHeader
        title={shellPage(PAGE_PATHS.councilCalendar).title}
        action={
          newEvent ? (
            <NewButton thing={CALENDAR_WORDS.event} onClick={newEvent} />
          ) : undefined
        }
      />
      <PaneBody keep={`calendar:${day}`}>
        <ReadOnlyRow />
        {access.permissions !== undefined && !allowed ? (
          <EmptyLine line={WORDS.noAccess} />
        ) : (
          <CalendarColumns
            room={room}
            wall={
              <WallCalendar
                data={data}
                now={now}
                wall={wall}
                day={day}
                beside={room.beside}
              />
            }
          >
            {data.failed ? (
              <ErrorCard
                title={CALENDAR_WORDS.cantLoad}
                error={data.error}
                retrying={data.retrying}
                onRetry={data.retry}
              />
            ) : data.loading ? (
              <DayBars />
            ) : (
              <CalendarDays
                schedule={schedule}
                today={day === today}
                onNew={newEvent}
              />
            )}
          </CalendarColumns>
        )}
      </PaneBody>
    </Pane>
  );
}
