import { useLocalSearchParams, useRouter } from "expo-router";
import { ResourceUploadScreen } from "@/frapp/resources/resource-upload-screen";
import { PLACE_PATHS, RESOURCES_FOLDER_PARAM } from "@/frapp/shell/places";
import { asRoute } from "@/lib/href";
import { firstParam } from "@/lib/route-params";

/**
 * Upload (3C6, #7298): `/x/resource-upload?folder=<full name>`, pushed over
 * Resources from its header or a folder's Upload here, as web's
 * `/documents?panel=upload`.
 */
export default function NewFrappResourceUpload() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    [RESOURCES_FOLDER_PARAM]?: string | string[];
  }>();
  return (
    <ResourceUploadScreen
      folder={firstParam(params[RESOURCES_FOLDER_PARAM]) ?? null}
      onClose={() => {
        if (router.canGoBack()) router.back();
        else router.replace(asRoute(PLACE_PATHS.resources));
      }}
    />
  );
}
