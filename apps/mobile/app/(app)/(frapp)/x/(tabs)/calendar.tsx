import { useLocalSearchParams } from "expo-router";
import { CalendarScreen } from "@/frapp/calendar/calendar-screen";
import { CALENDAR_VIEW_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * Calendar, the second tab (Stage 3A, #6451: Schedule #7002, Month #7003,
 * Tasks #7004). `?view=tasks` opens on Tasks (a task screen's way back
 * when nothing is under it).
 */
export default function NewFrappCalendar() {
  const params = useLocalSearchParams<{
    [CALENDAR_VIEW_PARAM]?: string | string[];
  }>();
  return (
    <CalendarScreen
      initialView={
        firstParam(params[CALENDAR_VIEW_PARAM]) === "tasks"
          ? "tasks"
          : "schedule"
      }
    />
  );
}
