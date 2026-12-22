"use client";

import { useState, type ReactNode } from "react";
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
  type SignInStage,
  type SignInStepStage,
  useSendAgainCountdown,
} from "@repo/hooks/sign-in";
import { JOIN_WORDS, toastLine } from "@repo/validation";
import { requestEmailCode } from "@/lib/auth/email-code";
import {
  DESKTOP_HANDOFF_COPY,
  describeOAuthKickoffError,
  startWebOAuth,
  type OAuthProvider,
} from "@/lib/auth/oauth";
import { reportAuthFailure } from "@/lib/sentry/auth-failures";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { PRIVACY_URL, TERMS_URL } from "../../legal-links";
import { BrandMark } from "../../ui/brand-marks";
import { Button } from "../../ui/button";
import { cn } from "../../ui/cn";
import { CodeBoxes } from "../../ui/code-boxes";
import { type ActionFailure, useFailureToast } from "../../ui/failure-toast";
import { Field, TextField } from "../../ui/field";
import { errorToast, toast, clearFailure } from "../../ui/toast";
import { canTryAgain } from "@repo/hooks/error-copy";
import { useFieldFailure } from "@repo/hooks/use-failure-line";

/** Apple or Google didn't open, until another try or another way in. */
const PROVIDER_FAILED = "sign-in-ways: provider failed";

/**
 * A step that asks something (the address, the password, the code), handed
 * to a page that gives each step the whole page (`step`): sign-in.
 */
export type SignInStep = {
  stage: SignInStepStage;
  /** The fields with their button, and what is said under them. */
  body: ReactNode;
  /** To the address from its code, to the ways in from the address. */
  onBack: () => void;
  /** A send or a check is in flight: the way back waits for it. */
  busy: boolean;
};

const QUIET_WIDE_CLASS =
  "fr:w-full fr:border-transparent fr:bg-transparent" as const;

/**
 * The ways in (`M-Join` 1, `M-Phone` 1, `N-WebDesktop`): Continue with
 * Apple, Continue with Google, Continue with email, and the Terms line. Under an
 * invite one tap is the sign-in and the join together: each comes back to
 * `returnTo`, the same `/join` marked to finish what the visitor started,
 * and the email code signs this tab in without leaving it (`onSignedIn`).
 * Sign-in (Cutover 4.6, #6564) adds today's password accounts, tucked as
 * a quiet "Have a password?" (`returning`). Full width, as a single-column
 * sign-in is (the one exception to sized buttons). Apple first
 * (App Store Guideline 4.8).
 */
export function SignInWays({
  returnTo,
  onStart,
  onSignedIn,
  record,
  disabled = false,
  returning = false,
  startWith,
  screen = "/join",
  onStage,
  step,
}: {
  /** Where Apple and Google land once signed in (open-redirect guarded by the callback). */
  returnTo: string;
  /** A way in was tapped: the page notes it, so its return may carry on. */
  onStart: () => void;
  /** The email code, or the password, signed this tab in. */
  onSignedIn: () => void;
  record?: RecordInviteStep;
  disabled?: boolean;
  /**
   * A member signing back in (sign-in, not an invite): today's password
   * accounts get a quiet "Have a password?" under the address.
   */
  returning?: boolean;
  /** Opens on the address: a page coming back to a step it had left. */
  startWith?: "email";
  /** The page, for a failure report. */
  screen?: string;
  /** Told each time the stage changes. */
  onStage?: (stage: SignInStage) => void;
  /**
   * Draws a step that asks something as the page's own, from its parts. The
   * page then says the step's title and line and holds its way back, so the
   * step leaves its own line and its Back button out.
   */
  step?: (step: SignInStep) => ReactNode;
}) {
  const [pending, setPending] = useState<OAuthProvider | null>(null);
  const [stage, setStageState] = useState<SignInStage>(
    startWith === "email" ? { kind: "email" } : { kind: "ways" },
  );
  const setStage = (next: SignInStage) => {
    // Another way in: what the last one failed at is over.
    clearFailure(PROVIDER_FAILED);
    setStageState(next);
    onStage?.(next);
  };

  async function start(provider: OAuthProvider) {
    clearFailure(PROVIDER_FAILED);
    setPending(provider);
    onStart();
    record?.({ step: "sign-in-started", method: provider });
    try {
      const { error, handedOff } = await startWebOAuth(
        createSupabaseBrowserClient(),
        provider,
        window.location.origin,
        returnTo,
      );
      if (error) throw error;
      // On its way to the provider; in the desktop app the window stays.
      if (handedOff) {
        toast({ line: DESKTOP_HANDOFF_COPY });
        setPending(null);
      }
    } catch (error) {
      reportAuthFailure({ flow: "oauth_start", screen, error });
      errorToast({
        line: describeOAuthKickoffError(error),
        track: PROVIDER_FAILED,
      });
      setPending(null);
    }
  }

  if (stage.kind !== "ways") {
    return (
      <EmailWays
        initial={stage}
        onSending={onStart}
        onSignedIn={onSignedIn}
        record={record}
        onBack={() => setStage({ kind: "ways" })}
        onStage={setStage}
        step={step}
        returning={returning}
        screen={screen}
        disabled={disabled}
      />
    );
  }

  const held = disabled || pending !== null;
  return (
    <>
      <Button
        variant="main"
        className="fr:w-full"
        disabled={held}
        pending={pending === "apple"}
        onClick={() => void start("apple")}
      >
        <BrandMark name="apple" inButton />
        {JOIN_WORDS.apple}
      </Button>
      <Button
        className="fr:w-full"
        disabled={held}
        pending={pending === "google"}
        onClick={() => void start("google")}
      >
        <BrandMark name="google" inButton />
        {JOIN_WORDS.google}
      </Button>
      <Button
        variant="quiet"
        className={QUIET_WIDE_CLASS}
        disabled={held}
        onClick={() => {
          record?.({ step: "sign-in-started", method: "email" });
          setStage({ kind: "email" });
        }}
      >
        {JOIN_WORDS.email}
      </Button>
      <TermsLine />
    </>
  );
}

/**
 * The Terms line under the buttons (`JOIN_WORDS.terms`, Paul 2026-12-12), with
 * the two documents a press away: a press above it agrees to them
 * (`joinRedeemBody`).
 */
export function TermsLine() {
  return (
    <p className="fr:m-0 fr:text-center fr:text-caption fr:text-text-faint">
      {JOIN_WORDS.terms.lead}
      <a
        href={TERMS_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="fr:text-text-muted fr:underline fr:underline-offset-2"
      >
        {JOIN_WORDS.terms.terms}
      </a>
      {JOIN_WORDS.terms.middle}
      <a
        href={PRIVACY_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="fr:text-text-muted fr:underline fr:underline-offset-2"
      >
        {JOIN_WORDS.terms.privacy}
      </a>
      {JOIN_WORDS.terms.tail}
    </p>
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
 * Continue with email, in place of the buttons or as a step of its own: the
 * address, then the six digits from the email typed right here, so nobody
 * leaves the page (as Slack's and Notion's sign-ins work). A new address
 * gets an account on its first code. A password account never confirmed
 * gets the same boxes for the code its sign-up email carried (#6134). A
 * member signing back in (`returning`) finds "Have a password?" under the
 * address, which adds the password to the same step.
 */
function EmailWays({
  initial,
  onSending,
  onSignedIn,
  record,
  onBack,
  onStage,
  step,
  returning,
  screen,
  disabled,
}: {
  initial: SignInStepStage;
  onSending: () => void;
  onSignedIn: () => void;
  record?: RecordInviteStep;
  onBack: () => void;
  onStage: (stage: SignInStage) => void;
  step?: (step: SignInStep) => ReactNode;
  returning: boolean;
  screen: string;
  disabled: boolean;
}) {
  const [withPassword, setWithPassword] = useState(initial.kind === "password");
  const [email, setEmail] = useState("");
  const [secret, setSecret] = useState("");
  const [sent, setSentState] = useState<CodeSent | null>(null);
  const [busy, setBusy] = useState(false);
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

  async function send() {
    const address = email.trim();
    if (!address.includes("@")) {
      refused.refuse(EMAIL_CODE_COPY.invalidEmail);
      return;
    }
    setBusy(true);
    refused.clear();
    try {
      onSending();
      await requestEmailCode(address);
      record?.({ step: "email-code-sent" });
      setSent({
        email: address,
        confirm: false,
        cooldown: EMAIL_RESEND_COOLDOWN_SECONDS,
        notice: null,
      });
    } catch (caught) {
      reportAuthFailure({ flow: "email_code_send", screen, error: caught });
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

  async function signInWithPassword() {
    const address = email.trim();
    if (!address.includes("@")) {
      refused.refuse(EMAIL_CODE_COPY.invalidEmail);
      return;
    }
    setBusy(true);
    refused.clear();
    try {
      onSending();
      const { error: denied } =
        await createSupabaseBrowserClient().auth.signInWithPassword({
          email: address,
          password: secret,
        });
      if (denied) throw denied;
      onSignedIn();
    } catch (caught) {
      reportAuthFailure({ flow: "password_sign_in", screen, error: caught });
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

  const submit = () => void (withPassword ? signInWithPassword() : send());
  useFailureToast(refused.failure, {
    track: "sign-in-ways: email step failed",
    retry: submit,
  });

  if (sent) {
    return (
      <CodeStep
        key={`${sent.confirm ? "confirm" : "code"}:${sent.email}`}
        sent={sent}
        step={step}
        screen={screen}
        record={record}
        onSignedIn={onSignedIn}
        onBack={() => setSent(null)}
        disabled={disabled}
      />
    );
  }

  const form = (
    <form
      noValidate
      className="fr:flex fr:flex-col fr:gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Field
        label={JOIN_WORDS.emailLabel}
        labelHidden={step !== undefined}
        error={withPassword ? null : refused.error}
      >
        <TextField
          type="email"
          autoComplete={withPassword ? "username" : "email"}
          autoFocus
          value={email}
          disabled={disabled || busy}
          onChange={(event) => {
            setEmail(event.target.value);
            refused.clear();
          }}
        />
      </Field>
      {withPassword ? (
        <Field label={SIGN_IN_WORDS.passwordLabel} error={refused.error}>
          <TextField
            type="password"
            autoComplete="current-password"
            value={secret}
            disabled={disabled || busy}
            onChange={(event) => {
              setSecret(event.target.value);
              refused.clear();
            }}
          />
        </Field>
      ) : returning ? (
        <Button
          variant="quiet"
          size="small"
          className="fr:self-start fr:border-transparent fr:bg-transparent fr:text-text-muted"
          disabled={busy}
          onClick={() => {
            refused.clear();
            setWithPassword(true);
            onStage({ kind: "password" });
          }}
        >
          {SIGN_IN_WORDS.havePassword}
        </Button>
      ) : null}
      <Button
        type="submit"
        variant="main"
        className="fr:w-full"
        pending={busy}
        disabled={disabled}
      >
        {withPassword ? SIGN_IN_WORDS.signIn : EMAIL_CODE_COPY.sendLabel}
      </Button>
      {step ? null : (
        <Button
          variant="quiet"
          className={QUIET_WIDE_CLASS}
          onClick={onBack}
          disabled={busy}
        >
          {JOIN_WORDS.back}
        </Button>
      )}
    </form>
  );
  return step
    ? step({
        stage: { kind: withPassword ? "password" : "email" },
        body: form,
        onBack,
        busy,
      })
    : form;
}

/**
 * The six boxes (`N-PhoneStates` 1): the last filled one glows gold, since
 * Frapp is still speaking, and a phone's browser offers the code from Mail
 * (`one-time-code`). Send again counts down GoTrue's minute; a wrong code
 * clears the boxes and says so.
 */
function CodeStep({
  sent,
  step,
  screen,
  record,
  onSignedIn,
  onBack,
  disabled,
}: {
  sent: CodeSent;
  step?: (step: SignInStep) => ReactNode;
  screen: string;
  record?: RecordInviteStep;
  onSignedIn: () => void;
  onBack: () => void;
  disabled: boolean;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  // A wrong code is said under its boxes; anything else that failed is a
  // toast, with what to do again.
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<
    (ActionFailure & { of: "verify" | "send" }) | null
  >(null);
  const [notice, setNotice] = useState(sent.notice);
  const wait = useSendAgainCountdown(sent.cooldown);

  async function verify(value: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setFailure(null);
    try {
      const { error: refused } =
        await createSupabaseBrowserClient().auth.verifyOtp({
          email: sent.email,
          token: value,
          type: "email",
        });
      if (refused) throw refused;
      record?.({ step: "email-code-verified" });
      onSignedIn();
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
        reportAuthFailure({ flow: "email_code_verify", screen, error: caught });
      }
      setBusy(false);
    }
  }

  async function sendAgain() {
    setBusy(true);
    setError(null);
    setFailure(null);
    try {
      if (sent.confirm) {
        const { error: refused } =
          await createSupabaseBrowserClient().auth.resend({
            type: "signup",
            email: sent.email,
          });
        if (refused) throw refused;
      } else {
        await requestEmailCode(sent.email);
      }
      setNotice(EMAIL_CODE_COPY.resent(maskEmail(sent.email)));
      wait.restart(EMAIL_RESEND_COOLDOWN_SECONDS);
    } catch (caught) {
      reportAuthFailure({
        flow: sent.confirm ? "confirmation_resend" : "email_code_send",
        screen,
        error: caught,
      });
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
  const line = sent.confirm
    ? SIGN_IN_WORDS.confirmLine(masked)
    : SIGN_IN_WORDS.codeLine(masked);
  // On a page of its own everything starts at the title's edge; in a panel
  // it is centred.
  const own = step !== undefined;
  const textClass = own ? "fr:text-left" : "fr:text-center";
  const selfClass = own ? "fr:self-start" : "fr:self-center";
  const body = (
    <div className="fr:flex fr:flex-col fr:gap-3">
      {own ? null : (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{line}</p>
      )}
      {notice ? (
        <p
          role="status"
          className={cn("fr:m-0 fr:text-meta fr:text-text-muted", textClass)}
        >
          {notice}
        </p>
      ) : null}
      <div
        className={cn(
          "fr:flex",
          own ? "fr:justify-start" : "fr:justify-center",
        )}
      >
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
          // Six digits typed, pasted or suggested go at once.
          onComplete={(value) => void verify(value)}
        />
      </div>
      {error ? (
        <p
          role="alert"
          className={cn("fr:m-0 fr:text-meta fr:text-bad", textClass)}
        >
          {error}
        </p>
      ) : null}
      {/* The digits a failed check left in the boxes go again from here too,
          once the toast that offers it is closed. */}
      {failure?.of === "verify" && !busy ? (
        <Button
          variant="quiet"
          size="small"
          className={selfClass}
          onClick={() => void verify(code)}
        >
          {SIGN_IN_WORDS.tryAgain}
        </Button>
      ) : null}
      {wait.seconds > 0 ? (
        <p className={cn("fr:m-0 fr:text-meta fr:text-text-faint", textClass)}>
          {SIGN_IN_WORDS.sendAgainIn(wait.seconds)}
        </p>
      ) : (
        <Button
          variant="quiet"
          size="small"
          className={cn(selfClass, "fr:border-transparent fr:bg-transparent")}
          pending={busy}
          onClick={() => void sendAgain()}
        >
          {SIGN_IN_WORDS.sendAgain}
        </Button>
      )}
      {own ? null : (
        <Button
          variant="quiet"
          className={QUIET_WIDE_CLASS}
          onClick={onBack}
          disabled={busy}
        >
          {sent.confirm ? JOIN_WORDS.back : EMAIL_CODE_COPY.differentEmail}
        </Button>
      )}
    </div>
  );
  return step
    ? step({
        stage: { kind: "code", email: sent.email, confirm: sent.confirm },
        body,
        onBack,
        busy,
      })
    : body;
}
