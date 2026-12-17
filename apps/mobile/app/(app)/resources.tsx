import { useLocalSearchParams } from "expo-router";
import { ResourcesScreen } from "@/frapp/resources/resources-screen";
import {
  RESOURCES_FOLDER_PARAM,
  RESOURCES_TYPE_PARAM,
} from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * Resources (Stage 3C, #6453: 3C3 #7295), pushed from the chapter's page:
 * the top of Documents, or a place stepped into (`?folder=<key>`), each its
 * own screen so Back steps out. `?type=minutes` is today's Minutes view
 * handed off from outside (3C13, #7305): the Minutes folder.
 */
export default function NewFrappResources() {
  const params = useLocalSearchParams<{
    [RESOURCES_FOLDER_PARAM]?: string | string[];
    [RESOURCES_TYPE_PARAM]?: string | string[];
  }>();
  const folder = firstParam(params[RESOURCES_FOLDER_PARAM]) ?? null;
  const type = firstParam(params[RESOURCES_TYPE_PARAM]) ?? null;
  return (
    <ResourcesScreen
      key={folder ?? (type ? `type:${type}` : "top")}
      folder={folder}
      type={type}
    />
  );
}
