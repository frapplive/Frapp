"use client";

import { useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { useDesktopDownloads, type DesktopPlatform } from "@repo/hooks";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { desktopAppName, desktopBridge } from "@/lib/desktop/bridge";
import { useDesktopUpdateReady } from "@/lib/desktop/update-ready";
import {
  desktopDownloadUrl,
  desktopPlatform,
  desktopVersionIsBehind,
} from "@/lib/desktop/get-the-desktop-app";

export const UPDATE_THE_DESKTOP_APP_LABEL = "Update the desktop app";

/** The desktop app stays open for weeks; it asks for the newest version hourly. */
const RECHECK_MS = 60 * 60 * 1000;

const noSubscribe = () => () => {};

/**
 * Which prompt this desktop app gets, or null in a browser:
 * - `restart`: a shell that says when its downloaded update is waiting
 *   (2026-12-03 on). It gets only Restart to update, once one is waiting.
 * - `none`: a shell that updates itself and reports its own failures
 *   (#6595) but can't say when an update waits. It is left alone: the
 *   download line told it about every release before its own updater had
 *   even looked, which read as being nagged to update (Paul, 2026-12-03).
 * - the version and computer of an older shell, whose own updating may
 *   never have worked (#6593): it still gets the download.
 */
function runningApp(): string | null {
  const bridge = desktopBridge();
  if (bridge === null) return null;
  if (typeof bridge.updateReady === "function") return "restart";
  if (typeof bridge.takeUpdateProblem === "function") return "none";
  // A shell from before #6413 names no platform; its browser engine does.
  const platform = desktopPlatform(navigator.userAgent, 0);
  return platform === null ? null : `${platform} ${bridge.version ?? ""}`;
}

/**
 * The Update the desktop app bar: one slim line under the top bar, inside
 * the desktop app only.
 *
 * In a current app it is Restart to update (Paul, 2026-12-03: "have it
 * update on restart and then always check in the opening process. then our
 * banner can be a simple restart to update prompt"): the app checks at
 * launch and a few times a day, downloads in the background, installs by
 * itself while its window is put away, and otherwise waits for this press
 * or the next restart. Closing it lasts until the page loads again.
 *
 * An app from before #6595 gets the download instead (#6593; Paul,
 * 2026-12-02, after his install sat two days on the first version): its own
 * updating may be the thing that failed, and the web app reaches every
 * install whatever its version.
 */
export function UpdateTheDesktopAppBar() {
  const running = useSyncExternalStore(noSubscribe, runningApp, () => null);
  if (running === null || running === "none") return null;
  return running === "restart" ? <RestartBar /> : <Bar running={running} />;
}

export const RESTART_TO_UPDATE_LABEL = "Restart to update";

function RestartBar() {
  const ready = useDesktopUpdateReady();
  const [closed, setClosed] = useState(false);
  if (closed || ready === null) return null;
  return (
    <div
      role="region"
      aria-label={UPDATE_THE_DESKTOP_APP_LABEL}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-accent-border bg-accent-subtle px-4 py-1.5"
    >
      <p className="min-w-0 flex-1 text-sm text-foreground">
        Version {ready.version} is ready.
      </p>
      <Button variant="tinted" size="sm" onClick={ready.restart}>
        {RESTART_TO_UPDATE_LABEL}
      </Button>
      <IconButton
        label="Dismiss the Update the desktop app notice"
        onClick={() => setClosed(true)}
        className="shrink-0"
      >
        <X className="h-4 w-4" />
      </IconButton>
    </div>
  );
}

function Bar({ running }: { running: string }) {
  const [platform, version] = running.split(" ") as [DesktopPlatform, string];
  const { data } = useDesktopDownloads({ refetchInterval: RECHECK_MS });
  const [closed, setClosed] = useState(false);
  const appName = useSyncExternalStore(
    noSubscribe,
    () => desktopAppName(window.location.hostname),
    () => "Frapp",
  );
  const offered = data?.[platform]?.version;
  if (closed || !desktopVersionIsBehind(version, offered)) return null;

  return (
    <div
      role="region"
      aria-label={UPDATE_THE_DESKTOP_APP_LABEL}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-accent-border bg-accent-subtle px-4 py-1.5"
    >
      <p className="min-w-0 flex-1 text-sm text-foreground">
        A newer {appName} is out. You have {version}; the newest is {offered}.
      </p>
      <Button asChild variant="tinted" size="sm">
        <a href={desktopDownloadUrl(platform)}>Download the update</a>
      </Button>
      <IconButton
        label="Dismiss the Update the desktop app notice"
        onClick={() => setClosed(true)}
        className="shrink-0"
      >
        <X className="h-4 w-4" />
      </IconButton>
    </div>
  );
}
