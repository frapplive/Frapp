import { useEffect, useRef, useState } from "react";
import {
  BackHandler,
  Platform,
  StyleSheet,
  Text,
  type TextInput,
  View,
} from "react-native";
import * as WebBrowser from "expo-web-browser";
import type { RecordInviteStep } from "@repo/hooks";
import {
  cooldownCopy,
  describeEmailCodeError,
  describeEmailSendError,
  describePasswordSignInError,
  EMAIL_CODE_COPY,
  EMAIL_CODE_LENGTH,
  EMAIL_RESEND_COOLDOWN_SECONDS,
  emailCooldownSeconds,
  isEmailNotConfirmed,
  SIGN_IN_FAILED,
} from "@repo/hooks/auth-error-copy";
import {
  maskEmail,
  SIGN_IN_WORDS,
  useSendAgainCountdown,
} from "@repo/hooks/sign-in";
import { JOIN_WORDS, toastLine } from "@repo/validation";
import {
  describeOAuthKickoffError,
  signInProviderLayout,
  type OAuthProvider,
} from "@/lib/auth-providers";
import { useAuthSession } from "@/lib/auth-session";
import { PRIVACY_LINK, TERMS_LINK } from "@/lib/more/legal";
import { color, space, text } from "../../theme";
import { Button } from "../../ui/button";
import { CodeBoxes } from "../../ui/code-boxes";
import { type ActionFailure, useFailureToast } from "../../ui/failure-toast";
import { Field, TextField } from "../../ui/field";
import { errorToast, clearFailure } from "../../ui/toast";
import { PanelLine } from "./join-frame";
import { canTryAgain } from "@repo/hooks/error-copy";
import { useFieldFailure } from "@repo/hooks/use-failure-line";

/** Apple or Google didn't open, until another try or another way in. */
const PROVIDER_FAILED = "sign-in-ways: provider failed";

/** The screen a failure report names, by default. */
const SCREEN = "/join";

const PROVIDER_WORDS: Record<OAuthProvider, string> = {
  apple: JOIN_WORDS.apple,
  google: JOIN_WORDS.google,
};

/**
 * Where the ways in stand (web's `SignInStage`): the buttons, an address
 * being typed (for a code or with a password), or the code that went to it.
 */
export type SignInStage =
  | { kind: "ways" }
  | { kind: "email" }
  | { kind: "password" }
  | { kind: "code"; email: string; confirm: boolean };

/**
 * The ways in on the phone (`M-Join` 1, `M-Phone` 1): Continue with Apple,
 * Continue with Google, Email me a code, and the Terms line. Web's
 * `sign-in-ways.tsx`, word for word. Under an invite one tap is the sign-in
 * and the join together: `onStart` marks what the visitor started before
 * the sign-in leaves the screen, and the session coming back carries the
 * flow on.
 *
 * Apple first on iOS (App Store Guideline 4.8). Off iOS Apple is only a
 * browser page, so Android offers Google and the email code, as today's
 * sign-in does (`signInProviderLayout`). A member signing back in
 * (`returning`, Cutover 4.6, #6564) also finds Apple behind Other ways to
 * sign in there, for an account made on an iPhone, and today's password
 * accounts behind a quiet "Have a password?". Full width, as the boards
 * draw a single-column sign-in: the one exception to sized buttons.
 */
export function SignInWays({
  onStart,
  record,
  disabled = false,
  returning = false,
  startWith,
  screen = SCREEN,
  onStage,
}: {
  /** A way in was tapped: the flow notes it, so its return carries on. */
  onStart: () => void;
  record?: RecordInviteStep;
  disabled?: boolean;
  /** Sign-in's extras: the tucked provider and the password. */
  returning?: boolean;
  /** Opens on the password form (today's invite card's `password=1`). */
  startWith?: "password";
  /** The screen, for a failure report. */
  screen?: string;
  /**
   * Told each time the stage changes. A screen that passes it draws the
   * code's title and line itself, so the step leaves its own line out.
   */
  onStage?: (stage: SignInStage) => void;
}) {
  const { signInWithOAuthProvider } = useAuthSession();
  const [pending, setPending] = useState<OAuthProvider | null>(null);
  const [stage, setStageState] = useState<SignInStage>(
    startWith === "password" ? { kind: "password" } : { kind: "ways" },
  );
  const [moreOpen, setMoreOpen] = useState(false);
  const setStage = (next: SignInStage) => {
    // Another way in: what the last one failed at is over.
    clearFailure(PROVIDER_FAILED);
    setStageState(next);
    onStage?.(next);
  };
  useEffect(() => {
    if (startWith === "password") onStage?.({ kind: "password" });
    // Once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const layout = signInProviderLayout(Platform.OS);
  const providers = [layout.primary, layout.secondary].filter(
    (provider): provider is OAuthProvider => provider !== null,
  );
  const tucked = returning ? layout.tucked : null;

  async function start(provider: OAuthProvider) {
    if (pending) return;
    clearFailure(PROVIDER_FAILED);
    setPending(provider);
    onStart();
    record?.({ step: "sign-in-started", method: provider });
    try {
      await signInWithOAuthProvider(provider);
      // Signed in, or the provider's page was closed: the session decides.
    } catch (caught) {
      // Already reported by `signInWithOAuthProvider` (#3832).
      errorToast({
        line: describeOAuthKickoffError(caught),
        track: PROVIDER_FAILED,
      });
    } finally {
      setPending(null);
    }
  }

  if (stage.kind !== "ways") {
    return (
      <EmailWays
        initial={stage}
        onSending={onStart}
        record={record}
        onBack={() => setStage({ kind: "ways" })}
        onStage={setStage}
        headed={onStage !== undefined}
        screen={screen}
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
          brand={provider}
          pending={held}
          onPress={() => void start(provider)}
        />
      ))}
      <Button
        wide
        variant="quiet"
        label={JOIN_WORDS.email}
        symbol="email"
        pending={held}
        onPress={() => {
          record?.({ step: "sign-in-started", method: "email" });
          setStage({ kind: "email" });
        }}
      />
      {tucked && moreOpen ? (
        <Button
          wide
          variant="quiet"
          label={PROVIDER_WORDS[tucked]}
          brand={tucked}
          pending={held}
          onPress={() => void start(tucked)}
        />
      ) : null}
      {returning ? (
        <View style={styles.quietRow}>
          {tucked && !moreOpen ? (
            <Button
              size="base"
              variant="plain"
              label={SIGN_IN_WORDS.otherWays}
              pending={held}
              onPress={() => setMoreOpen(true)}
            />
          ) : null}
          <Button
            size="base"
            variant="plain"
            label={SIGN_IN_WORDS.havePassword}
            pending={held}
            onPress={() => setStage({ kind: "password" })}
          />
        </View>
      ) : null}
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

/** The code that went out: to which address, whether it confirms one, and the wait. */
type CodeSent = {
  email: string;
  confirm: boolean;
  cooldown: number;
  notice: string | null;
};

/**
 * Email me a code, or Have a password?, in place of the buttons: the
 * address, then the six digits from the email typed right here, so nobody
 * leaves the screen. A new address gets an account on its first code. A
 * password account never confirmed gets the same boxes for the code its
 * sign-up email carried (#6134). Android's back steps back as the screen's
 * own Back does, instead of leaving the screen.
 */
function EmailWays({
  initial,
  onSending,
  record,
  onBack,
  onStage,
  headed,
  screen,
  disabled,
}: {
  initial: Exclude<SignInStage, { kind: "ways" }>;
  onSending: () => void;
  record?: RecordInviteStep;
  onBack: () => void;
  onStage: (stage: SignInStage) => void;
  headed: boolean;
  screen: string;
  disabled: boolean;
}) {
  const { sendEmailCode, signInWithPassword } = useAuthSession();
  const [withPassword] = useState(initial.kind === "password");
  const [email, setEmail] = useState("");
  const [secret, setSecret] = useState("");
  const [sent, setSentState] = useState<CodeSent | null>(null);
  const [busy, setBusy] = useState(false);
  // The code step's own check or resend, so Android's back waits for it.
  const [codeBusy, setCodeBusy] = useState(false);
  const passwordField = useRef<TextInput>(null);
  // What was typed is refused beside its field; anything else that failed is
  // a toast.
  const refused = useFieldFailure();

  const setSent = (next: CodeSent | null) => {
    setSentState(next);
    onStage(
      next
        ? { kind: "code", email: next.email, confirm: next.confirm }
        : { kind: withPassword ? "password" : "email" },
    );
  };

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (busy || codeBusy) return true;
        if (sent) setSent(null);
        else onBack();
        return true;
      },
    );
    return () => subscription.remove();
  });

  async function send() {
    const address = email.trim().toLowerCase();
    if (!address.includes("@")) {
      refused.refuse(EMAIL_CODE_COPY.invalidEmail);
      return;
    }
    setBusy(true);
    refused.clear();
    try {
      onSending();
      await sendEmailCode({ email: address, screen });
      record?.({ step: "email-code-sent" });
      setSent({
        email: address,
        confirm: false,
        cooldown: EMAIL_RESEND_COOLDOWN_SECONDS,
        notice: null,
      });
    } catch (caught) {
      const wait = emailCooldownSeconds(caught);
      if (wait !== undefined) {
        // One went out under a minute ago; its code still works.
        setSent({
          email: address,
          confirm: false,
          cooldown: Math.max(1, wait),
          notice: cooldownCopy(wait),
        });
        return;
      }
      refused.say(
        caught,
        describeEmailSendError(caught),
        EMAIL_CODE_COPY.sendFailed,
      );
    } finally {
      setBusy(false);
    }
  }

  async function signIn() {
    const address = email.trim().toLowerCase();
    if (!address.includes("@")) {
      refused.refuse(EMAIL_CODE_COPY.invalidEmail);
      return;
    }
    setBusy(true);
    refused.clear();
    try {
      onSending();
      // Signed in: the session carries the screen on (the auth gate).
      await signInWithPassword({ email: address, password: secret });
    } catch (caught) {
      // Kept where the same one can be tried again.
      if (!canTryAgain(caught)) setSecret("");
      if (isEmailNotConfirmed(caught)) {
        // No password gets past this: the code from the sign-up email does.
        setSent({ email: address, confirm: true, cooldown: 0, notice: null });
        return;
      }
      refused.say(caught, describePasswordSignInError(caught), SIGN_IN_FAILED);
    } finally {
      setBusy(false);
    }
  }

  const submit = () => void (withPassword ? signIn() : send());
  useFailureToast(refused.failure, {
    track: "sign-in-ways: email step failed",
    retry: submit,
  });

  if (sent) {
    return (
      <CodeStep
        key={`${sent.confirm ? "confirm" : "code"}:${sent.email}`}
        sent={sent}
        headed={headed}
        screen={screen}
        record={record}
        onBack={() => setSent(null)}
        onBusy={setCodeBusy}
        disabled={disabled}
      />
    );
  }

  return (
    <View style={styles.form}>
      <Field
        label={JOIN_WORDS.emailLabel}
        error={withPassword ? null : refused.error}
      >
        <TextField
          value={email}
          autoFocus
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType={withPassword ? "username" : "emailAddress"}
          returnKeyType={withPassword ? "next" : "send"}
          disabled={disabled || busy}
          onChangeText={(next) => {
            setEmail(next);
            refused.clear();
          }}
          // With a password, Next moves on to it, as today's sign-in did.
          submitBehavior={withPassword ? "submit" : undefined}
          onSubmitEditing={
            withPassword ? () => passwordField.current?.focus() : submit
          }
        />
      </Field>
      {withPassword ? (
        <Field label={SIGN_IN_WORDS.passwordLabel} error={refused.error}>
          <TextField
            ref={passwordField}
            value={secret}
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            secureTextEntry
            returnKeyType="go"
            disabled={disabled || busy}
            onChangeText={(next) => {
              setSecret(next);
              refused.clear();
            }}
            onSubmitEditing={submit}
          />
        </Field>
      ) : null}
      <Button
        wide
        variant="main"
        label={withPassword ? SIGN_IN_WORDS.signIn : EMAIL_CODE_COPY.sendLabel}
        pending={busy || disabled}
        onPress={submit}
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

/**
 * The six boxes (`N-PhoneStates` 1): the last filled one glows gold, since
 * Frapp is still speaking, and the keyboard offers the code from Mail.
 * Send again counts down GoTrue's minute; a wrong code clears the boxes and
 * says so.
 */
function CodeStep({
  sent,
  headed,
  screen,
  record,
  onBack,
  onBusy,
  disabled,
}: {
  sent: CodeSent;
  headed: boolean;
  screen: string;
  record?: RecordInviteStep;
  onBack: () => void;
  /** Told while a check or a resend is in flight. */
  onBusy?: (busy: boolean) => void;
  disabled: boolean;
}) {
  const { resendConfirmation, sendEmailCode, verifyEmailCode } =
    useAuthSession();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  // A wrong code is said under its boxes; anything else that failed is a
  // toast, with what to do again.
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<
    (ActionFailure & { of: "verify" | "send" }) | null
  >(null);
  const [notice, setNotice] = useState(sent.notice);
  useEffect(() => {
    onBusy?.(busy);
  }, [busy, onBusy]);
  const wait = useSendAgainCountdown(sent.cooldown);

  async function verify(value: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setFailure(null);
    try {
      await verifyEmailCode({ email: sent.email, code: value, screen });
      record?.({ step: "email-code-verified" });
      // Signed in: the session carries the screen on.
    } catch (caught) {
      const { message, wrongCode } = describeEmailCodeError(caught);
      if (wrongCode) {
        setError(message);
        setCode("");
      } else {
        // The network or the server: the six digits stay, so Try again sends
        // the same ones.
        setFailure({
          line: toastLine(EMAIL_CODE_COPY.checkFailed, message),
          retry: true,
          of: "verify",
        });
      }
    } finally {
      setBusy(false);
    }
  }

  async function sendAgain() {
    setBusy(true);
    setError(null);
    setFailure(null);
    try {
      if (sent.confirm) await resendConfirmation({ email: sent.email });
      else await sendEmailCode({ email: sent.email, screen });
      setNotice(EMAIL_CODE_COPY.resent(maskEmail(sent.email)));
      wait.restart(EMAIL_RESEND_COOLDOWN_SECONDS);
    } catch (caught) {
      const left = emailCooldownSeconds(caught);
      if (left !== undefined) wait.restart(Math.max(1, left));
      else
        setFailure({
          line: toastLine(
            EMAIL_CODE_COPY.sendFailed,
            describeEmailSendError(caught),
          ),
          retry: canTryAgain(caught),
          of: "send",
        });
    } finally {
      setBusy(false);
    }
  }
  useFailureToast(failure, {
    track: "sign-in-ways: code step failed",
    retry: () => void (failure?.of === "send" ? sendAgain() : verify(code)),
  });

  const masked = maskEmail(sent.email);
  return (
    <View style={styles.form}>
      {headed ? null : (
        <PanelLine>
          {sent.confirm
            ? SIGN_IN_WORDS.confirmLine(masked)
            : SIGN_IN_WORDS.codeLine(masked)}
        </PanelLine>
      )}
      {notice ? <PanelLine>{notice}</PanelLine> : null}
      <CodeBoxes
        value={code}
        length={EMAIL_CODE_LENGTH}
        label={EMAIL_CODE_COPY.codeLabel}
        glow="gold"
        autoFocus
        invalid={error !== null}
        disabled={disabled || busy}
        onChange={(next) => {
          setCode(next);
          setError(null);
          setFailure(null);
        }}
        onComplete={(value) => void verify(value)}
      />
      {error ? <PanelLine tone="bad">{error}</PanelLine> : null}
      {/* The digits a failed check left in the boxes go again from here too,
          once the toast that offers it is closed. */}
      {failure?.of === "verify" && !busy ? (
        <View style={styles.quietRow}>
          <Button
            size="base"
            label={SIGN_IN_WORDS.tryAgain}
            onPress={() => void verify(code)}
          />
        </View>
      ) : null}
      {wait.seconds > 0 ? (
        <PanelLine tone="faint">
          {SIGN_IN_WORDS.sendAgainIn(wait.seconds)}
        </PanelLine>
      ) : (
        <View style={styles.quietRow}>
          <Button
            size="base"
            label={SIGN_IN_WORDS.sendAgain}
            pending={busy}
            onPress={() => void sendAgain()}
          />
        </View>
      )}
      <Button
        wide
        variant="quiet"
        label={sent.confirm ? JOIN_WORDS.back : EMAIL_CODE_COPY.differentEmail}
        pending={busy}
        onPress={onBack}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[3] },
  quietRow: { flexDirection: "row", justifyContent: "center", gap: space[2] },
  terms: { ...text("caption"), color: color.textFaint, textAlign: "center" },
  link: { color: color.textMuted, textDecorationLine: "underline" },
});
