"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  isOutsideSpace,
  isUnderRoute,
  NAME_ONLY_PARAM,
  NAME_ONLY_VALUE,
  resolveAppGate,
  useAccessibleChapters,
  useCurrentChapter,
  useCurrentUser,
  useLegalAcceptance,
  useMyPermissions,
  type AppGateVerdict,
} from "@repo/hooks";
import {
  GateOpenProvider,
  lostTheChapter,
  useKeptGate,
} from "@repo/hooks/kept-gate";
import { useKeptShell } from "@repo/hooks/kept-shell";
import { APP_GATE_WORDS, isTenantKind, owesRealName } from "@repo/validation";
import { useSelectChapter } from "@/lib/auth/select-chapter";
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
import { WelcomeBackPage } from "../onboarding/welcome-back/welcome-back-page";
import { useWelcomeBackGate } from "../onboarding/welcome-back/use-welcome-back-gate";
import { AppFrame } from "../shell/app-frame";
import { ErrorCard } from "../ui/states";
import { ChooseChapterPage } from "./choose-chapter-page";
import { GateFrame } from "./gate-frame";
import { NoAccessPage } from "./no-access-page";
import { TermsPage } from "./terms-page";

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

  const memberships = Array.isArray(chapters.data) ? chapters.data : undefined;
  // A member of one chapter is never asked which: it is opened for them.
  const onlyChapterId =
    !activeChapterId && storeRead && memberships?.length === 1
      ? (memberships[0]?.chapter_id ?? null)
      : null;
  const openingOnly = useRef<string | null>(null);
  // The one chapter that failed to open by itself. The gate then stops
  // holding and shows the chooser with that one chapter, whose press tries
  // again and says why it failed, rather than a blank window (#6447 review).
  const [onlyFailed, setOnlyFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!onlyChapterId || openingOnly.current === onlyChapterId) return;
    openingOnly.current = onlyChapterId;
    void selectChapter(onlyChapterId).then((opened) => {
      if (!opened) setOnlyFailed(onlyChapterId);
    });
  }, [onlyChapterId, selectChapter]);
  const openingOnlyChapter =
    onlyChapterId !== null && onlyFailed !== onlyChapterId;

  // Welcome back (Cutover 4.6, #6564), for the chapter being opened.
  const welcomeBack = useWelcomeBackGate(
    memberships?.find((row) => row.chapter_id === activeChapterId)?.chapter
      ?.created_at,
  );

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

  const verdict = resolveAppGate({
    memberships: { data: memberships, failed: chapters.isError },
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
    welcomeBack,
    realNameOwed: {
      data: me.data === undefined ? undefined : owesRealName(me.data),
      failed: me.isError,
    },
  });

  const kept = useKeptShell();
  const keptKind = isTenantKind(kept?.chapter?.kind)
    ? kept.chapter.kind
    : undefined;
  const copy = useKeptCopy();
  const drawKept = useKeptGate({
    verdict,
    mayDraw:
      kept?.open === true && !previewingRole && !outsideFor(kind ?? keptKind),
    lost: lostTheChapter({
      verdict,
      memberships,
      activeChapterId,
      permissionsError: permissions.error,
    }),
    forget: copy.forget,
  });
  // Whether the next load may draw from the kept copy: the answer this one
  // got. A check that failed or is still out leaves the last one.
  const settled = !["hold", "failed", "elsewhere"].includes(verdict);
  useEffect(() => {
    if (settled && !previewingRole) copy.keepOpen(verdict === "open");
  }, [settled, previewingRole, verdict, copy]);

  // Out to the current app by a full page load: it has its own root, and
  // the two never swap under a mounted page (`app/current-app-root.tsx`).
  const leavesTo = LEAVES_TO[verdict];
  const leaving = useRef(false);
  useEffect(() => {
    if (!leavesTo || leaving.current) return;
    leaving.current = true;
    window.location.replace(leavesTo);
  }, [leavesTo]);

  // A page this space doesn't serve: the app's first page, inside the app.
  useEffect(() => {
    if (verdict === "elsewhere") router.replace(HOME_PATH);
  }, [verdict, router]);

  if (verdict === "open" || drawKept) {
    return (
      <GateOpenProvider value={verdict === "open"}>{children}</GateOpenProvider>
    );
  }
  if (verdict === "terms") return <TermsPage />;
  if (verdict === "no-access") {
    return (
      <NoAccessPage
        checking={permissions.isFetching}
        onCheckAgain={() => void permissions.refetch()}
      />
    );
  }
  if (verdict === "welcome-back") return <WelcomeBackPage />;
  if (verdict === "choose-chapter") {
    return <ChooseChapterPage memberships={memberships ?? []} />;
  }
  if (verdict === "failed") {
    const failed = [chapters, legal, permissions].filter(
      (read) => read.isError,
    );
    return (
      <GateFrame label={APP_GATE_WORDS.failedLabel}>
        <ErrorCard
          title={APP_GATE_WORDS.failedTitle}
          error={failed[0]?.error}
          retrying={failed.some((read) => read.isFetching)}
          onRetry={() => {
            for (const read of failed) void read.refetch();
          }}
        />
      </GateFrame>
    );
  }
  // Leaving for a page outside the shell: nothing of the app is drawn.
  if (leavesTo) return null;
  // Holding, or on the way to the app's first page: the app's empty frame,
  // which holds nothing about the account. The server renders it, so it is
  // on screen before any code has run.
  return <AppFrame />;
}
