"use client";

import { useState } from "react";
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
import { Button } from "../../ui/button";
import { Field, TextField } from "../../ui/field";
import { toast } from "../../ui/toast";

/**
 * The ways in under the invite (`M-Join` 1, `N-WebDesktop`): Continue with
 * Apple, Continue with Google, Email me a code, and the Terms line. One tap
 * is the sign-in and the join together: each comes back to `returnTo`, the
 * same `/join` marked to finish what the visitor started, and the email code
 * signs this tab in without leaving it (`onSignedIn`). Full width, as a
 * single-column sign-in is (the rulebook's one exception to sized buttons).
 * Apple first (App Store Guideline 4.8).
 */
export function SignInWays({
  returnTo,
  onStart,
  onSignedIn,
  record,
  disabled = false,
}: {
  /** Where Apple and Google land once signed in (open-redirect guarded by the callback). */
  returnTo: string;
  /** A way in was tapped: the page notes it, so its return may carry on. */
  onStart: () => void;
  /** The email code signed this tab in. */
  onSignedIn: () => void;
  record?: RecordInviteStep;
  disabled?: boolean;
}) {
  const [pending, setPending] = useState<OAuthProvider | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);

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
      reportAuthFailure({ flow: "oauth_start", screen: "/join", error });
      toast({ line: describeOAuthKickoffError(error) });
      setPending(null);
    }
  }

  if (emailOpen) {
    return (
      <EmailCode
        returnTo={returnTo}
        onSending={onStart}
        onSignedIn={onSignedIn}
        record={record}
        onBack={() => setEmailOpen(false)}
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
        className="fr:w-full fr:border-transparent fr:bg-transparent"
        disabled={held}
        onClick={() => {
          record?.({ step: "sign-in-started", method: "email" });
          setEmailOpen(true);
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

/**
 * Email me a code, in place of the buttons: the address, then the six digits
 * from the email typed right here, so nobody leaves the page (as Slack's and
 * Notion's sign-ins work). A new address gets an account on its first code.
 */
function EmailCode({
  returnTo,
  onSending,
  onSignedIn,
  record,
  onBack,
  disabled,
}: {
  returnTo: string;
  onSending: () => void;
  onSignedIn: () => void;
  record?: RecordInviteStep;
  onBack: () => void;
  disabled: boolean;
}) {
  const [stage, setStage] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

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
      setNotice(null);
      setStage("code");
    } catch (caught) {
      reportAuthFailure({
        flow: "magic_link_send",
        screen: "/join",
        error: caught,
      });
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
      const { error: refused } =
        await createSupabaseBrowserClient().auth.verifyOtp({
          email: email.trim(),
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
        reportAuthFailure({
          flow: "email_code_verify",
          screen: "/join",
          error: caught,
        });
      setBusy(false);
    }
  }

  if (stage === "email") {
    return (
      <form
        noValidate
        className="fr:flex fr:flex-col fr:gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <Field label={JOIN_WORDS.emailLabel} error={error}>
          <TextField
            type="email"
            autoComplete="email"
            autoFocus
            value={email}
            disabled={disabled || busy}
            onChange={(event) => {
              setEmail(event.target.value);
              setError(null);
            }}
          />
        </Field>
        <Button
          type="submit"
          variant="main"
          className="fr:w-full"
          pending={busy}
        >
          {EMAIL_CODE_COPY.sendLabel}
        </Button>
        <Button
          variant="quiet"
          className="fr:w-full fr:border-transparent fr:bg-transparent"
          onClick={onBack}
          disabled={busy}
        >
          {JOIN_WORDS.back}
        </Button>
      </form>
    );
  }

  return (
    <form
      noValidate
      className="fr:flex fr:flex-col fr:gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (code.length === EMAIL_CODE_LENGTH) void verify(code);
      }}
    >
      <p className="fr:m-0 fr:text-meta fr:text-text-muted">
        {notice ?? EMAIL_CODE_COPY.sent(email.trim())}
      </p>
      <Field label={EMAIL_CODE_COPY.codeLabel} error={error}>
        <TextField
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          maxLength={EMAIL_CODE_LENGTH}
          value={code}
          disabled={disabled || busy}
          onChange={(event) => {
            const next = event.target.value
              .replace(/\D/g, "")
              .slice(0, EMAIL_CODE_LENGTH);
            setCode(next);
            setError(null);
            // Six digits typed or pasted go at once.
            if (next.length === EMAIL_CODE_LENGTH) void verify(next);
          }}
        />
      </Field>
      <Button
        variant="quiet"
        className="fr:w-full fr:border-transparent fr:bg-transparent"
        onClick={() => {
          setStage("email");
          setCode("");
          setError(null);
        }}
        disabled={busy}
      >
        {EMAIL_CODE_COPY.differentEmail}
      </Button>
    </form>
  );
}
