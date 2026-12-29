import { StyleSheet, View } from "react-native";
import { localIsoDate } from "@repo/formatting";
import { CALENDAR_WORDS, useCalendarSchedule, useWallPage } from "@repo/hooks";
import { useCouncilCalendarData } from "@repo/hooks/council-calendar";
import { COUNCIL_EVENT_WORDS as WORDS } from "@repo/hooks/council-events";
import { useKeptView } from "@repo/hooks/kept-view";
import { useCouncilCalendarAccess } from "@repo/hooks/use-council-events";
import { useNowDate } from "@repo/hooks/use-now";
import { hasCouncilCalendar, newThingLabel } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { DayBars } from "../calendar/calendar-bars";
import { CalendarDays } from "../calendar/calendar-days";
import { WallCalendar } from "../calendar/wall-calendar";
import { newCouncilEventPath } from "../shell/places";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { useShellNav } from "../shell/use-shell-nav";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { CouncilNotice } from "./council-notice";

/**
 * Calendar in a council (#8909, #9148), web's `/council-events`: its own
 * events on the wall and the tickets a chapter's Calendar has.
 */
export function CouncilCalendarScreen({
  initialDay,
}: {
  /** The day the list starts at, `YYYY-MM-DD`: an address's. */
  initialDay?: string;
}) {
  const nav = useShellNav();
  const { access } = useShellAccess();
  const allowed = hasCouncilCalendar(access);
  const { manage } = useCouncilCalendarAccess(access);
  const now = useNowDate();
  const today = localIsoDate(now);
  const [picked, setPicked] = useKeptView<string | null>(
    "calendar:day",
    null,
    initialDay,
  );
  const day = picked ?? today;
  const wall = useWallPage(day, setPicked, now, {
    asked: initialDay !== undefined,
  });
  const data = useCouncilCalendarData({ enabled: allowed });
  const schedule = useCalendarSchedule(data, now, day);
  const newEvent = manage
    ? () => nav(newCouncilEventPath(picked ?? undefined))
    : undefined;

  return (
    <Screen
      refreshable
      bar={{
        main: newEvent
          ? {
              label: newThingLabel(CALENDAR_WORDS.event),
              track: "New event",
              symbol: "addToCalendar",
              onPress: newEvent,
            }
          : null,
      }}
      header={<Header />}
    >
      <CouncilNotice />
      {access.permissions !== undefined && !allowed ? (
        <EmptyLine line={WORDS.noAccess} />
      ) : (
        <View style={styles.page}>
          <WallCalendar data={data} now={now} wall={wall} day={day} />
          <ReadOnlyRow />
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
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ page: { gap: space[5] } });
