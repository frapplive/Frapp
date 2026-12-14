"use client";

import { Download, RotateCw } from "lucide-react";
import { useDesktopDownloads } from "@repo/hooks";
import { RESTART_TO_UPDATE_WORDS } from "@repo/validation";
import { desktopBridge } from "@/lib/desktop/bridge";
import {
  desktopDownloadUrl,
  desktopVersionIsBehind,
  shellDesktopPlatform,
} from "@/lib/desktop/desktop-versions";
import { useDesktopUpdate } from "@/lib/desktop/update-ready";
import { Button } from "../ui/button";
import { IconButton } from "../ui/icon-button";

export const DOWNLOAD_THE_UPDATE_WORD = "Download the update";

/** The downloads route is asked again hourly, as today's line does. */
const RECHECK_MS = 60 * 60 * 1000;

/**
 * Restart to update, in the desktop app only, once the app has downloaded
 * a newer version (Paul, 2026-12-03: "have it update on restart and then
 * always check in the opening process. then our banner can be a simple
 * restart to update prompt").
 *
 * The app checks at launch and a few times a day and downloads in the
 * background; with its window put away it installs by itself, and
 * otherwise the update waits for this press or the next restart. No system
 * notification and no prompt before its own updater has looked. It sits at
 * the foot of the sidebar above the account, in the chapter's colour, the
 * way Slack and Discord put theirs in their own chrome rather than over
 * the page. In the rail it is the symbol, named on hover.
 *
 * A copy that can't update itself, or whose updating keeps failing, gets
 * the download in the same place when a newer version is out (#6593).
 */
export function RestartToUpdate({ form }: { form: "full" | "rail" }) {
  const update = useDesktopUpdate();
  if (update === null) return null;
  if (update.kind === "download") return <DownloadTheUpdate form={form} />;
  return form === "rail" ? (
    <IconButton
      label={RESTART_TO_UPDATE_WORDS.railLabel(update.version)}
      word={RESTART_TO_UPDATE_WORDS.restart}
      onClick={update.restart}
    >
      <RotateCw aria-hidden="true" className="fr:text-accent-text" />
    </IconButton>
  ) : (
    <div className="fr:shrink-0 fr:px-1 fr:pt-2">
      <Button variant="quietOn" size="small" className="fr:w-full" onClick={update.restart}>
        <RotateCw aria-hidden="true" className="fr:size-icon-small" />
        {RESTART_TO_UPDATE_WORDS.restart}
      </Button>
    </div>
  );
}

function DownloadTheUpdate({ form }: { form: "full" | "rail" }) {
  const bridge = desktopBridge();
  const platform = shellDesktopPlatform(bridge?.platform);
  const { data } = useDesktopDownloads({ refetchInterval: RECHECK_MS });
  const offered = platform ? data?.[platform]?.version : undefined;
  if (platform === null || !desktopVersionIsBehind(bridge?.version, offered)) return null;
  const href = desktopDownloadUrl(platform);
  return form === "rail" ? (
    // Today's line follows a plain link to the installer; this goes the same way.
    <IconButton label={DOWNLOAD_THE_UPDATE_WORD} onClick={() => window.location.assign(href)}>
      <Download aria-hidden="true" className="fr:text-accent-text" />
    </IconButton>
  ) : (
    <div className="fr:shrink-0 fr:px-1 fr:pt-2">
      <Button variant="quietOn" size="small" className="fr:w-full" asChild>
        <a href={href}>
          <Download aria-hidden="true" className="fr:size-icon-small" />
          {DOWNLOAD_THE_UPDATE_WORD}
        </a>
      </Button>
    </div>
  );
}
