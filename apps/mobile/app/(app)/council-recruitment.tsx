import { useLocalSearchParams } from "expo-router";
import { COUNCIL_RECRUITMENT_VIEWS } from "@repo/hooks/council-recruitment";
import { CouncilRecruitmentScreen } from "@/frapp/council/recruitment-screen";
import { COUNCIL_VIEW_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * A council's Recruitment (#8788): pushed from the council's page, or opened by
 * a link on one of its views (`?view=`, as web's).
 */
export default function NewFrappCouncilRecruitment() {
  const params = useLocalSearchParams<{
    [COUNCIL_VIEW_PARAM]?: string | string[];
  }>();
  const asked = firstParam(params[COUNCIL_VIEW_PARAM]);
  const view = COUNCIL_RECRUITMENT_VIEWS.find(({ value }) => value === asked);
  return (
    <CouncilRecruitmentScreen
      // A link to the other view, tapped with this one open, opens it.
      key={view?.value ?? "kept"}
      opensOn={view?.value}
    />
  );
}
