import { useLocalSearchParams, useRouter } from "expo-router";
import { ResourceAccessScreen } from "@/frapp/resources/resource-access-screen";
import { PLACE_PATHS, RESOURCE_ACCESS_ID_PARAM } from "@/frapp/shell/places";
import { asRoute } from "@/lib/href";
import { firstParam } from "@/lib/route-params";

/**
 * Who can see and edit a folder, or who can see a file (3C9, #7301):
 * `/x/resource-access?id=<id>`, pushed over Resources from the thing's
 * menu, as web's `/documents?access=<id>`.
 */
export default function NewFrappResourceAccess() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    [RESOURCE_ACCESS_ID_PARAM]?: string | string[];
  }>();
  const id = firstParam(params[RESOURCE_ACCESS_ID_PARAM]) ?? "";
  return (
    <ResourceAccessScreen
      key={id}
      id={id}
      onClose={() => {
        if (router.canGoBack()) router.back();
        else router.replace(asRoute(PLACE_PATHS.resources));
      }}
    />
  );
}
