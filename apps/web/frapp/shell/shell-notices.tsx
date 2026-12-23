"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  useDesktopDownloads,
  useUserSettings,
  type DesktopPlatform,
} from "@repo/hooks";
import { usePresidencyClaim } from "@repo/hooks/presidency-claim";
import {
  CONTROL_WORDS,
  PRESIDENCY_CLAIM_WORDS,
  ROLE_PREVIEW_WORDS,
  openAppUrl,
} from "@repo/validation";
import { useAppInstall } from "@/lib/app-install";
import { desktopAppName, desktopOpenLink } from "@/lib/desktop/bridge";
import { desktopDownloadUrl } from "@/lib/desktop/desktop-versions";
import {
  DESKTOP_COMPUTERS,
  desktopAppLine,
  desktopBarOffer,
  desktopOpenChannel,
  dismissGetTheDesktopApp,
  useDesktopPlatformInBrowser,
  useGetTheDesktopAppDismissed,
} from "@/lib/desktop/get-the-desktop-app";
import { dismissGetTheApp, useGetTheAppDismissed } from "@/lib/get-the-app";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { activePreview } from "@repo/hooks/role-preview";
import { useRolePreviewStore } from "@/lib/stores/role-preview-store";
import { usePhonePlatform } from "@/lib/use-phone-platform";
import { CouncilNoticeBar } from "../council/council-notice-bar";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { Glass } from "../ui/glass";
import { IconButton } from "../ui/icon-button";
import { Group, Row } from "../ui/row";
import { S } from "../ui/symbol";
import { errorToast, toast } from "../ui/toast";

/**
 * The shell's notices (3H, #7693; boards P3HShellNotices and
 * P3HGetTheApp, Paul's yes of 2026-12-11), over the page beside the
 * sidebar. Each keeps today's rule for when it shows and how it goes away
 * (`components/layout/get-the-desktop-app-bar.tsx`,
 * `components/layout/get-the-app-card.tsx`,
 * `components/roles/role-preview-banner.tsx`), reading the same browser
 * markers through the same `lib/` modules, so closing one in either app
 * closes it in both. Only the look is new: glass bars, as the shell's other
 * chrome is glass, instead of today's accent strips. Claim presidency
 * (#7517) joined them: today's claim was a banner on the Roles tab, which
 * the new Settings lists only for `roles:manage`.
 */
export function ShellNotices() {
  return (
    <>
      <RolePreviewBar />
      <CouncilNoticeBar className={BAR_CLASS} />
      <PresidencyClaimBar />
      <GetTheDesktopAppBar />
      <GetTheAppBar />
    </>
  );
}

export const SHELL_NOTICE_WORDS = {
  desktopLabel: "Get the desktop app",
  download: "Download",
  downloadFor: (computer: string) => `Download for ${computer}`,
  openDesktop: "Open in the desktop app",
  closeDesktop: "Dismiss the Get the desktop app suggestion",
  // The phone's Viewing as bar says the same (`ROLE_PREVIEW_WORDS`).
  viewingAs: ROLE_PREVIEW_WORDS.viewingAs,
  previewLine: ROLE_PREVIEW_WORDS.previewLine,
  exitPreview: ROLE_PREVIEW_WORDS.exitPreview,
  appTitle: "Frapp works best in the app",
  // Store-facing words: Paul approves them (`writing.md` § Get the app),
  // so the board's shorter line gave way to today's.
  appLine:
    "Chat, events and check-in on your phone, with notifications. The app is in beta, so if the store says it isn't available yet, keep using Frapp here.",
  getApp: "Get the app",
  openApp: "Open the app",
  closeApp: "Dismiss the Get the app suggestion",
} as const;

const BAR_CLASS =
  "fr:flex fr:min-h-control-large fr:shrink-0 fr:items-center fr:gap-3 fr:rounded-group fr:px-control-inset fr:py-1.5";

const noSubscribe = () => () => {};

/**
 * Get the desktop app, in a computer's browser until this browser closes
 * it (#6423), only once this environment has released a version for that
 * kind of computer, and never inside the desktop app. Download closes it:
 * the member acted on it. An account that already uses the app on this
 * kind of computer is offered Open in the desktop app, with Download beside
 * it for a second computer (#6491).
 */
function GetTheDesktopAppBar() {
  const platform = useDesktopPlatformInBrowser();
  const dismissed = useGetTheDesktopAppDismissed();
  return platform === null || dismissed ? null : (
    <DesktopBar platform={platform} />
  );
}

function DesktopBar({ platform }: { platform: DesktopPlatform }) {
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
  // The rule is today's bar's, shared (`desktopBarOffer`).
  const offer = desktopBarOffer({
    platform,
    settingsPending: settings.isPending,
    settings: settings.data,
    downloads: data,
  });
  if (!offer) return null;
  const { hasApp, released } = offer;

  return (
    <Glass
      role="region"
      aria-label={SHELL_NOTICE_WORDS.desktopLabel}
      className={BAR_CLASS}
    >
      <S.web
        aria-hidden="true"
        className="fr:size-icon fr:shrink-0 fr:text-text-muted"
      />
      <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-label fr:text-text">
        {desktopAppLine(platform, hasApp, appName)}
      </p>
      {hasApp ? (
        <>
          {released ? (
            <Button asChild size="small">
              <a href={desktopDownloadUrl(platform)}>
                {SHELL_NOTICE_WORDS.download}
              </a>
            </Button>
          ) : null}
          <Button asChild size="small" variant="main">
            <a
              href={openLink}
              onClick={(event) => {
                // Read at the press, so the app lands on the channel in view.
                event.currentTarget.href = desktopOpenLink(
                  window.location.hostname,
                  desktopOpenChannel(),
                );
                dismissGetTheDesktopApp();
              }}
            >
              {SHELL_NOTICE_WORDS.openDesktop}
            </a>
          </Button>
        </>
      ) : (
        <Button asChild size="small" variant="main">
          <a
            href={desktopDownloadUrl(platform)}
            onClick={dismissGetTheDesktopApp}
          >
            {SHELL_NOTICE_WORDS.downloadFor(DESKTOP_COMPUTERS[platform].name)}
          </a>
        </Button>
      )}
      <IconButton
        size="small"
        label={SHELL_NOTICE_WORDS.closeDesktop}
        word={CONTROL_WORDS.dismiss}
        onClick={dismissGetTheDesktopApp}
      >
        <S.close aria-hidden="true" />
      </IconButton>
    </Glass>
  );
}

/**
 * While an officer views the app as one of the chapter's roles (#4072): on
 * every page, so the way out is never behind a door the role lacks. No
 * close: Exit preview is the one way out, and it goes back where the
 * preview began.
 */
function RolePreviewBar() {
  const router = useRouter();
  const activeChapterId = useChapterStore((s) => s.activeChapterId);
  const preview = useRolePreviewStore((s) =>
    activePreview(s.preview, activeChapterId),
  );
  const stop = useRolePreviewStore((s) => s.stop);
  if (!preview) return null;
  const title = SHELL_NOTICE_WORDS.viewingAs(preview.roleName);
  return (
    <Glass role="region" aria-label={title} className={BAR_CLASS}>
      <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:truncate fr:text-label">
        <span className="fr:font-semibold fr:text-text">{title}</span>
        <span className="fr:text-text-muted">
          {" · "}
          {SHELL_NOTICE_WORDS.previewLine}
        </span>
      </p>
      <Button
        size="small"
        onClick={() => {
          stop();
          router.push(preview.returnTo);
        }}
      >
        {SHELL_NOTICE_WORDS.exitPreview}
      </Button>
    </Glass>
  );
}

/**
 * This chapter needs a new President (#7517; spec/behavior/rbac.md
 * § Presidency Transfer "Edge case"), on every page while the presidency is
 * vacant, to the officer the status read says may claim it: the next one in
 * line needn't hold `roles:manage`, so it can't wait on the Roles page.
 * Nobody else sees it, and a failed read shows nothing. Claim presidency
 * asks first. As Slack's and Google Workspace's "no owner" bars, it follows
 * the member rather than waiting on a page they'd have to find. The phone's
 * is a pill over its screens (`apps/mobile/frapp/shell/presidency-claim.tsx`).
 */
function PresidencyClaimBar() {
  const presidency = usePresidencyClaim();
  const [asking, setAsking] = useState(false);
  if (!presidency.eligible) return null;
  const words = PRESIDENCY_CLAIM_WORDS;
  const claim = async () => {
    setAsking(false);
    const { ok, line } = await presidency.claim();
    (ok ? toast : errorToast)({ line, track: "shell-notices: line" });
  };
  return (
    <>
      <Glass role="region" aria-label={words.title} className={BAR_CLASS}>
        <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-label">
          <span className="fr:font-semibold fr:text-text">{words.title}</span>
          <span className="fr:text-text-muted">
            {" · "}
            {presidency.line}
          </span>
        </p>
        <Button
          track="shell-notices: claim"
          size="small"
          variant="main"
          pending={presidency.pending}
          onClick={() => setAsking(true)}
        >
          {words.claim}
        </Button>
      </Glass>
      <Dialog
        track="shell-notices: confirm title"
        open={asking}
        onOpenChange={setAsking}
        title={words.confirmTitle}
        line={words.confirmBody}
        actions={
          <>
            <Button variant="quiet" onClick={() => setAsking(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button
              track="shell-notices: claim"
              variant="main"
              onClick={() => void claim()}
            >
              {words.claim}
            </Button>
          </>
        }
      />
    </>
  );
}

/**
 * Get the app, in a phone's browser until this browser closes it (#4002),
 * and never in the app's own in-app browser (`?from=app`). Get the app is
 * the main button, since most who see it don't have the app yet; Open the
 * app is for those who do. A link-less environment draws no Get the app.
 */
function GetTheAppBar() {
  const phone = usePhonePlatform();
  const { app, installUrl } = useAppInstall(phone);
  const dismissed = useGetTheAppDismissed();
  if (phone === null || dismissed) return null;
  return (
    <section
      aria-label={SHELL_NOTICE_WORDS.appTitle}
      className="fr:flex fr:shrink-0 fr:flex-col fr:gap-2"
    >
      <Group>
        <Row
          lead={
            <Face name="Frapp" shape="thing" size="medium">
              <S.phoneApp aria-hidden="true" className="fr:size-icon-small" />
            </Face>
          }
          title={SHELL_NOTICE_WORDS.appTitle}
          trailing={
            <IconButton
              size="small"
              label={SHELL_NOTICE_WORDS.closeApp}
              word={CONTROL_WORDS.dismiss}
              onClick={dismissGetTheApp}
            >
              <S.close aria-hidden="true" />
            </IconButton>
          }
        />
      </Group>
      <p className="fr:m-0 fr:px-control-inset fr:text-small fr:text-text-muted">
        {SHELL_NOTICE_WORDS.appLine}
      </p>
      <div className="fr:flex fr:justify-end fr:gap-2">
        <Button asChild size="small">
          <a href={openAppUrl(phone, app)}>{SHELL_NOTICE_WORDS.openApp}</a>
        </Button>
        {installUrl ? (
          <Button asChild size="small" variant="main">
            <a href={installUrl}>{SHELL_NOTICE_WORDS.getApp}</a>
          </Button>
        ) : null}
      </div>
    </section>
  );
}
