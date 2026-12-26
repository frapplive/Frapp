import { useLocalSearchParams } from "expo-router";
import { ResourcesScreen } from "@/frapp/resources/resources-screen";
import {
  RESOURCES_BACKWORK_VIEW,
  RESOURCES_CLASS_PARAM,
  RESOURCES_FOLDER_PARAM,
  RESOURCES_TYPE_PARAM,
  RESOURCES_VIEW_PARAM,
} from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * Resources, pushed from the Chapter tab: its own page, or a place in it
 * (`?folder=<key>`), each its own screen so Back steps out. `?type=minutes`
 * is a link to the Minutes folder, `?view=backwork` to Backwork and
 * `&class=<key>` to one class in it.
 */
export default function NewFrappResources() {
  const params = useLocalSearchParams<{
    [RESOURCES_FOLDER_PARAM]?: string | string[];
    [RESOURCES_TYPE_PARAM]?: string | string[];
    [RESOURCES_VIEW_PARAM]?: string | string[];
    [RESOURCES_CLASS_PARAM]?: string | string[];
  }>();
  const folder = firstParam(params[RESOURCES_FOLDER_PARAM]) ?? null;
  const type = firstParam(params[RESOURCES_TYPE_PARAM]) ?? null;
  const view = firstParam(params[RESOURCES_VIEW_PARAM]) ?? null;
  const classKey = firstParam(params[RESOURCES_CLASS_PARAM]) ?? null;
  return (
    <ResourcesScreen
      key={JSON.stringify([folder, type, view, classKey])}
      folder={folder}
      type={type}
      backwork={view === RESOURCES_BACKWORK_VIEW}
      classKey={classKey}
    />
  );
}
