import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Redirect, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  SIGN_IN_WORDS,
  signInStepWords,
  type SignInStage,
} from "@repo/hooks/sign-in";
import { useAuthSession } from "@/lib/auth-session";
import { useRememberedInviteToken } from "@/lib/onboarding/invite-token";
import { color, size, space } from "../../theme";
import { useFailureToast } from "../../ui/failure-toast";
import { Wash } from "../../ui/wash";
import { PanelLine } from "../join/join-frame";
import { joinFlowPath } from "../join/join-paths";
import { SignInWays, type SignInStep } from "../join/sign-in-ways";
import { FrappLockup, OnboardingFrame } from "../onboarding-frame";
import { ChapterInUse } from "./chapter-in-use";

/** Shown when this build has no Supabase keys, as today's sign-in says it. */
const NOT_CONFIGURED =
  "EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY are not set for this build, so sign-in is unavailable.";

/**
 * Sign-in on the phone (Cutover 4.6, #6564; redrawn in #8311): web's
 * `sign-in-page.tsx`. The first screen anyone sees is Frapp's name over a
 * chapter using it (`ChapterInUse`), then the ways in and the Terms line,
 * with no slogan. It replaced a house whose lights came on (Paul,
 * 2026-12-19: "A lazy looking shitty house", "No branding. Nothing
 * special"; then "We could show frapp in use").
 *
 * Continue with email takes the screen: the address is a step of its own,
 * then its code, each with the field at the top, the keyboard open, one
 * button riding it and a way back in the bar (`OnboardingFrame`). The ways
 * in (`SignInWays`) keep one place in the tree through all of it, so what
 * was typed is never lost to a step changing.
 *
 * Today's sign-in's jobs, kept: an invite remembered from a paste or a
 * sign-in the app was closed in opens its house, which signs in and joins
 * in one tap (#5625), except on today's invite card's own "Have a
 * password?" (`password=1`), which opens the password step here; a failed
 * Google or Apple return's reason (`callbackError`); and a signed-in session
 * hands the next hop to the auth gate, never straight to the tabs (#957).
 */
export function SignInScreen() {
  const { status, callbackError, isConfigured } = useAuthSession();
  const { password } = useLocalSearchParams<{ password?: string }>();
  const remembered = useRememberedInviteToken();
  const insets = useSafeAreaInsets();
  const [stage, setStage] = useState<SignInStage>(
    password === "1" ? { kind: "password" } : { kind: "ways" },
  );

  // A Google or Apple return that couldn't become a session.
  useFailureToast(callbackError, { track: "sign-in-screen: return failed" });

  // The auth gate owns the next hop (join, welcome, Terms or the app).
  if (status === "authenticated") return null;
  if (
    remembered !== null &&
    password !== "1" &&
    status === "unauthenticated"
  ) {
    return <Redirect href={joinFlowPath(remembered)} />;
  }

  const first = stage.kind === "ways";
  return (
    <View
      style={styles.screen}
      accessibilityLabel={first ? SIGN_IN_WORDS.label : undefined}
    >
      {first ? <Wash /> : null}
      {first ? (
        <View style={[styles.top, { paddingTop: insets.top + space[6] }]}>
          <FrappLockup large />
        </View>
      ) : null}
      {first ? <ChapterInUse /> : null}
      <View
        style={
          first
            ? [styles.ways, { paddingBottom: insets.bottom + space[3] }]
            : styles.fill
        }
      >
        {first && !isConfigured ? (
          <PanelLine tone="bad">{NOT_CONFIGURED}</PanelLine>
        ) : null}
        <SignInWays
          returning
          startWith={password === "1" ? "password" : undefined}
          screen="/sign-in"
          disabled={!isConfigured}
          onStart={() => undefined}
          onStage={setStage}
          step={drawStep}
        />
      </View>
    </View>
  );
}

/** A step that asks something, as a screen of its own. */
function drawStep({ stage, body, action, onBack, busy }: SignInStep) {
  const { title, line } = signInStepWords(stage);
  return (
    <OnboardingFrame
      label={title}
      title={title}
      line={line}
      // A send or a check in flight finishes first, as Android's back waits.
      onBack={() => {
        if (!busy) onBack();
      }}
      pinned={<View style={styles.step}>{body}</View>}
      foot={action}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ground },
  fill: { flex: 1 },
  top: { alignItems: "center", paddingBottom: space[6] },
  ways: {
    gap: space[2.5],
    paddingTop: space[4],
    paddingHorizontal: size.screenInset,
  },
  step: { gap: space[3] },
});
