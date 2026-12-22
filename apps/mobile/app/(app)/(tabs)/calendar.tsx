import { useLocalSearchParams } from "expo-router";
import { parseBareDateLocalNoon } from "@repo/formatting";
import { CalendarScreen } from "@/frapp/calendar/calendar-screen";
import {
  CALENDAR_DAY_PARAM,
  CALENDAR_POSTING_PARAM,
  CALENDAR_VIEW_PARAM,
} from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * Calendar, the second tab (Stage 3A, #6451: Schedule #7002, Month #7003,
 * Tasks #7004). `?view=tasks` opens on Tasks (a task screen's way back
 * when nothing is under it); `?day=YYYY-MM-DD` opens Month on that day (an
 * old day's link, 3A10 #7009); `?posting=<id>` opens Tasks on Whole chapter
 * with that posting up for grabs held (today's Activity posting link, #7713).
 * With none of them it is as it was left (#8644).
 */
export default function NewFrappCalendar() {
  const params = useLocalSearchParams<{
    [CALENDAR_VIEW_PARAM]?: string | string[];
    [CALENDAR_DAY_PARAM]?: string | string[];
    [CALENDAR_POSTING_PARAM]?: string | string[];
  }>();
  const raw = firstParam(params[CALENDAR_DAY_PARAM]);
  const day = raw && parseBareDateLocalNoon(raw) ? raw : undefined;
  const posting =
    firstParam(params[CALENDAR_POSTING_PARAM])?.trim() || undefined;
  const tasks =
    posting !== undefined ||
    firstParam(params[CALENDAR_VIEW_PARAM]) === "tasks";
  return (
    <CalendarScreen
      // A tab stays mounted, so what a new address asks for opens the screen
      // afresh.
      key={posting ? `posting:${posting}` : tasks ? "tasks" : (day ?? "today")}
      initialView={tasks ? "tasks" : day ? "month" : undefined}
      initialDay={day}
      initialPosting={posting}
    />
  );
}
