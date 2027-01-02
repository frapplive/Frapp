import { useLocalSearchParams } from "expo-router";
import { COUNCIL_RECRUITMENT_WORDS } from "@repo/hooks/council-recruitment";
import { CouncilCandidateScreen } from "@/frapp/council/recruitment-record-screens";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import {
  COUNCIL_CANDIDATE_PARAM,
  COUNCIL_SEASON_PARAM,
} from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** One candidate on a council's list (#8788), pushed from Recruitment. */
export default function NewFrappCouncilCandidate() {
  const params = useLocalSearchParams<{
    [COUNCIL_CANDIDATE_PARAM]?: string | string[];
    [COUNCIL_SEASON_PARAM]?: string | string[];
  }>();
  const id = firstParam(params[COUNCIL_CANDIDATE_PARAM]);
  if (!id) return <GoneScreen line={COUNCIL_RECRUITMENT_WORDS.gone} />;
  return (
    <CouncilCandidateScreen
      key={id}
      candidateId={id}
      season={firstParam(params[COUNCIL_SEASON_PARAM]) || undefined}
    />
  );
}
