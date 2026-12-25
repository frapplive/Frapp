"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  isOutsideSpace,
  isUnderRoute,
  membershipsRead,
  NAME_ONLY_PARAM,
  NAME_ONLY_VALUE,
  resolveAppGate,
  useAccessibleChapters,
  useCurrentChapter,
  useCurrentUser,
  useLegalAcceptance,
  useMyPermissions,
  useOpensOnlyChapter,
  type AppGateVerdict,
} from "@repo/hooks";
import {
  GateOpenProvider,
  lostTheChapter,
  useKeptGate,
} from "@repo/hooks/kept-gate";
import { useKeptShell } from "@repo/hooks/kept-shell";
import {
  APP_GATE_WORDS,
  isTenantKind,
  OFFLINE_COPY,
  owesRealName,
} from "@repo/validation";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { goOnTo } from "@/lib/go-on";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { useRolePreviewStore } from "@/lib/stores/role-preview-store";
import { useKeptCopy } from "@/lib/shell-cache/use-kept-copy";
import {
  COUNCIL_ONLY_ROUTES,
  COUNCIL_ROUTES,
  HOME_PATH,
  JOIN_PATH,
  WELCOME_PATH,
  WELCOME_QUIET_ROUTES,
} from "../routes";
import { AppFrame } from "../shell/app-frame";
import { MoveTimerHost } from "../shell/move-timer";
import { ChaptersPage } from "../start/gate/chapters-page";
import { TermsPage } from "../start/gate/terms-page";
import { useContentReady } from "../ui/content-ready";
import { ErrorCard } from "../ui/states";
import { dismissToast, errorToast } from "../ui/toast";
import { NoAccessPage } from "./no-access-page";
import { useSpaceFromLink } from "./use-space-from-link";

/**
 * Where the gate takes an account the shell will not show a page to:
 * joining and the welcome, the new tree's own pages outside the shell
 * (Cutover 4.2, #6560). The no-access page is drawn in place, as the Terms
 * are and as the phone's gate draws it (#6459), so Check again opens the
 * app where the member asked for it.
 */
const LEAVES_TO: Partial<Record<AppGateVerdict, string>> = {
  "no-chapter": JOIN_PATH,
  welcome: WELCOME_PATH,
  "real-name": `${WELCOME_PATH}?${NAME_ONLY_PARAM}=${NAME_ONLY_VALUE}`,
};

/**
 * A page the gate draws in place of the app, timed as the app's own pages are.
 * They sit outside the shell's `MoveTiming` and at the address of the page
 * asked for, so each says its own name: a start that meets one is told as it.
 */
function GatePage({
  screen,
  children,
}: {
  screen: "terms" | "choose-chapter" | "no-access";
  children: ReactNode;
}) {
  useContentReady(screen, screen);
  return (
    <>
      <MoveTimerHost />
      {children}
    </>
  );
}

/**
 * The new Frapp's gate (#6447): no page under it draws until the account is
 * known to be in a chapter, to have agreed to the current Terms, to hold a
 * role that grants something, and to have finished joining.
 *
 * The current shell runs these as four components that each let the page
 * draw and redirect once their read answers. That is a page of member data
 * on screen for a moment before the Terms prompt covers it. Here the one
 * rule (`resolveAppGate` in `@repo/hooks`, the same on the phone) holds
 * until every read has answered. Until then the app's frame stands in the
 * page's place (`AppFrame`): the sidebar's fixed rows and grey bars, never
 * member data.
 *
 * A member this browser opened the app for before gets their own app at once,
 * drawn from what it kept (#8691; Paul, 2026-12-22): it shows only what they
 * already saw here, nothing new loads until the check passes
 * (`useKeptGate`), and a member who has lost the chapter has the copy
 * deleted. Only the first check of a load draws this way.
 * The API applies its own permissions either way; this is what a browser
 * shows.
 */
export function AppGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const activeChapterId = useChapterStore((s) => s.activeChapterId);
  const storeRead = useChapterStore((s) => s.hasHydrated);
  const previewingRole = useRolePreviewStore((s) => s.preview !== null);
  const chapters = useAccessibleChapters();
  const legal = useLegalAcceptance();
  const permissions = useMyPermissions();
  const current = useCurrentChapter();
  const me = useCurrentUser();
  const selectChapter = useSelectChapter();

  const read = membershipsRead(chapters);
  const memberships = read.data;
  const followingLink = useSpaceFromLink({
    memberships,
    activeChapterId,
    storeRead,
    select: selectChapter,
  });
  const openingOnlyChapter = useOpensOnlyChapter({
    memberships,
    chosen: !!activeChapterId || !storeRead || followingLink,
    select: selectChapter,
  });

  const kind = current.data
    ? isTenantKind((current.data as { kind?: unknown }).kind)
      ? (current.data as { kind: "chapter" | "council" }).kind
      : "chapter"
    : undefined;

  const outsideFor = (space: "chapter" | "council" | undefined) =>
    isOutsideSpace({
      kind: space,
      pathname,
      councilRoutes: COUNCIL_ROUTES,
      councilOnlyRoutes: COUNCIL_ONLY_ROUTES,
    });

  const answer = resolveAppGate({
    memberships: read,
    activeChapterId,
    chapterSettling: !storeRead || openingOnlyChapter,
    legal: { data: legal.data, failed: legal.isError },
    permissions: {
      data: Array.isArray(permissions.data?.permissions)
        ? (permissions.data.permissions as string[])
        : undefined,
      failed: permissions.isError,
    },
    previewingRole,
    welcomeQuiet: WELCOME_QUIET_ROUTES.some((route) =>
      isUnderRoute(pathname, route),
    ),
    outsideSpace: outsideFor(kind),
    realNameOwed: {
      data: me.data === undefined ? undefined : owesRealName(me.data),
      failed: me.isError,
    },
  });
  // Nothing of the space being left shows on the way to the one a link names.
  const verdict = followingLink && answer !== "failed" ? "hold" : answer;

  const kept = useKeptShell();
  const keptKind = isTenantKind(kept?.chapter?.kind)
    ? kept.chapter.kind
    : undefined;
  const copy = useKeptCopy();
  const failedReads = [chapters, legal, permissions].filter(
    (read) => read.isError,
  );
  const retry = () => {
    for (const read of failedReads) void read.refetch();
  };
  // The browser says it has no connection: what the gate waits on isn't sent
  // however often it is asked, and goes by itself once there is one.
  const offline =
    verdict === "hold" &&
    [chapters, legal, permissions, me].some(
      (read) => read.fetchStatus === "paused",
    );
  const { drawn: drawKept, failure } = useKeptGate({
    verdict,
    mayDraw:
      kept?.open === true && !followingLink && !outsideFor(kind ?? keptKind),
    previewingRole,
    lost: lostTheChapter({
      verdict,
      memberships,
      activeChapterId,
      permissionsError: permissions.error,
    }),
    copy,
    error: failedReads[0]?.error,
    retry,
    toasts: { errorToast, dismissToast },
  });

  // Out to the current app by a full page load: it has its own root, and
  // the two never swap under a mounted page (`app/current-app-root.tsx`).
  const leavesTo = LEAVES_TO[verdict];
  const leaving = useRef(false);
  useEffect(() => {
    if (!leavesTo || leaving.current) return;
    leaving.current = true;
    goOnTo(leavesTo);
  }, [leavesTo]);

  // A page this space doesn't serve: the app's first page, inside the app.
  useEffect(() => {
    if (verdict === "elsewhere") router.replace(HOME_PATH);
  }, [verdict, router]);

  // The chapter pressed keeps the page up while its own reads are out: its
  // door opens onto the app (`ChaptersPage`), not onto the app's empty frame.
  const [atTheDoor, setAtTheDoor] = useState(false);
  const choosing = verdict === "choose-chapter";
  if (choosing ? !atTheDoor : atTheDoor && verdict !== "hold") {
    setAtTheDoor(choosing);
  }

  if (verdict === "open" || drawKept) {
    return (
      <GateOpenProvider value={verdict === "open"}>{children}</GateOpenProvider>
    );
  }
  if (verdict === "terms") {
    return (
      <GatePage screen="terms">
        <TermsPage />
      </GatePage>
    );
  }
  if (choosing || atTheDoor) {
    return (
      <GatePage screen="choose-chapter">
        <ChaptersPage />
      </GatePage>
    );
  }
  if (verdict === "no-access") {
    return (
      <GatePage screen="no-access">
        <NoAccessPage
          checking={permissions.isFetching}
          onCheckAgain={() => void permissions.refetch()}
        />
      </GatePage>
    );
  }
  // Leaving for a page outside the shell: nothing of the app is drawn.
  if (leavesTo) return null;
  // Holding, or on the way to the app's first page: the app's empty frame,
  // which holds nothing about the account. The server renders it, so it is
  // on screen before any code has run. A check that failed is said in it.
  return (
    <AppFrame
      card={
        failure || offline ? (
          <ErrorCard
            title={APP_GATE_WORDS.failedTitle}
            body={offline ? OFFLINE_COPY : undefined}
            error={failure?.error}
            retrying={verdict === "hold"}
            onRetry={offline ? undefined : retry}
          />
        ) : undefined
      }
    />
  );
}
