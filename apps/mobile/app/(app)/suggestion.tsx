import { useLocalSearchParams } from "expo-router";
import { SUGGESTION_WORDS } from "@repo/validation";
import { GoneScreen } from "@/frapp/shell/gone-screen";
import {
  SUGGESTION_EDIT_PARAM,
  SUGGESTION_ID_PARAM,
} from "@/frapp/shell/places";
import { SuggestionScreen } from "@/frapp/suggestions/suggestion-screen";
import { firstParam } from "@/lib/route-params";

/** One suggestion (#8869): `/suggestion?id=<id>`; `edit=1` opens into Edit. */
export default function NewFrappSuggestion() {
  const params = useLocalSearchParams<{
    [SUGGESTION_ID_PARAM]?: string | string[];
    [SUGGESTION_EDIT_PARAM]?: string | string[];
  }>();
  const id = firstParam(params[SUGGESTION_ID_PARAM]);
  if (!id) return <GoneScreen line={SUGGESTION_WORDS.gone} />;
  return (
    <SuggestionScreen
      key={id}
      id={id}
      editOnArrival={firstParam(params[SUGGESTION_EDIT_PARAM]) === "1"}
    />
  );
}
