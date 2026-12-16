import { useLocalSearchParams } from "expo-router";
import { MINUTES_PAGE_COPY } from "@repo/validation";
import { MeetingMinutesScreen } from "@/frapp/events/meeting-minutes";
import { MINUTES_ID_PARAM } from "@/frapp/shell/places";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/**
 * Posted minutes with no event, read on their own (#7809):
 * `/x/meeting?id=<minutes>`, where `minutesOpening` sends them.
 */
export default function NewFrappMeetingMinutes() {
  const params = useLocalSearchParams<{
    [MINUTES_ID_PARAM]?: string | string[];
  }>();
  const meetingId = firstParam(params[MINUTES_ID_PARAM]);
  if (!meetingId) return <EmptyLine line={MINUTES_PAGE_COPY.gone} />;
  return <MeetingMinutesScreen key={meetingId} meetingId={meetingId} />;
}
