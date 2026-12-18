import { useLocalSearchParams } from "expo-router";
import { ONE_SHOT_ADDRESS_PARAMS } from "@repo/validation";
import { DirectoryScreen } from "@/frapp/directory/directory-screen";

/**
 * The Directory (3D2, #7434), pushed from the chapter's page; `?list=invited`
 * opens it on Invited (`directoryPath`), and `?new=1` with its Invite sheet
 * open, as New's Invite opens it (`DIRECTORY_INVITE_PATH`, #8191).
 */
export default function NewFrappDirectory() {
  const params = useLocalSearchParams<{
    list?: string;
    [ONE_SHOT_ADDRESS_PARAMS.new]?: string;
  }>();
  return (
    <DirectoryScreen
      opensOn={params.list === "invited" ? "invited" : "actives"}
      inviteOnArrival={params[ONE_SHOT_ADDRESS_PARAMS.new] === "1"}
    />
  );
}
