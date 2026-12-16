import { useCallback } from "react";
import type { OpenTask } from "@repo/hooks";
import {
  useOpenTaskOfficer as useSharedOpenTaskOfficer,
  type OpenTaskOfficerSinks,
} from "@repo/hooks/open-task-officer";
import { TASK_AUDIENCE_COPY } from "@repo/validation";
import { appAlert } from "@/lib/ask";

export {
  postingProblem,
  WHO_CHANGED_LINE,
  type OpenTaskOfficerSinks,
} from "@repo/hooks/open-task-officer";

/**
 * Today's phone surfaces' officer moves on a task up for grabs: its own
 * screen (`open-task-screen.tsx`) and Activity's card's long press
 * (`up-for-grabs.tsx`). The moves are `@repo/hooks/open-task-officer`'s,
 * which the new look's posting screen shares (#7840); this adds today's
 * system alert before a take-down.
 */
export function useOpenTaskOfficer(sinks: OpenTaskOfficerSinks) {
  const officer = useSharedOpenTaskOfficer(sinks);
  const { remove } = officer;

  const confirmDelete = useCallback(
    (posting: OpenTask) =>
      appAlert(
        `Delete “${posting.title}”?`,
        `It comes off ${TASK_AUDIENCE_COPY.upForGrabs} for everyone.`,
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Delete",
            style: "destructive",
            onPress: () => remove(posting),
          },
        ],
      ),
    [remove],
  );

  return { ...officer, confirmDelete };
}
