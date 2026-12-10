"use client";

import {
  useOwnStatusAt,
  useUpdateUserSettings,
  useUserSettings,
} from "@repo/hooks";
import { useOwnStatusControls } from "@repo/hooks/own-status-controls";
import { toast } from "../ui/toast";

export { OWN_STATUSES } from "@repo/hooks/own-status-controls";

/**
 * Your status on web: the account menu at the foot of the sidebar
 * (R10MenuB) and your Profile (R9bStatus, #7437) both set it through this
 * (`ownStatusControls`). A failed line is said by whoever set it.
 */
export function useOwnStatus() {
  return useOwnStatusControls(
    { useOwnStatusAt, useUpdateUserSettings, useUserSettings },
    (line) => toast({ line }),
    "caller",
  );
}
