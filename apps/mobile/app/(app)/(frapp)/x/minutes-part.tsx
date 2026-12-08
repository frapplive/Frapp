import { useLocalSearchParams } from "expo-router";
import { MINUTES_PAGE_COPY, isMinutesPart } from "@repo/validation";
import { MinutesPartScreen } from "@/frapp/events/minutes-part";
import { EVENT_ID_PARAM, MINUTES_PART_PARAM } from "@/frapp/shell/places";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/**
 * A part of an event's posted minutes (#7287):
 * `/x/minutes-part?id=<event>&part=<part>`, pushed from its Notes row on
 * the event's screen.
 */
export default function NewFrappMinutesPart() {
  const params = useLocalSearchParams<{
    [EVENT_ID_PARAM]?: string | string[];
    [MINUTES_PART_PARAM]?: string | string[];
  }>();
  const eventId = firstParam(params[EVENT_ID_PARAM]);
  const part = firstParam(params[MINUTES_PART_PARAM]);
  if (!eventId || !isMinutesPart(part)) {
    return <EmptyLine line={MINUTES_PAGE_COPY.partGone} />;
  }
  return (
    <MinutesPartScreen key={`${eventId}-${part}`} eventId={eventId} part={part} />
  );
}
