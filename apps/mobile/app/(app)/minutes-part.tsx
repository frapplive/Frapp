import { useLocalSearchParams } from "expo-router";
import { MINUTES_PAGE_COPY, isMinutesPart } from "@repo/validation";
import { MinutesPartScreen } from "@/frapp/events/minutes-part";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import {
  EVENT_ID_PARAM,
  MINUTES_MEETING_PARAM,
  MINUTES_PART_PARAM,
} from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * A part of an event's posted minutes (#7287):
 * `/minutes-part?id=<event>&part=<part>`, pushed from its Notes row on
 * the event's screen; `/minutes-part?meeting=<minutes>&part=<part>` for
 * posted minutes with no event (#7809).
 */
export default function NewFrappMinutesPart() {
  const params = useLocalSearchParams<{
    [EVENT_ID_PARAM]?: string | string[];
    [MINUTES_MEETING_PARAM]?: string | string[];
    [MINUTES_PART_PARAM]?: string | string[];
  }>();
  const eventId = firstParam(params[EVENT_ID_PARAM]);
  const meetingId = firstParam(params[MINUTES_MEETING_PARAM]);
  const part = firstParam(params[MINUTES_PART_PARAM]);
  if (!isMinutesPart(part) || (!eventId && !meetingId)) {
    return <GoneScreen line={MINUTES_PAGE_COPY.partGone} />;
  }
  if (meetingId) {
    return (
      <MinutesPartScreen
        key={`${meetingId}-${part}`}
        meetingId={meetingId}
        part={part}
      />
    );
  }
  return (
    <MinutesPartScreen
      key={`${eventId}-${part}`}
      eventId={eventId!}
      part={part}
    />
  );
}
