import { useLocalSearchParams } from "expo-router";
import { COUNCIL_VISIT_WORDS } from "@repo/hooks/council-visits";
import { CouncilVisitScreen } from "@/frapp/events/council-visit-screen";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import { COUNCIL_VISIT_EVENT_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** A council's event in one of its chapters (#8909), pushed from Calendar, Up next and Needs you. */
export default function NewFrappChapterCouncilEvent() {
  const params = useLocalSearchParams<{
    [COUNCIL_VISIT_EVENT_PARAM]?: string | string[];
  }>();
  const id = firstParam(params[COUNCIL_VISIT_EVENT_PARAM]);
  if (!id) return <GoneScreen line={COUNCIL_VISIT_WORDS.gone} />;
  return <CouncilVisitScreen key={id} eventId={id} />;
}
