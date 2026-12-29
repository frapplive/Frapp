import { useLocalSearchParams } from "expo-router";
import { InSpaceScreen } from "@/frapp/shell/in-space-screen";
import { HOME_PATH, IN_SPACE_PARAMS } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** A link for one of the member's chapters: `/in-space?space=<id>&to=<path>`. */
export default function InSpace() {
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  const to = firstParam(params[IN_SPACE_PARAMS.to]);
  return (
    <InSpaceScreen
      spaceId={firstParam(params[IN_SPACE_PARAMS.space]) ?? null}
      // Only a screen of the app's own: anyone can write a link.
      to={to && /^\/[^/\\]/.test(to) ? to : HOME_PATH}
    />
  );
}
