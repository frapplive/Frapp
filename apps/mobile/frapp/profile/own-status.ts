import {
  useOwnStatusAt,
  useUpdateUserSettings,
  useUserSettings,
} from "@repo/hooks";
import { useOwnStatusControls } from "@repo/hooks/own-status-controls";
import { toast } from "../ui/toast";

export { OWN_STATUSES } from "@repo/hooks/own-status-controls";

/**
 * Your status on the phone, for Profile's sheet (R9bPhones, "Setting your
 * status"): the same writes and line as web's (`ownStatusControls`). A
 * failed line is said here and still rejects, so the sheet stays open on
 * what was typed.
 */
export function useOwnStatus() {
  return useOwnStatusControls(
    { useOwnStatusAt, useUpdateUserSettings, useUserSettings },
    (line) => toast({ line, track: "own-status: line" }),
    "here",
  );
}
