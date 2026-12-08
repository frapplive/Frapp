import { useLocalSearchParams } from "expo-router";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import { TakeAttendanceScreen } from "@/frapp/events/take-attendance";
import { EVENT_ID_PARAM } from "@/frapp/shell/places";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/**
 * One event's Take / Edit attendance (#7006): `/x/attendance?id=<id>`,
 * pushed over the event's screen.
 */
export default function NewFrappAttendance() {
  const params = useLocalSearchParams<{
    [EVENT_ID_PARAM]?: string | string[];
  }>();
  const eventId = firstParam(params[EVENT_ID_PARAM]);
  if (!eventId) return <EmptyLine line={EVENT_PAGE_WORDS.gone} />;
  return <TakeAttendanceScreen key={eventId} eventId={eventId} />;
}
