import { useLocalSearchParams } from "expo-router";
import { MINUTES_PAGE_COPY } from "@repo/validation";
import { MeetingMinutesScreen } from "@/frapp/events/meeting-minutes";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { MINUTES_ID_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * Posted minutes with no event, read on their own (#7809):
 * `/meeting?id=<minutes>`, where `minutesOpening` sends them.
 */
export default function NewFrappMeetingMinutes() {
  const params = useLocalSearchParams<{
    [MINUTES_ID_PARAM]?: string | string[];
  }>();
  const meetingId = firstParam(params[MINUTES_ID_PARAM]);
  if (!meetingId) return <GoneScreen line={MINUTES_PAGE_COPY.gone} />;
  return <MeetingMinutesScreen key={meetingId} meetingId={meetingId} />;
}
