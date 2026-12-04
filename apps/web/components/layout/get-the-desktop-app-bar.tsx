"use client";

import { useSyncExternalStore } from "react";
import { X } from "lucide-react";
import {
  useDesktopDownloads,
  useUserSettings,
  type DesktopPlatform,
} from "@repo/hooks";
import { Button } from "@/components/ui/button";
import { FOCUS_RING } from "@/components/ui/focus";
import { IconButton } from "@/components/ui/icon-button";
import { desktopAppName, desktopOpenLink } from "@/lib/desktop/bridge";
import { desktopDownloadUrl } from "@/lib/desktop/desktop-versions";
import {
  desktopAppSettingFor,
  dismissGetTheDesktopApp,
  useDesktopPlatformInBrowser,
  useGetTheDesktopAppDismissed,
} from "@/lib/desktop/get-the-desktop-app";

export const GET_THE_DESKTOP_APP_LABEL = "Get the desktop app";

// Linux (#6550) promises no unread mark: only some Linux desktops draw one.
const COMPUTER: Record<DesktopPlatform, { name: string; adds: string }> = {
  windows: { name: "Windows", adds: "See unread messages on your taskbar" },
  mac: { name: "Mac", adds: "See unread messages on your Dock" },
  linux: { name: "Linux", adds: "Keep chat in its own window" },
};

const noSubscribe = () => () => {};

/**
 * The Get the desktop app bar (#6423; Paul, 2026-11-30: "do something
 * similar in the web UI to discord and tell people to download the app"): one
 * slim line under the top bar, on every dashboard page, in a browser on a
 * Windows, Mac or Linux computer, until this browser closes it.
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
 * A member who already uses the app on this kind of computer is offered
 * **Open in the desktop app** instead (#6491; Paul, 2026-11-30: "the
 * 'download for windows' should be replaced with an open in windows or
 * something if the user is already on the desktop app"). A page can't tell
 * whether an app is installed, so the app records it on the account
 * (`use-desktop-runtime.ts`), which is how Slack's and Zoom's pages cope
 * too: they offer both. Download stays beside Open as a quiet link, for a
 * second computer that doesn't have the app yet.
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
  const settings = useUserSettings();
  const appName = useSyncExternalStore(
    noSubscribe,
    () => desktopAppName(window.location.hostname),
    () => "Frapp",
  );
  const openLink = useSyncExternalStore(
    noSubscribe,
    () => desktopOpenLink(window.location.hostname),
    () => desktopOpenLink(""),
  );
  // Held until the account answers, so Download never flips to Open in view.
  // A failed read falls back to Download.
  if (settings.isPending) return null;
  const setting = desktopAppSettingFor(platform);
  const hasApp = setting !== null && settings.data?.[setting] === true;
  const released = Boolean(data?.[platform]);
  if (!hasApp && !released) return null;
  const computer = COMPUTER[platform];

  return (
    <div
      role="region"
      aria-label={GET_THE_DESKTOP_APP_LABEL}
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-accent-border bg-accent-subtle px-4 py-1.5"
    >
      <p className="min-w-0 flex-1 text-sm text-foreground">
        {computer.adds} and get notifications{" "}
        {hasApp ? "in" : "with"} the {appName} desktop app.
      </p>
      {hasApp ? (
        <>
          <Button asChild variant="tinted" size="sm">
            <a
              href={openLink}
              onClick={(event) => {
                // Read at the press, so the app lands on the channel in view.
                event.currentTarget.href = desktopOpenLink(
                  window.location.hostname,
                  window.location.pathname === "/chat"
                    ? new URLSearchParams(window.location.search).get("channel")
                    : null,
                );
                dismissGetTheDesktopApp();
              }}
            >
              Open in the desktop app
            </a>
          </Button>
          {released ? (
            <a
              href={desktopDownloadUrl(platform)}
              className={`text-sm text-accent-text underline-offset-2 hover:underline ${FOCUS_RING}`}
            >
              Download
            </a>
          ) : null}
        </>
      ) : (
        <Button asChild variant="tinted" size="sm">
          <a
            href={desktopDownloadUrl(platform)}
            onClick={dismissGetTheDesktopApp}
          >
            Download for {computer.name}
          </a>
        </Button>
      )}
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
