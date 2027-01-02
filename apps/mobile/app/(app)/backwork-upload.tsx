import { useLocalSearchParams } from "expo-router";
import { backworkUploadCourse } from "@repo/hooks";
import { BackworkUploadScreen } from "@/frapp/resources/backwork-upload-screen";
import { firstParam } from "@/lib/route-params";

/**
 * Add to Backwork (`backworkUploadPath`), pushed over Resources or a class,
 * whose department and number its address carries.
 */
export default function FrappBackworkUpload() {
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  return (
    <BackworkUploadScreen
      course={backworkUploadCourse((name) => firstParam(params[name]))}
    />
  );
}
