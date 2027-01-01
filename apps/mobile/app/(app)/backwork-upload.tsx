import { useLocalSearchParams, useRouter } from "expo-router";
import { backworkUploadCourse } from "@repo/hooks";
import { BackworkUploadScreen } from "@/frapp/resources/backwork-upload-screen";
import { backworkPath } from "@/frapp/shell/places";
import { asRoute } from "@/lib/href";
import { firstParam } from "@/lib/route-params";

/**
 * Upload to Backwork (`backworkUploadPath`), pushed over Resources or a
 * class, whose department and number its address carries.
 */
export default function FrappBackworkUpload() {
  const router = useRouter();
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  return (
    <BackworkUploadScreen
      course={backworkUploadCourse((name) => firstParam(params[name]))}
      onClose={() => {
        if (router.canGoBack()) router.back();
        else router.replace(asRoute(backworkPath()));
      }}
    />
  );
}
