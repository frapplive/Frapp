"use client";

import { localIsoDate } from "@repo/formatting";
import { CALENDAR_WORDS, useCalendarSchedule, useWallPage } from "@repo/hooks";
import { useCouncilCalendarData } from "@repo/hooks/council-calendar";
import { COUNCIL_EVENT_WORDS as WORDS } from "@repo/hooks/council-events";
import { useKeptView } from "@repo/hooks/kept-view";
import { useNowDate } from "@repo/hooks/use-now";
import { pushAddressHref } from "@/lib/address/address";
import { EmptyLine } from "@repo/ui/web/empty-line";
import { ErrorCard } from "@repo/ui/web/error-card";
import { DayBars } from "../calendar/calendar-bars";
import { CalendarColumns, useWallBeside } from "../calendar/calendar-columns";
import { CalendarDays } from "../calendar/calendar-days";
import { pressedLink } from "../calendar/calendar-panel";
import { WallCalendar } from "../calendar/wall-calendar";
import { PAGE_PATHS, shellPage } from "../shell/pages";
import { ReadOnlyRow } from "../shell/read-only-row";
import { Pane, PaneBody } from "../ui/pane";
import { NewButton, PaneHeader } from "../ui/pane-header";

/**
 * A council's events on the wall and the tickets a chapter's Calendar has
 * (#9148), the phone's `council/calendar-screen.tsx` on web. An event opens in
 * its place, so closing it finds the day it was on.
 */
export function CouncilCalendarPane({
  known,
  allowed,
  onNew,
  making,
  onClose,
}: {
  /** Whose they are has been read. */
  known: boolean;
  allowed: boolean;
  /** On the day picked on the wall, or none. */
  onNew?: (day?: string) => void;
  /** New event is open beside it. */
  making: boolean;
  onClose?: () => void;
}) {
  const now = useNowDate();
  const today = localIsoDate(now);
  const [picked, setPicked] = useKeptView<string | null>("calendar:day", null);
  const day = picked ?? today;
  const wall = useWallPage(day, setPicked, now);
  const data = useCouncilCalendarData({ enabled: allowed });
  const schedule = useCalendarSchedule(data, now, day);
  const room = useWallBeside();
  const newEvent = onNew && (() => onNew(picked ?? undefined));

  return (
    <Pane
      onClickCapture={(event) => {
        const link = pressedLink(event);
        if (!link) return;
        // The link's own handler leaves a prevented press alone.
        event.preventDefault();
        pushAddressHref(link.href);
      }}
    >
      <PaneHeader
        title={shellPage(PAGE_PATHS.councilCalendar).title}
        action={
          newEvent ? (
            <NewButton
              thing={CALENDAR_WORDS.event}
              aria-expanded={making}
              onClick={newEvent}
            />
          ) : undefined
        }
        onClose={onClose}
      />
      <PaneBody keep={`calendar:${day}`}>
        <ReadOnlyRow />
        {known && !allowed ? (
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
