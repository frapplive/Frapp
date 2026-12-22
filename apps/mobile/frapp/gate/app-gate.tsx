import { type ReactNode, useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { useGlobalSearchParams, usePathname, useRouter } from "expo-router";
import {
  isUnderRoute,
  NAME_ONLY_PARAM,
  NAME_ONLY_VALUE,
  resolveAppGate,
  useCurrentChapter,
  useCurrentUser,
  useLegalAcceptance,
  useListChapters,
  useMyPermissions,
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
  NO_ACCESS_WORDS,
  SHELL_WORDS,
  isTenantKind,
  owesRealName,
} from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useKeptCopy } from "@/lib/launch/kept-shell-provider";
import {
  CHOOSE_CHAPTER_PATH,
  JOIN_FLOW_PATH,
  WELCOME_FLOW_PATH,
} from "../onboarding/join/join-paths";
import { useWelcomeBackGate } from "../onboarding/welcome-back/use-welcome-back-gate";
import { welcomeBackHref } from "../onboarding/welcome-back/welcome-back-return";
import {
  CHAPTER_ONLY_PATHS,
  COUNCIL_ONLY_PATHS,
  HOME_PATH,
} from "../shell/places";
import { LoadingScreen } from "../shell/loading-screen";
import { size, space } from "../theme";
import { Button } from "../ui/button";
import { ErrorCard } from "../ui/states";
import { GateFrame } from "./gate-frame";
import { useRolePreview } from "@/lib/role-preview-store";

/**
 * Where an account the new tree will not show a page to is taken. Joining
 * and the welcome are the new Frapp's own since Cutover 4.2 (#6560),
 * choosing a chapter since 4.4 (#6562), and Welcome back since 4.6
 * (#6564), outside this gate (`onboarding/join/`,
 * `gate/choose-chapter-screen.tsx`, `onboarding/welcome-back/`). The Terms
 * prompt leaves to today's `/terms`, whose layout hands the new look on to
 * `/terms` (`gate/terms-screen.tsx`, 4.6). The gate draws none of them.
 */
const LEAVES_TO: Partial<Record<AppGateVerdict, string>> = {
  "no-chapter": JOIN_FLOW_PATH,
  terms: "/terms",
  "choose-chapter": CHOOSE_CHAPTER_PATH,
  welcome: WELCOME_FLOW_PATH,
  "real-name": `${WELCOME_FLOW_PATH}?${NAME_ONLY_PARAM}=${NAME_ONLY_VALUE}`,
};

/**
 * The new Frapp's gate on the phone (#6447): no screen under it draws until
 * the account is known to be in a chapter, to have agreed to the current
 * Terms, to hold a role that grants something, and to have finished
 * joining. The rule is `resolveAppGate` in `@repo/hooks`, the one web's
 * gate reads.
 *
 * A member this phone opened the app for before gets their own app at once,
 * drawn from what it kept (#8691; Paul, 2026-12-22), as web's gate does and
 * by the same hook (`useKeptGate`): it shows only what they already saw
 * here, nothing new loads until the check passes, and a member who has lost
 * the chapter has the copy deleted. Which screens have a kept copy is asked
 * per screen (`UntilChecked`).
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
  const params = useGlobalSearchParams();
  const router = useRouter();
  const { chapterId, isChapterResolving, signOut } = useAuthSession();
  const chapters = useListChapters();
  const legal = useLegalAcceptance();
  const permissions = useMyPermissions();
  const current = useCurrentChapter();
  const me = useCurrentUser();
  // An officer viewing as a role that holds nothing is looking, not locked
  // out (web's gate passes the same).
  const previewingRole = useRolePreview() !== null;

  // Welcome back (Cutover 4.6, #6564), for the chapter being opened.
  const welcomeBack = useWelcomeBackGate(
    (Array.isArray(chapters.data) ? chapters.data : []).find(
      (row) => row.chapter_id === chapterId,
    )?.chapter?.created_at,
  );

  const kind = current.data
    ? isTenantKind((current.data as { kind?: unknown }).kind)
      ? (current.data as { kind: "chapter" | "council" }).kind
      : "chapter"
    : undefined;

  // A council's space has no Calendar, Resources or Recruitment: each
  // reads a chapter route that refuses a council. A chapter's has no
  // council Chapters.
  const outsideFor = (space: unknown) =>
    (space === "council" &&
      CHAPTER_ONLY_PATHS.some((route) => isUnderRoute(pathname, route))) ||
    (space === "chapter" &&
      COUNCIL_ONLY_PATHS.some((route) => isUnderRoute(pathname, route)));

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
    outsideSpace: outsideFor(kind),
    previewingRole,
    welcomeBack,
    realNameOwed: {
      data: me.data === undefined ? undefined : owesRealName(me.data),
      failed: me.isError,
    },
  });

  const kept = useKeptShell();
  const copy = useKeptCopy();
  const drawKept = useKeptGate({
    verdict,
    mayDraw:
      kept?.open === true &&
      !previewingRole &&
      !outsideFor(kind ?? kept.chapter?.kind),
    lost: lostTheChapter({
      verdict,
      memberships: Array.isArray(chapters.data) ? chapters.data : undefined,
      activeChapterId: chapterId,
      permissionsError: permissions.error,
    }),
    forget: copy.forget,
  });
  // Whether the next launch may draw from the kept copy: the answer this one
  // got. A check that failed or is still out leaves the last one.
  const settled = !["hold", "failed", "elsewhere"].includes(verdict);
  useEffect(() => {
    if (settled && !previewingRole) copy.keepOpen(verdict === "open");
  }, [settled, previewingRole, verdict, copy]);

  // Welcome back carries the route asked for, so Continue finishes there
  // (`welcome-back-return.ts`).
  const leavesTo =
    verdict === "welcome-back"
      ? welcomeBackHref(pathname, params)
      : LEAVES_TO[verdict];
  const leaving = useRef(false);
  useEffect(() => {
    if (!leavesTo || leaving.current) return;
    leaving.current = true;
    router.replace(leavesTo);
  }, [leavesTo, router]);

  useEffect(() => {
    if (verdict === "elsewhere") router.dismissTo(HOME_PATH);
  }, [verdict, router]);

  if (verdict === "open" || drawKept) {
    return (
      <GateOpenProvider value={verdict === "open"}>{children}</GateOpenProvider>
    );
  }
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
        </View>
      </GateFrame>
    );
  }
  // Holding: the still shape of a screen (3H, #7693).
  if (verdict === "hold") return <LoadingScreen />;
  // On the way to one of today's screens: nothing of the app.
  return <GateFrame>{null}</GateFrame>;
}

const styles = StyleSheet.create({
  out: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
});
