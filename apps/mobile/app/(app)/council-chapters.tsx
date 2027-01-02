import { useLocalSearchParams } from "expo-router";
import { COUNCIL_CHAPTERS_LISTS } from "@repo/hooks/council-officers";
import { ChaptersScreen } from "@/frapp/council/chapters-screen";
import { COUNCIL_VIEW_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * A council's Chapters (#8307): pushed from the council's page, or opened by a
 * link on its Officers (`?view=`, as web's).
 */
export default function NewFrappCouncilChapters() {
  const params = useLocalSearchParams<{
    [COUNCIL_VIEW_PARAM]?: string | string[];
  }>();
  const asked = firstParam(params[COUNCIL_VIEW_PARAM]);
  const list = COUNCIL_CHAPTERS_LISTS.find(({ value }) => value === asked);
  return (
    <ChaptersScreen
      // A link to the other list, tapped with this one open, opens it.
      key={list?.value ?? "chapters"}
      opensOn={list?.value}
    />
  );
}
