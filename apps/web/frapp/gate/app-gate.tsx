"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  isOutsideSpace,
  isUnderRoute,
  resolveAppGate,
  useAccessibleChapters,
  useCurrentChapter,
  useLegalAcceptance,
  useMyPermissions,
  type AppGateVerdict,
} from "@repo/hooks";
import { APP_GATE_WORDS, isTenantKind } from "@repo/validation";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { useRolePreviewStore } from "@/lib/stores/role-preview-store";
import { realPathFor } from "../preview.js";
import {
  COUNCIL_ONLY_ROUTES,
  COUNCIL_ROUTES,
  HOME_PATH,
  JOIN_PATH,
  NO_ACCESS_PATH,
  WELCOME_PATH,
  WELCOME_QUIET_ROUTES,
} from "../routes";
import { WelcomeBackPage } from "../onboarding/welcome-back/welcome-back-page";
import { useWelcomeBackGate } from "../onboarding/welcome-back/use-welcome-back-gate";
import { ErrorCard } from "../ui/states";
import { ChooseChapterPage } from "./choose-chapter-page";
import { GateFrame } from "./gate-frame";
import { TermsPage } from "./terms-page";

/**
 * Where the current app takes an account the new tree will not show a page
 * to. Joining, the welcome and the no-access page are onboarding's screens
 * (Stage 4, #6440), so the gate hands the account to the ones that exist,
 * as the current shell's gates do, and draws none of its own.
 */
const LEAVES_TO: Partial<Record<AppGateVerdict, string>> = {
  "no-chapter": JOIN_PATH,
  "no-access": NO_ACCESS_PATH,
  welcome: WELCOME_PATH,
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
 * until every read has answered, and the children mount only on `open`.
 * The API applies its own permissions either way; this is what a browser
 * shows.
 */
export function AppGate({ children }: { children: ReactNode }) {
  const pathname = realPathFor(usePathname());
  const router = useRouter();
  const activeChapterId = useChapterStore((s) => s.activeChapterId);
  const storeRead = useChapterStore((s) => s.hasHydrated);
  const previewingRole = useRolePreviewStore((s) => s.preview !== null);
  const chapters = useAccessibleChapters();
  const legal = useLegalAcceptance();
  const permissions = useMyPermissions();
  const current = useCurrentChapter();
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
    outsideSpace: isOutsideSpace({
      kind,
      pathname,
      councilRoutes: COUNCIL_ROUTES,
      councilOnlyRoutes: COUNCIL_ONLY_ROUTES,
    }),
    welcomeBack,
  });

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

  if (verdict === "open") return children;
  if (verdict === "terms") return <TermsPage />;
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
  // Holding, leaving, or being sent to the app's first page: nothing of the
  // app is drawn.
  return null;
}
