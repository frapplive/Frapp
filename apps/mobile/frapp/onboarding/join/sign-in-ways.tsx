import { useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import type { RecordInviteStep } from "@repo/hooks";
import {
  cooldownCopy,
  describeEmailCodeError,
  describeEmailSendError,
  EMAIL_CODE_COPY,
  EMAIL_CODE_LENGTH,
  emailCooldownSeconds,
} from "@repo/hooks/auth-error-copy";
import { JOIN_WORDS } from "@repo/validation";
import {
  describeOAuthKickoffError,
  signInProviderLayout,
  type OAuthProvider,
} from "@/lib/auth-providers";
import { useAuthSession } from "@/lib/auth-session";
import { PRIVACY_LINK, TERMS_LINK } from "@/lib/more/legal";
import { color, space, text } from "../../theme";
import { Button } from "../../ui/button";
import { Field, TextField } from "../../ui/field";
import { PanelLine } from "./join-frame";

/** The screen a failure report names. */
const SCREEN = "/x/join";

const PROVIDER_WORDS: Record<OAuthProvider, string> = {
  apple: JOIN_WORDS.apple,
  google: JOIN_WORDS.google,
};

/**
 * The ways in under the invite on the phone (`M-Join` 1): Continue with
 * Apple, Continue with Google, Email me a code, and the Terms line. Web's
 * `sign-in-ways.tsx`, word for word. One tap is the sign-in and the join
 * together: `onStart` marks what the visitor started before the sign-in
 * leaves the screen, and the session coming back carries the flow on.
 *
 * Apple first on iOS (App Store Guideline 4.8). Off iOS Apple is only a
 * browser page, so Android offers Google and the email code, as today's
 * sign-in does (`signInProviderLayout`). Full width, as the boards draw a
 * single-column sign-in: the one exception to sized buttons.
 */
export function SignInWays({
  onStart,
  record,
  disabled = false,
}: {
  /** A way in was tapped: the flow notes it, so its return carries on. */
  onStart: () => void;
  record?: RecordInviteStep;
  disabled?: boolean;
}) {
  const { signInWithOAuthProvider } = useAuthSession();
  const [pending, setPending] = useState<OAuthProvider | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const layout = signInProviderLayout(Platform.OS);
  const providers = [layout.primary, layout.secondary].filter(
    (provider): provider is OAuthProvider => provider !== null,
  );

  async function start(provider: OAuthProvider) {
    if (pending) return;
    setPending(provider);
    setError(null);
    onStart();
    record?.({ step: "sign-in-started", method: provider });
    try {
      await signInWithOAuthProvider(provider);
      // Signed in, or the provider's page was closed: the session decides.
    } catch (caught) {
      // Already reported by `signInWithOAuthProvider` (#3832).
      setError(describeOAuthKickoffError(caught));
    } finally {
      setPending(null);
    }
  }

  if (emailOpen) {
    return (
      <EmailCode
        onSending={onStart}
        record={record}
        onBack={() => setEmailOpen(false)}
        disabled={disabled}
      />
    );
  }

  const held = disabled || pending !== null;
  return (
    <>
      {providers.map((provider, index) => (
        <Button
          key={provider}
          wide
          variant={index === 0 ? "main" : "quiet"}
          label={PROVIDER_WORDS[provider]}
          pending={held}
          onPress={() => void start(provider)}
        />
      ))}
      <Button
        wide
        variant="quiet"
        label={JOIN_WORDS.email}
        pending={held}
        onPress={() => {
          setError(null);
          record?.({ step: "sign-in-started", method: "email" });
          setEmailOpen(true);
        }}
      />
      {error ? <PanelLine tone="bad">{error}</PanelLine> : null}
      <TermsLine />
    </>
  );
}

/**
 * The Terms line under the buttons (`JOIN_WORDS.terms`, as on web), with the
 * two documents a press away: a press above it agrees to them
 * (`joinRedeemBody`).
 */
export function TermsLine() {
  return (
    <Text style={styles.terms}>
      {JOIN_WORDS.terms.lead}
      <Text
        accessibilityRole="link"
        style={styles.link}
        onPress={() => void WebBrowser.openBrowserAsync(TERMS_LINK.url)}
      >
        {JOIN_WORDS.terms.terms}
      </Text>
      {JOIN_WORDS.terms.middle}
      <Text
        accessibilityRole="link"
        style={styles.link}
        onPress={() => void WebBrowser.openBrowserAsync(PRIVACY_LINK.url)}
      >
        {JOIN_WORDS.terms.privacy}
      </Text>
      {JOIN_WORDS.terms.tail}
    </Text>
  );
}

/**
 * Email me a code, in place of the buttons: the address, then the six digits
 * from the email typed right here, so nobody leaves the screen. iOS offers
 * the code from Mail above the keyboard (`oneTimeCode`). A new address gets
 * an account on its first code.
 */
function EmailCode({
  onSending,
  record,
  onBack,
  disabled,
}: {
  onSending: () => void;
  record?: RecordInviteStep;
  onBack: () => void;
  disabled: boolean;
}) {
  const { sendEmailCode, verifyEmailCode } = useAuthSession();
  const [stage, setStage] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function send() {
    const address = email.trim().toLowerCase();
    if (!address.includes("@")) {
      setError(EMAIL_CODE_COPY.invalidEmail);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSending();
      await sendEmailCode({ email: address, screen: SCREEN });
      record?.({ step: "email-code-sent" });
      setNotice(null);
      setStage("code");
    } catch (caught) {
      const wait = emailCooldownSeconds(caught);
      if (wait !== undefined) {
        // One went out under a minute ago; its code still works.
        setNotice(cooldownCopy(wait));
        setStage("code");
        return;
      }
      setError(describeEmailSendError(caught));
    } finally {
      setBusy(false);
    }
  }

  async function verify(value: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await verifyEmailCode({
        email: email.trim().toLowerCase(),
        code: value,
        screen: SCREEN,
      });
      record?.({ step: "email-code-verified" });
    } catch (caught) {
      const { message, wrongCode } = describeEmailCodeError(caught);
      setError(message);
      if (wrongCode) setCode("");
    } finally {
      setBusy(false);
    }
  }

  if (stage === "email") {
    return (
      <View style={styles.form}>
        <Field label={JOIN_WORDS.emailLabel} error={error}>
          <TextField
            value={email}
            autoFocus
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="send"
            disabled={disabled || busy}
            onChangeText={(next) => {
              setEmail(next);
              setError(null);
            }}
            onSubmitEditing={() => void send()}
          />
        </Field>
        <Button
          wide
          variant="main"
          label={EMAIL_CODE_COPY.sendLabel}
          pending={busy}
          onPress={() => void send()}
        />
        <Button
          wide
          variant="quiet"
          label={JOIN_WORDS.back}
          pending={busy}
          onPress={onBack}
        />
      </View>
    );
  }

  return (
    <View style={styles.form}>
      <PanelLine>{notice ?? EMAIL_CODE_COPY.sent(email.trim())}</PanelLine>
      <Field label={EMAIL_CODE_COPY.codeLabel} error={error}>
        <TextField
          value={code}
          autoFocus
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={EMAIL_CODE_LENGTH}
          disabled={disabled || busy}
          onChangeText={(typed) => {
            const next = typed.replace(/\D/g, "").slice(0, EMAIL_CODE_LENGTH);
            setCode(next);
            setError(null);
            // Six digits typed, pasted or filled go at once.
            if (next.length === EMAIL_CODE_LENGTH) void verify(next);
          }}
        />
      </Field>
      <Button
        wide
        variant="quiet"
        label={EMAIL_CODE_COPY.differentEmail}
        pending={busy}
        onPress={() => {
          setStage("email");
          setCode("");
          setError(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[3] },
  terms: { ...text("caption"), color: color.textFaint, textAlign: "center" },
  link: { color: color.textMuted, textDecorationLine: "underline" },
});
