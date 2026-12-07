"use client";

import { useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { useDesktopDownloads, type DesktopPlatform } from "@repo/hooks";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { RESTART_TO_UPDATE_WORDS } from "@repo/validation";
import { desktopAppName, desktopBridge } from "@/lib/desktop/bridge";
import { shellReportsUpdates, useDesktopUpdate } from "@/lib/desktop/update-ready";
import {
  desktopDownloadUrl,
  desktopVersionIsBehind,
} from "@/lib/desktop/desktop-versions";
import { desktopPlatform } from "@/lib/desktop/get-the-desktop-app";

export const UPDATE_THE_DESKTOP_APP_LABEL = "Update the desktop app";

/** The desktop app stays open for weeks; it asks for the newest version hourly. */
const RECHECK_MS = 60 * 60 * 1000;

const noSubscribe = () => () => {};

/**
 * Which prompt this desktop app can get, or null in a browser:
 * - `reports <computer> <version>`: a shell that reports its own updating
 *   (2026-12-03 on, `useDesktopUpdate`). It gets Restart to update once an
 *   update is waiting, and the download only when it can't update itself.
 * - `none`: a shell that updates itself and sends its failures to Sentry
 *   (#6595) but can't say when an update waits. It is left alone: the
 *   download line told it about every release before its own updater had
 *   even looked, which read as being nagged to update (Paul, 2026-12-03).
 *   Its next update brings the reporting shell.
 * - `<computer> <version>`: an older shell, whose own updating may never
 *   have worked (#6593). It gets the download whenever it is behind.
 */
function runningApp(): string | null {
  const bridge = desktopBridge();
  if (bridge === null) return null;
  const reports = shellReportsUpdates();
  if (!reports && typeof bridge.takeUpdateProblem === "function") return "none";
  // A shell from before #6413 names no platform; its browser engine does.
  const platform = desktopPlatform(navigator.userAgent, 0);
  if (platform === null) return null;
  const running = `${platform} ${bridge.version ?? ""}`;
  return reports ? `reports ${running}` : running;
}

/**
 * The Update the desktop app bar: one slim line under the top bar, inside
 * the desktop app only.
 *
 * In a current app it is Restart to update (Paul, 2026-12-03: "have it
 * update on restart and then always check in the opening process. then our
 * banner can be a simple restart to update prompt"), shown only once the
 * app has downloaded an update: it checks at launch and a few times a day,
 * downloads in the background, installs by itself while its window is put
 * away, and otherwise waits for this press or the next restart.
 *
 * The download is the fallback (#6593; Paul, 2026-12-02, after his install
 * sat two days on the first version): for an app from before #6595, and for
 * a current one that doesn't update itself or whose own updating keeps
 * failing, since that install is exactly the one that needs telling. The
 * web app reaches every install whatever its version.
 *
 * Closing either lasts until the page loads again.
 */
export function UpdateTheDesktopAppBar() {
  const running = useSyncExternalStore(noSubscribe, runningApp, () => null);
  if (running === null || running === "none") return null;
  if (running.startsWith("reports ")) {
    return <ReportingApp running={running.slice("reports ".length)} />;
  }
  return <Bar running={running} />;
}

function ReportingApp({ running }: { running: string }) {
  const update = useDesktopUpdate();
  if (update === null) return null;
  return update.kind === "restart" ? (
    <RestartBar version={update.version} restart={update.restart} />
  ) : (
    <Bar running={running} />
  );
}

function RestartBar({ version, restart }: { version: string; restart: () => void }) {
  const [closed, setClosed] = useState(false);
  if (closed) return null;
  return (
    <div
      role="region"
      aria-label={UPDATE_THE_DESKTOP_APP_LABEL}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-accent-border bg-accent-subtle px-4 py-1.5"
    >
      <p className="min-w-0 flex-1 text-sm text-foreground">
        {RESTART_TO_UPDATE_WORDS.ready(version)}
      </p>
      <Button variant="tinted" size="sm" onClick={restart}>
        {RESTART_TO_UPDATE_WORDS.restart}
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
