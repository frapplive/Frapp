import { useLocalSearchParams } from "expo-router";
import { BackworkUploadFileScreen } from "@/frapp/resources/backwork-upload-file-screen";
import { BACKWORK_FILE_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/** One file of an upload (`backworkUploadFilePath`), pushed over the list. */
export default function FrappBackworkUploadFile() {
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  return (
    <BackworkUploadFileScreen
      id={firstParam(params[BACKWORK_FILE_PARAM]) ?? null}
    />
  );
}
