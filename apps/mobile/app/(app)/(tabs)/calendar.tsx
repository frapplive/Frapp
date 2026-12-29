import { useLocalSearchParams } from "expo-router";
import { parseBareDateLocalNoon } from "@repo/formatting";
import { useShellLook } from "@repo/hooks/shell-look";
import { CalendarScreen } from "@/frapp/calendar/calendar-screen";
import { CouncilCalendarScreen } from "@/frapp/council/calendar-screen";
import { CALENDAR_DAY_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * Calendar, a tab (#9143). `?day=YYYY-MM-DD` opens it at that day (#7009), and
 * without one it is as it was left (#8644). A council's is its own events.
 */
export default function NewFrappCalendar() {
  const params = useLocalSearchParams<{
    [CALENDAR_DAY_PARAM]?: string | string[];
  }>();
  const raw = firstParam(params[CALENDAR_DAY_PARAM]);
  const day = raw && parseBareDateLocalNoon(raw) ? raw : undefined;
  const council = useShellLook().access.kind === "council";
  const Shown = council ? CouncilCalendarScreen : CalendarScreen;
  // A tab stays mounted, so another day's address opens the screen afresh.
  return <Shown key={day ?? "today"} initialDay={day} />;
}
