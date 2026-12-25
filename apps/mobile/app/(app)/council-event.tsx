import { useLocalSearchParams } from "expo-router";
import { COUNCIL_EVENT_WORDS } from "@repo/hooks/council-events";
import { CouncilEventScreen } from "@/frapp/council/event-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { COUNCIL_EVENT_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** One event on a council's calendar (#8909), pushed from Calendar. */
export default function NewFrappCouncilEvent() {
  const params = useLocalSearchParams<{
    [COUNCIL_EVENT_PARAM]?: string | string[];
  }>();
  const id = firstParam(params[COUNCIL_EVENT_PARAM]);
  if (!id) return <GoneScreen line={COUNCIL_EVENT_WORDS.gone} />;
  return <CouncilEventScreen key={id} eventId={id} />;
}
