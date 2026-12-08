import { useLocalSearchParams } from "expo-router";
import { ResourcesScreen } from "@/frapp/resources/resources-screen";
import { RESOURCES_FOLDER_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * Resources (Stage 3C, #6453: 3C3 #7295), pushed from the chapter's page:
 * the top of Documents, or a place stepped into (`?folder=<key>`), each its
 * own screen so Back steps out.
 */
export default function NewFrappResources() {
  const params = useLocalSearchParams<{
    [RESOURCES_FOLDER_PARAM]?: string | string[];
  }>();
  const folder = firstParam(params[RESOURCES_FOLDER_PARAM]) ?? null;
  return <ResourcesScreen key={folder ?? "top"} folder={folder} />;
}
