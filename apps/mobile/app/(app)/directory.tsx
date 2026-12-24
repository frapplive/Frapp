import { useLocalSearchParams } from "expo-router";
import { ONE_SHOT_ADDRESS_PARAMS } from "@repo/validation";
import { directoryListAsked } from "@repo/hooks/directory-page";
import { DirectoryScreen } from "@/frapp/directory/directory-screen";
import { DIRECTORY_LIST_PARAM } from "@/frapp/shell/places";
import { firstParam } from "@/lib/route-params";

/**
 * The Directory (3D2, #7434), pushed from the chapter's page; `?list=` opens
 * it on one of its lists (`directoryPath`, web's `/members?tab=`), and
 * `?new=1` with its Invite sheet open, as New's Invite opens it
 * (`DIRECTORY_INVITE_PATH`, #8191).
 */
export default function NewFrappDirectory() {
  const params = useLocalSearchParams<{
    [DIRECTORY_LIST_PARAM]?: string | string[];
    [ONE_SHOT_ADDRESS_PARAMS.new]?: string;
  }>();
  const list = directoryListAsked(firstParam(params[DIRECTORY_LIST_PARAM]));
  return (
    <DirectoryScreen
      // A link to another list, tapped with this one open, opens it.
      key={list ?? "kept"}
      opensOn={list}
      inviteOnArrival={params[ONE_SHOT_ADDRESS_PARAMS.new] === "1"}
    />
  );
}
