import { useShellLook } from "@repo/hooks/shell-look";
import { useIncludesMe } from "@repo/hooks/use-my-roles";
import { availableNewActions } from "@repo/validation";
import {
  DIRECTORY_INVITE_PATH,
  SHELL_PATHS,
  plusSheetActions,
  profilePath,
  resourceUploadPath,
  type PlusSheetActionKey,
} from "./places";

/**
 * What New starts on the phone: the plus sheet's tiles (`plus-sheet.tsx`).
 *
 * The actions are the app's one New list (`availableNewActions`, which web's
 * New reads too) less Host check-in (`plusSheetActions`), in the shared
 * order and behind the one rule for who may use each. From the permissions
 * this phone kept while the live ones are out (#8691), so the sheet never
 * opens empty: each action opens a screen, which waits for the check.
 */
export function useNewActionKeys(): PlusSheetActionKey[] {
  const { access } = useShellLook();
  const studyHours = useIncludesMe("study_hours");
  return plusSheetActions(
    availableNewActions({
      permissions: access.permissions,
      enabledModules: access.enabledModules,
      council: access.kind === "council",
      chatOnly: access.chatOnly,
      studyHours,
    }),
  );
}

/**
 * Where each of New's actions opens, each its own screen or the form its
 * page's own button opens, as web's New opens them: Search and New message
 * their screens (#6989), New event and New task Calendar's forms (3A9,
 * #7008), Log hours and Study your Profile's Hours tab (3D7, #7439), New
 * minutes the pick of a meeting web's Resources opens (#7713), Invite the
 * Directory's Invite sheet and Upload Resources' Upload (#8191). In a
 * council's space New event is its own calendar's form (#8909).
 */
export function newActionPath(
  key: PlusSheetActionKey,
  council = false,
): string {
  switch (key) {
    case "search":
      return SHELL_PATHS.search;
    case "message":
      return SHELL_PATHS.newMessage;
    case "newEvent":
      return council ? SHELL_PATHS.councilEventNew : SHELL_PATHS.eventNew;
    case "newTask":
      return SHELL_PATHS.taskNew;
    // Your Profile's Hours tab holds Log hours and the study timer (3D7,
    // #7439), as web's New opens `/profile?open=service&new=1`.
    case "logHours":
      return profilePath("service", { logHours: true });
    case "study":
      return profilePath("study");
    case "newMinutes":
      return SHELL_PATHS.minutesNew;
    // The Directory's own Invite, opened once (#8191).
    case "invite":
      return DIRECTORY_INVITE_PATH;
    // Resources' Upload at the top, where its header's Upload opens it.
    case "upload":
      return resourceUploadPath(null);
  }
}
