import { type ReactNode, useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import {
  isUnderRoute,
  resolveAppGate,
  useCurrentChapter,
  useLegalAcceptance,
  useListChapters,
  useMyPermissions,
  type AppGateVerdict,
} from "@repo/hooks";
import {
  APP_GATE_WORDS,
  NO_ACCESS_WORDS,
  PREVIEW_WORDS,
  SHELL_WORDS,
  isTenantKind,
} from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { CHAPTER_ONLY_PATHS, HOME_PATH } from "../shell/places";
import { LoadingScreen } from "../shell/loading-screen";
import { useLeavePreview } from "../shell/use-leave-preview";
import { size, space } from "../theme";
import { Button } from "../ui/button";
import { ErrorCard } from "../ui/states";
import { GateFrame } from "./gate-frame";

/**
 * Where today's app takes an account the new tree will not show a page to.
 * Joining, the Terms prompt, choosing a chapter and the welcome are
 * onboarding's screens (Stage 4, #6440) and the phone has each of them, so
 * the gate hands the account over and draws none of its own, as web's does.
 */
const LEAVES_TO: Partial<Record<AppGateVerdict, string>> = {
  "no-chapter": "/join",
  terms: "/terms",
  "choose-chapter": "/chapter-picker",
  welcome: "/welcome",
};

/**
 * The new Frapp's gate on the phone (#6447): no screen under it draws until
 * the account is known to be in a chapter, to have agreed to the current
 * Terms, to hold a role that grants something, and to have finished
 * joining. The rule is `resolveAppGate` in `@repo/hooks`, the one web's
 * gate reads, and the children mount only on `open`.
 *
 * Today's phone asks three of these from its root
 * (`useOnboardingRedirect`), draws the screen first and redirects once a
 * read answers, and lets a failed read through. That hook still runs over
 * every route and sends the same accounts to the same screens; this gate is
 * what keeps a new screen from drawing in the meantime.
 *
 * No access is the one answer the phone had nowhere to send: today's phone
 * has no such page, and a member whose roles grant nothing gets tabs full of
 * refusals. So the gate draws it: what is true, one way to look again (a
 * role may have been given since), and Sign out. Onboarding's stage redraws
 * it with the rest.
 */
export function AppGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { chapterId, isChapterResolving, signOut } = useAuthSession();
  const chapters = useListChapters();
  const legal = useLegalAcceptance();
  const permissions = useMyPermissions();
  const current = useCurrentChapter();

  const kind = current.data
    ? isTenantKind((current.data as { kind?: unknown }).kind)
      ? (current.data as { kind: "chapter" | "council" }).kind
      : "chapter"
    : undefined;

  const verdict = resolveAppGate({
    memberships: {
      data: Array.isArray(chapters.data) ? chapters.data : undefined,
      failed: chapters.isError,
    },
    activeChapterId: chapterId,
    chapterSettling: isChapterResolving,
    legal: { data: legal.data, failed: legal.isError },
    permissions: {
      data: Array.isArray(permissions.data?.permissions)
        ? (permissions.data.permissions as string[])
        : undefined,
      failed: permissions.isError,
    },
    // A council's space has no Calendar, Resources or Recruitment: each
    // reads a chapter route that refuses a council.
    outsideSpace:
      kind === "council" &&
      CHAPTER_ONLY_PATHS.some((route) => isUnderRoute(pathname, route)),
  });

  const leavesTo = LEAVES_TO[verdict];
  const leaving = useRef(false);
  useEffect(() => {
    if (!leavesTo || leaving.current) return;
    leaving.current = true;
    router.replace(leavesTo);
  }, [leavesTo, router]);

  useEffect(() => {
    if (verdict === "elsewhere") router.dismissTo(HOME_PATH);
  }, [verdict, router]);

  if (verdict === "open") return children;
  if (verdict === "failed") {
    const failed = [chapters, legal, permissions].filter(
      (read) => read.isError,
    );
    return (
      <GateFrame>
        <ErrorCard
          title={APP_GATE_WORDS.failedTitle}
          error={failed[0]?.error}
          retrying={failed.some((read) => read.isFetching)}
          onRetry={() => {
            for (const read of failed) void read.refetch();
          }}
        />
        <View style={styles.out}>
          <LeavePreview />
        </View>
      </GateFrame>
    );
  }
  if (verdict === "no-access") {
    return (
      <GateFrame>
        <ErrorCard
          title={NO_ACCESS_WORDS.title}
          body={NO_ACCESS_WORDS.line}
          retryLabel={NO_ACCESS_WORDS.again}
          retrying={permissions.isFetching}
          onRetry={() => void permissions.refetch()}
        />
        <View style={styles.out}>
          <Button
            variant="quiet"
            label={SHELL_WORDS.signOut}
            onPress={() => void signOut()}
          />
          <LeavePreview />
        </View>
      </GateFrame>
    );
  }
  // Holding: the still shape of a screen (3H, #7693).
  if (verdict === "hold") return <LoadingScreen />;
  // On the way to one of today's screens: nothing of the app.
  return <GateFrame>{null}</GateFrame>;
}

/**
 * The preview's way out, on the pages the gate stops at. The Profile tab's
 * menu carries it for everyone the gate lets through; an account stopped
 * here can't reach that menu, and the launch jump would bring them back to
 * this page every time. It goes with the preview switch at the flip.
 */
function LeavePreview() {
  const { leave, leaving } = useLeavePreview();
  return (
    <Button
      variant="quiet"
      label={PREVIEW_WORDS.leave}
      pending={leaving}
      onPress={leave}
    />
  );
}

const styles = StyleSheet.create({
  out: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
});
