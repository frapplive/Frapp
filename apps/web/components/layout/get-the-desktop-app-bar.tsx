"use client";

import { useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { useDesktopDownloads, type DesktopPlatform } from "@repo/hooks";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { desktopAppName } from "@/lib/desktop/bridge";
import {
  desktopDownloadUrl,
  dismissGetTheDesktopApp,
  useDesktopPlatformInBrowser,
  useGetTheDesktopAppDismissed,
} from "@/lib/desktop/get-the-desktop-app";

export const GET_THE_DESKTOP_APP_LABEL = "Get the desktop app";

const COMPUTER: Record<DesktopPlatform, { name: string; iconSits: string }> = {
  windows: { name: "Windows", iconSits: "taskbar" },
  mac: { name: "Mac", iconSits: "Dock" },
};

const noSubscribe = () => () => {};

/**
 * The Get the desktop app bar (#6423; Paul, 2026-11-30: "do something
 * similar in the web UI to discord and tell people to download the app"): one
 * slim line under the top bar, on every dashboard page, in a browser on a
 * Windows or Mac computer, until this browser closes it.
 *
 * The way Discord's web app points at its desktop app: a line that says what
 * the app adds, a Download button and a close. It leads with the unread
 * count, because that is what people keep ("the badges are more important
 * than the notifications themselves. most people turn off notifications on
 * desktop").
 *
 * It appears only when this environment has released a version to everyone
 * on the visitor's kind of computer, so it never offers a dead link, and it
 * stays out of the desktop app itself. Pressing Download closes it: the
 * member has acted on it (P1.6).
 *
 * Drawn in the phone's Get the app card's recipe (`get-the-app-card.tsx`):
 * the Accent tokens, a bottom border only, `role="region"`. A phone never
 * sees both, since each is for its own kind of device.
 */
export function GetTheDesktopAppBar() {
  const platform = useDesktopPlatformInBrowser();
  const dismissed = useGetTheDesktopAppDismissed();
  // The read below stays out of every phone's, every desktop app's and every
  // dismissed browser's shell.
  return platform === null || dismissed ? null : <Bar platform={platform} />;
}

function Bar({ platform }: { platform: DesktopPlatform }) {
  const { data } = useDesktopDownloads();
  const appName = useSyncExternalStore(
    noSubscribe,
    () => desktopAppName(window.location.hostname),
    () => "Frapp",
  );
  if (!data?.[platform]) return null;
  const computer = COMPUTER[platform];

  return (
    <div
      role="region"
      aria-label={GET_THE_DESKTOP_APP_LABEL}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-accent-border bg-accent-subtle px-4 py-1.5"
    >
      <p className="min-w-0 flex-1 text-sm text-foreground">
        See unread messages on your {computer.iconSits} and get notifications
        with the {appName} desktop app.
      </p>
      <Button asChild variant="tinted" size="sm">
        <a
          href={desktopDownloadUrl(platform)}
          onClick={dismissGetTheDesktopApp}
        >
          Download for {computer.name}
        </a>
      </Button>
      <IconButton
        label="Dismiss the Get the desktop app suggestion"
        onClick={dismissGetTheDesktopApp}
        className="shrink-0"
      >
        <X className="h-4 w-4" />
      </IconButton>
    </div>
  );
}
