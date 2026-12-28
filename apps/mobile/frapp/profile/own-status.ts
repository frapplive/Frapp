import {
  useOwnStatusAt,
  useUpdateUserSettings,
  useUserSettings,
} from "@repo/hooks";
import { useOwnStatusControls } from "@repo/hooks/own-status-controls";
import { clearFailure, tellAs } from "@repo/ui/phone/toast";

const TRACK = "own-status: line";

export { OWN_STATUSES } from "@repo/hooks/own-status-controls";

/**
 * Your status on the phone, for Profile's sheet (R9bPhones, "Setting your
 * status"): the same writes and line as web's (`ownStatusControls`). A
 * failed line is said by the sheet, which stays open on what was typed.
 */
export function useOwnStatus() {
  return useOwnStatusControls(
    { useOwnStatusAt, useUpdateUserSettings, useUserSettings },
    tellAs(TRACK),
    () => clearFailure(TRACK),
  );
}
