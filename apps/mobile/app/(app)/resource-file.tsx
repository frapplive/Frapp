import { useLocalSearchParams, useRouter } from "expo-router";
import { fileFrom } from "@/frapp/resources/opening-record";
import { ResourceFileScreen } from "@/frapp/resources/resource-file-screen";
import {
  PLACE_PATHS,
  RESOURCE_FILE_FROM_PARAM,
  RESOURCE_FILE_ID_PARAM,
} from "@/frapp/shell/places";
import { asRoute } from "@/lib/href";
import { firstParam } from "@/lib/route-params";

/**
 * A file opened from Resources (3C8, #7300): `/resource-file?id=<id>`,
 * pushed over Resources by a tap, as web's `/documents?document=<id>`.
 */
export default function NewFrappResourceFile() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    [RESOURCE_FILE_ID_PARAM]?: string | string[];
    [RESOURCE_FILE_FROM_PARAM]?: string | string[];
  }>();
  const id = firstParam(params[RESOURCE_FILE_ID_PARAM]) ?? "";
  return (
    <ResourceFileScreen
      key={id}
      id={id}
      from={fileFrom(firstParam(params[RESOURCE_FILE_FROM_PARAM]))}
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace(asRoute(PLACE_PATHS.resources));
      }}
    />
  );
}
