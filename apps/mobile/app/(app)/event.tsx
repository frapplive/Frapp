import { useLocalSearchParams } from "expo-router";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import { EventScreen } from "@/frapp/events/event-page";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import {
  EVENT_EXCUSE_PARAM,
  EVENT_ID_PARAM,
  EVENT_TAB_PARAM,
} from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * One event's screen (#7005): `/event?id=<id>`, pushed over Calendar, a
 * chat card or a link. `excuse=1` opens Ask to be excused once; `tab=people`
 * opens on People, where attendance is marked.
 */
export default function NewFrappEvent() {
  const params = useLocalSearchParams<{
    [EVENT_ID_PARAM]?: string | string[];
    [EVENT_EXCUSE_PARAM]?: string | string[];
    [EVENT_TAB_PARAM]?: string | string[];
  }>();
  const eventId = firstParam(params[EVENT_ID_PARAM]);
  if (!eventId) return <GoneScreen line={EVENT_PAGE_WORDS.gone} />;
  return (
    <EventScreen
      key={eventId}
      eventId={eventId}
      askOnOpen={firstParam(params[EVENT_EXCUSE_PARAM]) === "1"}
      openOnPeople={firstParam(params[EVENT_TAB_PARAM]) === "people"}
    />
  );
}
