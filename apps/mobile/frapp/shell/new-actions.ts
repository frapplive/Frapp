import { availableNewActions, type NewActionKey } from "@repo/validation";
import { SHELL_PATHS, plusSheetActions, profilePath } from "./places";
import { useShellAccess } from "./use-shell-access";

/**
 * What New starts on the phone, for the two places that list it: the plus
 * sheet's tiles (`plus-sheet.tsx`) and the Ask page's quiet buttons under its
 * field (`frapp/ask/new-actions.tsx`, 3E5, #7366). One list and one address
 * per action, so the two can't drift.
 *
 * The actions are the app's one New list (`availableNewActions`, which web's
 * New reads too) less Host check-in (`plusSheetActions`), in the shared
 * order and behind the one rule for who may use each.
 */
export function useNewActionKeys(): NewActionKey[] {
  const { chapter, permissions, council } = useShellAccess();
  return plusSheetActions(
    availableNewActions({
      permissions,
      enabledModules: chapter?.enabled_modules,
      council,
    }),
  );
}

/**
 * Where each of New's actions opens: Search and New message their own
 * screens (#6989), New event and New task Calendar's own forms (3A9, #7008),
 * as web's New opens them, Log hours and Study your Profile's Hours tab
 * (3D7, #7439), and the rest the placeholder its family replaces.
 */
export function newActionPath(key: NewActionKey): string {
  switch (key) {
    case "search":
      return SHELL_PATHS.search;
    case "message":
      return SHELL_PATHS.newMessage;
    case "newEvent":
      return SHELL_PATHS.eventNew;
    case "newTask":
      return SHELL_PATHS.taskNew;
    // Your Profile's Hours tab holds Log hours and the study session (3D7,
    // #7439), as web's New opens `/profile?open=service&new=1`.
    case "logHours":
      return profilePath("service", { logHours: true });
    case "study":
      return profilePath("study");
    default:
      return `${SHELL_PATHS.newThing}?action=${key}`;
  }
}
