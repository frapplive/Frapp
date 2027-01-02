"use client";

import type { ReactNode } from "react";
import { useUnsavedGuard } from "@repo/ui/web/unsaved-guard";

/**
 * Leaving a pane that holds picked files. Its arrow keeps them for when the
 * member comes back, and so does a page that takes its place. Its X asks
 * before it lets go of what isn't up yet, as a form's does (`FormPane`).
 * While files are going up, either way out leaves them going.
 */
export function useLeaveFiles({
  unsent,
  sending,
  onDrop,
}: {
  /** Something would be lost: files not up yet, and none on their way. */
  unsent: boolean;
  sending: boolean;
  onDrop: () => void;
}): {
  onLeave: (go: () => void, way: "back" | "close") => void;
  dialog: ReactNode;
} {
  const { attempt, dialog } = useUnsavedGuard({ changed: unsent });
  return {
    onLeave: (go, way) => {
      if (sending || (unsent && way === "back")) {
        go();
        return;
      }
      attempt(() => {
        onDrop();
        go();
      });
    },
    dialog,
  };
}
