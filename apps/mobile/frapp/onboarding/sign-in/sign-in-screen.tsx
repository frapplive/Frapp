import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { maskEmail, SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { OAUTH_MEMBERSHIP_HINT } from "@repo/hooks/auth-error-copy";
import { INVITE_PASTE_COPY, pastedInviteToken } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { useRememberedInviteToken } from "@/lib/onboarding/invite-token";
import { color, radius, space, text } from "../../theme";
import { Button } from "../../ui/button";
import { House } from "../house";
import { JoinFrame, JoinHeading, PanelLine } from "../join/join-frame";
import { joinFlowPath } from "../join/join-paths";
import { OtherLinkForm } from "../join/other-link-form";
import { SignInWays, type SignInStage } from "../join/sign-in-ways";

/** Shown when this build has no Supabase keys, as today's sign-in says it. */
const NOT_CONFIGURED =
  "EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY are not set for this build, so sign-in is unavailable.";

/**
 * Sign-in in the new Frapp on the phone (Cutover 4.6, #6564; `M-Phone` 1,
 * `N-PhoneStates` 1): web's `sign-in-page.tsx`. On a new phone Frapp doesn't
 * know the chapter yet, so the screen is Frapp's gold: the house is the
 * dashed gold outline. Sign-in comes first in the panel (Paul's 4:55 PM
 * pick); Joining a chapter? Paste sits above it. The old phone's code
 * (`M-Phone`'s Use your old phone, `N-PhoneStates` 2 and 3) waits on #6565
 * and is not drawn.
 *
 * Today's sign-in's jobs, kept: an invite remembered from a paste or a
 * sign-in the app was closed in opens its house, which signs in and joins
 * in one tap (#5625), except on today's invite card's own "Have a
 * password?" (`password=1`), which opens the password form here; a failed
 * Google or Apple return's reason (`callbackError`); and a signed-in session hands the
 * next hop to the auth gate, never straight to the tabs (#957).
 */
export function SignInScreen() {
  const { status, callbackError, isConfigured } = useAuthSession();
  const { password } = useLocalSearchParams<{ password?: string }>();
  const remembered = useRememberedInviteToken();
  const [stage, setStage] = useState<SignInStage>({ kind: "ways" });

  // The auth gate owns the next hop (join, welcome, Terms or the app).
  if (status === "authenticated") return null;
  if (
    remembered !== null &&
    password !== "1" &&
    status === "unauthenticated"
  ) {
    return <Redirect href={joinFlowPath(remembered)} />;
  }

  const code = stage.kind === "code" ? stage : null;
  const title = code
    ? code.confirm
      ? SIGN_IN_WORDS.confirmTitle
      : SIGN_IN_WORDS.codeTitle
    : SIGN_IN_WORDS.title.phone;
  const line = code
    ? code.confirm
      ? SIGN_IN_WORDS.confirmLine(maskEmail(code.email))
      : SIGN_IN_WORDS.codeLine(maskEmail(code.email))
    : null;

  return (
    <JoinFrame
      label={title}
      heading={
        <JoinHeading
          gold
          eyebrow={SIGN_IN_WORDS.eyebrow}
          title={title}
          line={line}
        />
      }
      house={(width) => (
        <View style={[styles.under, { width }]}>
          <View style={styles.house}>
            <House state="outline" width={width} />
          </View>
          {stage.kind === "ways" ? <PasteRow /> : null}
        </View>
      )}
      panel={
        <>
          {callbackError ? (
            <PanelLine tone="bad">{callbackError}</PanelLine>
          ) : null}
          {isConfigured ? null : (
            <PanelLine tone="bad">{NOT_CONFIGURED}</PanelLine>
          )}
          <SignInWays
            returning
            startWith={password === "1" ? "password" : undefined}
            screen="/sign-in"
            disabled={!isConfigured}
            onStart={() => undefined}
            onStage={setStage}
          />
          {/* Kept from today's sign-in: the App Review notes rely on it
              (`OAUTH_MEMBERSHIP_HINT`, store/README.md). */}
          {stage.kind === "ways" ? (
            <PanelLine tone="faint">{OAUTH_MEMBERSHIP_HINT}</PanelLine>
          ) : null}
        </>
      }
    />
  );
}

/**
 * Joining a chapter? Paste (`M-Phone` 1): the invite Get Frapp copied on
 * web's `/join` (#5626) is one tap away before any account. The tap reads
 * the clipboard, as today's strip does off iOS's system button; an invite
 * opens its house, which signs in and joins in one tap. Anything else opens
 * the field to paste into, saying what the clipboard held.
 */
export function PasteRow() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function paste() {
    let copied: string | null = null;
    try {
      copied = await Clipboard.getStringAsync();
    } catch {
      copied = null;
    }
    const token = pastedInviteToken(copied);
    if (token) {
      router.push(joinFlowPath(token));
      return;
    }
    setMessage(
      copied?.trim() ? INVITE_PASTE_COPY.notInvite : INVITE_PASTE_COPY.empty,
    );
    setOpen(true);
  }

  if (open) {
    return (
      <View style={styles.pasteOpen}>
        {message ? <PanelLine>{message}</PanelLine> : null}
        <OtherLinkForm autoFocus />
      </View>
    );
  }
  return (
    <View style={styles.pasteRow}>
      <Text style={styles.pasteWords}>{SIGN_IN_WORDS.joining}</Text>
      <Button
        size="base"
        label={SIGN_IN_WORDS.paste}
        onPress={() => void paste()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  under: { gap: space[6] },
  house: { alignItems: "center" },
  pasteOpen: { gap: space[3] },
  pasteRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[3],
    paddingLeft: space[4],
    paddingRight: space[1],
    paddingVertical: space[1],
    borderRadius: radius.group,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: color.line,
  },
  pasteWords: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
});
