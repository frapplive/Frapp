"use client";

import { useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { useDesktopDownloads, type DesktopPlatform } from "@repo/hooks";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { desktopAppName, desktopBridge } from "@/lib/desktop/bridge";
import {
  desktopDownloadUrl,
  desktopPlatform,
  desktopVersionIsBehind,
} from "@/lib/desktop/get-the-desktop-app";

export const UPDATE_THE_DESKTOP_APP_LABEL = "Update the desktop app";

/** The desktop app stays open for weeks; it asks for the newest version hourly. */
const RECHECK_MS = 60 * 60 * 1000;

const noSubscribe = () => () => {};

/** The running desktop app's version and computer, or null in a browser. */
function runningApp(): string | null {
  const bridge = desktopBridge();
  if (bridge === null) return null;
  // A shell from before #6413 names no platform; its browser engine does.
  const platform = desktopPlatform(navigator.userAgent, 0);
  return platform === null ? null : `${platform} ${bridge.version ?? ""}`;
}

/**
 * The Update the desktop app bar (#6593; Paul, 2026-12-02, after his install
 * sat two days on the first version: "it would be nice to know when features
 * we implement don't actually work"). Inside the desktop app only, when the
 * app is older than the version everyone is offered: one slim line under the
 * top bar, where Get the desktop app sits in a browser, with the download.
 *
 * It is drawn by the web app, not the shell, on purpose: an install whose
 * own updating has failed is exactly the one that needs telling, and the web
 * app reaches every install whatever its version. Discord and Slack both
 * show an in-window "update ready" prompt for the same reason.
 *
 * Closing it lasts until the page loads again: it is a fault to fix, not a
 * suggestion to decline.
 */
export function UpdateTheDesktopAppBar() {
  const running = useSyncExternalStore(noSubscribe, runningApp, () => null);
  return running === null ? null : <Bar running={running} />;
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
