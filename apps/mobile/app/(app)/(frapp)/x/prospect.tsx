import { useLocalSearchParams } from "expo-router";
import { RUSH_BOARD_WORDS } from "@repo/hooks";
import { ProspectScreen } from "@/frapp/recruitment/prospect-screen";
import { PROSPECT_PARAM } from "@/frapp/shell/places";
import { EmptyLine } from "@/frapp/ui/states";
import { firstParam } from "@/lib/route-params";

/** One prospect (3G8, #7501): `/x/prospect?prospect=<id>`, pushed from Recruitment. */
export default function NewFrappProspect() {
  const params = useLocalSearchParams<{
    [PROSPECT_PARAM]?: string | string[];
  }>();
  const candidateId = firstParam(params[PROSPECT_PARAM]);
  if (!candidateId) return <EmptyLine line={RUSH_BOARD_WORDS.gone} />;
  return <ProspectScreen key={candidateId} candidateId={candidateId} />;
}
