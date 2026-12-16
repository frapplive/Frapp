"use client";

import { useState } from "react";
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
} from "@repo/hooks/auth-error-copy";
import {
  maskEmail,
  SIGN_IN_WORDS,
  useSendAgainCountdown,
} from "@repo/hooks/sign-in";
import { JOIN_WORDS } from "@repo/validation";
import { requestEmailCode } from "@/lib/auth/email-code";
import {
  DESKTOP_HANDOFF_COPY,
  describeOAuthKickoffError,
  startWebOAuth,
  type OAuthProvider,
} from "@/lib/auth/oauth";
import { buildAuthCallbackUrl } from "@/lib/auth/redirect";
import { reportAuthFailure } from "@/lib/sentry/auth-failures";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { PRIVACY_URL, TERMS_URL } from "../../legal-links";
import { Button } from "../../ui/button";
import { CodeBoxes } from "../../ui/code-boxes";
import { Field, TextField } from "../../ui/field";
import { toast } from "../../ui/toast";

/**
 * Where the ways in stand: the buttons, an address being typed (for a code
 * or with a password), or the code that went to it. A screen that draws its
 * own heading for the code (sign-in, `N-PhoneStates` 1) follows it here.
 */
export type SignInStage =
  | { kind: "ways" }
  | { kind: "email" }
  | { kind: "password" }
  | { kind: "code"; email: string; confirm: boolean };

const QUIET_WIDE_CLASS =
  "fr:w-full fr:border-transparent fr:bg-transparent" as const;

/**
 * The ways in (`M-Join` 1, `M-Phone` 1, `N-WebDesktop`): Continue with
 * Apple, Continue with Google, Email me a code, and the Terms line. Under an
 * invite one tap is the sign-in and the join together: each comes back to
 * `returnTo`, the same `/join` marked to finish what the visitor started,
 * and the email code signs this tab in without leaving it (`onSignedIn`).
 * Sign-in (Cutover 4.6, #6564) adds today's password accounts, tucked as
 * a quiet "Have a password?" (`returning`). Full width, as a single-column
 * sign-in is (the rulebook's one exception to sized buttons). Apple first
 * (App Store Guideline 4.8).
 */
export function SignInWays({
  returnTo,
  onStart,
  onSignedIn,
  record,
  disabled = false,
  returning = false,
  screen = "/join",
  onStage,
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
   * accounts get a quiet "Have a password?" under the ways in.
   */
  returning?: boolean;
  /** The page, for a failure report. */
  screen?: string;
  /**
   * Told each time the stage changes. A page that passes it draws the code's
   * title and line itself, so the step leaves its own line out.
   */
  onStage?: (stage: SignInStage) => void;
}) {
  const [pending, setPending] = useState<OAuthProvider | null>(null);
  const [stage, setStageState] = useState<SignInStage>({ kind: "ways" });
  const setStage = (next: SignInStage) => {
    setStageState(next);
    onStage?.(next);
  };

  async function start(provider: OAuthProvider) {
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
      toast({ line: describeOAuthKickoffError(error) });
      setPending(null);
    }
  }

  if (stage.kind !== "ways") {
    return (
      <EmailWays
        initial={stage}
        returnTo={returnTo}
        onSending={onStart}
        onSignedIn={onSignedIn}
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
      <Button
        variant="main"
        className="fr:w-full"
        disabled={held}
        pending={pending === "apple"}
        onClick={() => void start("apple")}
      >
        {JOIN_WORDS.apple}
      </Button>
      <Button
        className="fr:w-full"
        disabled={held}
        pending={pending === "google"}
        onClick={() => void start("google")}
      >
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
      {returning ? (
        <Button
          variant="quiet"
          size="small"
          className="fr:self-center fr:border-transparent fr:bg-transparent fr:text-text-muted"
          disabled={held}
          onClick={() => setStage({ kind: "password" })}
        >
          {SIGN_IN_WORDS.havePassword}
        </Button>
      ) : null}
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
 * Email me a code, or Have a password?, in place of the buttons: the
 * address, then the six digits from the email typed right here, so nobody
 * leaves the page (as Slack's and Notion's sign-ins work). A new address
 * gets an account on its first code. A password account never confirmed
 * gets the same boxes for the code its sign-up email carried (#6134).
 */
function EmailWays({
  initial,
  returnTo,
  onSending,
  onSignedIn,
  record,
  onBack,
  onStage,
  headed,
  screen,
  disabled,
}: {
  initial: Exclude<SignInStage, { kind: "ways" }>;
  returnTo: string;
  onSending: () => void;
  onSignedIn: () => void;
  record?: RecordInviteStep;
  onBack: () => void;
  onStage: (stage: SignInStage) => void;
  headed: boolean;
  screen: string;
  disabled: boolean;
}) {
  const [withPassword] = useState(initial.kind === "password");
  const [email, setEmail] = useState("");
  const [secret, setSecret] = useState("");
  const [sent, setSentState] = useState<CodeSent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      setError(EMAIL_CODE_COPY.invalidEmail);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSending();
      await requestEmailCode(address, returnTo);
      record?.({ step: "email-code-sent" });
      setSent({
        email: address,
        confirm: false,
        cooldown: EMAIL_RESEND_COOLDOWN_SECONDS,
        notice: null,
      });
    } catch (caught) {
      reportAuthFailure({ flow: "magic_link_send", screen, error: caught });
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
      setError(describeEmailSendError(caught));
    } finally {
      setBusy(false);
    }
  }

  async function signInWithPassword() {
    const address = email.trim();
    if (!address.includes("@")) {
      setError(EMAIL_CODE_COPY.invalidEmail);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      onSending();
      const { error: refused } =
        await createSupabaseBrowserClient().auth.signInWithPassword({
          email: address,
          password: secret,
        });
      if (refused) throw refused;
      onSignedIn();
    } catch (caught) {
      reportAuthFailure({ flow: "password_sign_in", screen, error: caught });
      setSecret("");
      if (isEmailNotConfirmed(caught)) {
        // No password gets past this: the code from the sign-up email does.
        setSent({ email: address, confirm: true, cooldown: 0, notice: null });
        return;
      }
      setError(describePasswordSignInError(caught));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <CodeStep
        key={`${sent.confirm ? "confirm" : "code"}:${sent.email}`}
        sent={sent}
        returnTo={returnTo}
        headed={headed}
        screen={screen}
        record={record}
        onSignedIn={onSignedIn}
        onBack={() => setSent(null)}
        disabled={disabled}
      />
    );
  }

  return (
    <form
      noValidate
      className="fr:flex fr:flex-col fr:gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void (withPassword ? signInWithPassword() : send());
      }}
    >
      <Field label={JOIN_WORDS.emailLabel} error={withPassword ? null : error}>
        <TextField
          type="email"
          autoComplete={withPassword ? "username" : "email"}
          autoFocus
          value={email}
          disabled={disabled || busy}
          onChange={(event) => {
            setEmail(event.target.value);
            setError(null);
          }}
        />
      </Field>
      {withPassword ? (
        <Field label={SIGN_IN_WORDS.passwordLabel} error={error}>
          <TextField
            type="password"
            autoComplete="current-password"
            value={secret}
            disabled={disabled || busy}
            onChange={(event) => {
              setSecret(event.target.value);
              setError(null);
            }}
          />
        </Field>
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
      <Button
        variant="quiet"
        className={QUIET_WIDE_CLASS}
        onClick={onBack}
        disabled={busy}
      >
        {JOIN_WORDS.back}
      </Button>
    </form>
  );
}

/**
 * The six boxes (`N-PhoneStates` 1): the last filled one glows gold, since
 * Frapp is still speaking, and a phone's browser offers the code from Mail
 * (`one-time-code`). Send again counts down GoTrue's minute; a wrong code
 * clears the boxes and says so.
 */
function CodeStep({
  sent,
  returnTo,
  headed,
  screen,
  record,
  onSignedIn,
  onBack,
  disabled,
}: {
  sent: CodeSent;
  returnTo: string;
  headed: boolean;
  screen: string;
  record?: RecordInviteStep;
  onSignedIn: () => void;
  onBack: () => void;
  disabled: boolean;
}) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState(sent.notice);
  const wait = useSendAgainCountdown(sent.cooldown);

  async function verify(value: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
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
      setError(message);
      if (wrongCode) setCode("");
      else
        reportAuthFailure({ flow: "email_code_verify", screen, error: caught });
      setBusy(false);
    }
  }

  async function sendAgain() {
    setBusy(true);
    setError(null);
    try {
      if (sent.confirm) {
        const { error: refused } =
          await createSupabaseBrowserClient().auth.resend({
            type: "signup",
            email: sent.email,
            options: {
              emailRedirectTo: buildAuthCallbackUrl(
                window.location.origin,
                returnTo,
                { intent: "confirm" },
              ),
            },
          });
        if (refused) throw refused;
      } else {
        await requestEmailCode(sent.email, returnTo);
      }
      setNotice(EMAIL_CODE_COPY.resent(maskEmail(sent.email)));
      wait.restart(EMAIL_RESEND_COOLDOWN_SECONDS);
    } catch (caught) {
      reportAuthFailure({
        flow: sent.confirm ? "confirmation_resend" : "magic_link_send",
        screen,
        error: caught,
      });
      const left = emailCooldownSeconds(caught);
      if (left !== undefined) wait.restart(Math.max(1, left));
      else setError(describeEmailSendError(caught));
    } finally {
      setBusy(false);
    }
  }

  const masked = maskEmail(sent.email);
  const line = sent.confirm
    ? SIGN_IN_WORDS.confirmLine(masked)
    : SIGN_IN_WORDS.codeLine(masked);
  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      {headed ? null : (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">{line}</p>
      )}
      {notice ? (
        <p
          role="status"
          className="fr:m-0 fr:text-center fr:text-meta fr:text-text-muted"
        >
          {notice}
        </p>
      ) : null}
      <div className="fr:flex fr:justify-center">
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
          }}
          // Six digits typed, pasted or suggested go at once.
          onComplete={(value) => void verify(value)}
        />
      </div>
      {error ? (
        <p role="alert" className="fr:m-0 fr:text-center fr:text-meta fr:text-bad">
          {error}
        </p>
      ) : null}
      {/* A check that failed for any other reason than a wrong code (the
          network, the server) keeps the six digits: one press sends them
          again, as today's form did on Enter. */}
      {error && !busy && code.length === EMAIL_CODE_LENGTH ? (
        <Button
          variant="quiet"
          size="small"
          className="fr:self-center"
          onClick={() => void verify(code)}
        >
          {SIGN_IN_WORDS.tryAgain}
        </Button>
      ) : null}
      {wait.seconds > 0 ? (
        <p className="fr:m-0 fr:text-center fr:text-meta fr:text-text-faint">
          {SIGN_IN_WORDS.sendAgainIn(wait.seconds)}
        </p>
      ) : (
        <Button
          variant="quiet"
          size="small"
          className="fr:self-center fr:border-transparent fr:bg-transparent"
          pending={busy}
          onClick={() => void sendAgain()}
        >
          {SIGN_IN_WORDS.sendAgain}
        </Button>
      )}
      <Button
        variant="quiet"
        className={QUIET_WIDE_CLASS}
        onClick={onBack}
        disabled={busy}
      >
        {sent.confirm ? JOIN_WORDS.back : EMAIL_CODE_COPY.differentEmail}
      </Button>
    </div>
  );
}
