"use client";

import { RotateCw } from "lucide-react";
import { useDesktopUpdateReady } from "@/lib/desktop/update-ready";
import { Button } from "../ui/button";
import { IconButton } from "../ui/icon-button";

export const RESTART_TO_UPDATE_WORDS = {
  restart: "Restart to update",
} as const;

/**
 * Restart to update, in the desktop app only, once the app has downloaded
 * a newer version (Paul, 2026-12-03: "have it update on restart and then
 * always check in the opening process. then our banner can be a simple
 * restart to update prompt").
 *
 * The app checks at launch and a few times a day and downloads in the
 * background; with its window put away it installs by itself, and
 * otherwise the update waits for this press or the next restart. So this
 * is the only prompt there is: no system notification, no download link.
 * It sits at the foot of the sidebar above the account, in the chapter's
 * colour, the way Slack and Discord put theirs in their own chrome rather
 * than over the page. In the rail it is the symbol, named on hover.
 */
export function RestartToUpdate({ form }: { form: "full" | "rail" }) {
  const ready = useDesktopUpdateReady();
  if (ready === null) return null;
  const word = `${RESTART_TO_UPDATE_WORDS.restart} to ${ready.version}`;
  return form === "rail" ? (
    <IconButton label={word} onClick={ready.restart}>
      <RotateCw aria-hidden="true" className="fr:text-accent-text" />
    </IconButton>
  ) : (
    <div className="fr:shrink-0 fr:px-1 fr:pt-2">
      <Button
        variant="quietOn"
        size="small"
        className="fr:w-full"
        onClick={ready.restart}
      >
        <RotateCw aria-hidden="true" className="fr:size-icon-small" />
        {RESTART_TO_UPDATE_WORDS.restart}
      </Button>
    </div>
  );
}
