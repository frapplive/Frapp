import { type ReactNode, useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { usePathname, useRouter } from "expo-router";
import {
  NAME_ONLY_PARAM,
  NAME_ONLY_VALUE,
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
  OFFLINE_COPY,
  SHELL_WORDS,
} from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { confirmDropUploads } from "@/lib/backwork/session";
import { useKeptCopy } from "@/lib/launch/kept-shell-provider";
import { HOME_PATH } from "../shell/places";
import { LoadingScreen } from "../shell/loading-screen";
import {
  CHOOSE_CHAPTER_PATH,
  JOIN_FLOW_PATH,
  TERMS_FLOW_PATH,
  WELCOME_FLOW_PATH,
} from "../start/paths";
import { size, space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { dismissToast, errorToast } from "@repo/ui/phone/toast";
import { GateFrame } from "./gate-frame";
import { isOutsideSpace, useAppVerdict } from "./use-app-verdict";

/**
 * Where an account the app will not show a page to is taken: the screens
 * before it, over one house (`frapp/start/`). The gate draws none of them.
 */
const LEAVES_TO: Partial<Record<AppGateVerdict, string>> = {
  "no-chapter": JOIN_FLOW_PATH,
  terms: TERMS_FLOW_PATH,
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
  const router = useRouter();
  const {
    verdict,
    chapters,
    legal,
    permissions,
    me,
    chapterId,
    memberships,
    previewingRole,
    kind,
  } = useAppVerdict(pathname);
  const { signOut } = useAuthSession();

  const kept = useKeptShell();
  const copy = useKeptCopy();
  const {
    drawn: drawKept,
    failure,
    tryAgain,
    trying,
  } = useKeptGate({
    verdict,
    mayDraw:
      kept?.open === true &&
      !isOutsideSpace(pathname, kind ?? kept.chapter?.kind),
    previewingRole,
    lost: lostTheChapter({
      verdict,
      memberships,
      activeChapterId: chapterId,
      permissionsError: permissions.error,
    }),
    copy,
    reads: [chapters, legal, permissions, me],
    toasts: { errorToast, dismissToast },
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

  if (verdict === "open" || drawKept) {
    return (
      <GateOpenProvider value={verdict === "open"}>{children}</GateOpenProvider>
    );
  }
  // It stays while the check is asked again: the still shape of a screen in
  // between would come and go with every try.
  if (failure) {
    return (
      <GateFrame>
        <ErrorCard
          title={APP_GATE_WORDS.failedTitle}
          body={failure.offline ? OFFLINE_COPY : undefined}
          error={failure.error}
          retrying={trying}
          onRetry={tryAgain}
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
            onPress={async () => {
              if (await confirmDropUploads("sign-out")) await signOut();
            }}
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
