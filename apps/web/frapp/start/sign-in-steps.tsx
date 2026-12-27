"use client";

import { useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { RecordInviteStep } from "@repo/hooks";
import {
  describeEmailCodeError,
  EMAIL_CODE_COPY,
  EMAIL_CODE_LENGTH,
} from "@repo/hooks/auth-error-copy";
import { countdownClock } from "@repo/hooks/sign-in";
import { houseAtSignIn } from "@repo/hooks/start-house";
import {
  type SignInFlow,
  type SignInProvider,
  signInSays,
  useSignInFlow,
} from "@repo/hooks/use-sign-in-flow";
import type { HouseView } from "@repo/house-scene/view";
import { START_WORDS } from "@repo/validation";
import { requestEmailCode } from "@/lib/auth/email-code";
import { DESKTOP_HANDOFF_COPY, startWebOAuth } from "@/lib/auth/oauth";
import { reportAuthFailure } from "@/lib/sentry/auth-failures";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { BrandMark } from "../ui/brand-marks";
import { Button } from "../ui/button";
import { CodeBoxes } from "../ui/code-boxes";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import { Symbol } from "@repo/ui/web/symbol";
import { clearFailure, errorToast, toast } from "../ui/toast";
import { FieldRelay, Stage, useAround } from "./stage";
import { leaveForProvider } from "./walk-in";
import { Later, Refused, Says, TermsLine } from "./words";

/** Apple or Google didn't open, until another try or another way in. */
const PROVIDER_FAILED = "sign-in: provider failed";

/** Signing in (`useSignInFlow`), through this browser's session. */
export function useWebSignIn({
  screen,
  returnTo,
  onStart,
  onSignedIn,
  record,
  startAt,
}: {
  /** The route, for a failure report. */
  screen: string;
  /** Where Apple and Google come back to. */
  returnTo: string;
  onStart?: () => void;
  onSignedIn: () => void;
  record?: RecordInviteStep;
  startAt?: "ways" | "password";
}): SignInFlow {
  const flow = useSignInFlow({
    calls: {
      withProvider: async (provider) => {
        clearFailure(PROVIDER_FAILED);
        try {
          const { error, handedOff } = await startWebOAuth(
            createSupabaseBrowserClient(),
            provider,
            window.location.origin,
            returnTo,
          );
          if (error) throw error;
          // In the desktop app the window stays, and the browser has it.
          if (handedOff) return void toast({ line: DESKTOP_HANDOFF_COPY });
        } catch (error) {
          reportAuthFailure({ flow: "oauth_start", screen, error });
          throw error;
        }
        leaveForProvider();
        await cameBack();
      },
      sendCode: (email) =>
        reported("email_code_send", screen, () => requestEmailCode(email)),
      checkCode: async (email, token) => {
        const { error } = await createSupabaseBrowserClient().auth.verifyOtp({
          email,
          token,
          type: "email",
        });
        if (!error) return;
        // A mistyped code is nobody's failure.
        if (!describeEmailCodeError(error).wrongCode) {
          reportAuthFailure({ flow: "email_code_verify", screen, error });
        }
        throw error;
      },
      sendConfirmation: (email) =>
        reported("email_code_send", screen, async () => {
          const { error } = await createSupabaseBrowserClient().auth.resend({
            type: "signup",
            email,
          });
          if (error) throw error;
        }),
      withPassword: (email, password) =>
        reported("password_sign_in", screen, async () => {
          const { error } =
            await createSupabaseBrowserClient().auth.signInWithPassword({
              email,
              password,
            });
          if (error) throw error;
        }),
    },
    onProviderFailed: (line) => errorToast({ line, track: PROVIDER_FAILED }),
    onStart,
    onSignedIn,
    record,
    startAt,
  });
  useFailureToast(flow.failure, {
    track:
      flow.stage === "code"
        ? "sign-in: code step failed"
        : "sign-in: email step failed",
    retry: flow.tryAgain,
  });
  return flow;
}

async function reported(
  flow: Parameters<typeof reportAuthFailure>[0]["flow"],
  screen: string,
  ask: () => Promise<void>,
) {
  try {
    await ask();
  } catch (error) {
    reportAuthFailure({ flow, screen, error });
    throw error;
  }
}

/**
 * The page is on its way to Apple or Google. This answers only if the
 * browser's Back brings the page back as it was left, buttons held.
 */
function cameBack(): Promise<void> {
  return new Promise((resolve) => {
    const shown = ({ persisted }: PageTransitionEvent) => {
      if (!persisted) return;
      window.removeEventListener("pageshow", shown);
      resolve();
    };
    window.addEventListener("pageshow", shown);
  });
}

/**
 * Signing in at a house, the web's twin of the phone's
 * `frapp/start/sign-in-steps.tsx`: the ways in from across the street, then
 * the address and its code (or a password) up at the door. Frapp's own house,
 * or the house of the chapter an invite is to, with the invite said over the
 * ways in (`first`).
 */
export function SignInSteps({
  flow,
  house,
  label = START_WORDS.signInLabel,
  first,
  back = null,
}: {
  flow: SignInFlow;
  house: HouseView;
  label?: string;
  first?: ReactNode;
  /** Out of the ways in. */
  back?: (() => void) | null;
}) {
  const { stage } = flow;
  const says = signInSays(flow);
  return (
    <Stage
      step={stage}
      label={says?.title ?? label}
      view={houseAtSignIn(house, flow)}
      brand={stage === "ways"}
      // A send or a check on its way finishes first.
      back={stage === "ways" ? back : () => flow.back?.()}
    >
      {says ? <Says stays title={says.title} line={says.line} /> : first}
      <FieldRelay at={stage}>
        {(at) =>
          at === "ways" ? (
            <WaysIn flow={flow} />
          ) : at === "code" ? (
            <CodeAsked
              code={flow.code}
              onChange={flow.typeCode}
              length={EMAIL_CODE_LENGTH}
              checking={flow.doing === "check"}
              wrong={flow.wrongCodes}
              error={flow.error}
              seconds={flow.seconds}
              held={flow.doing !== null}
              onAgain={flow.sendAgain}
            />
          ) : (
            <Address flow={flow} withPassword={at === "password"} />
          )
        }
      </FieldRelay>
    </Stage>
  );
}

const PROVIDERS = [
  { name: "apple", label: START_WORDS.apple },
  { name: "google", label: START_WORDS.google },
] as const satisfies readonly { name: SignInProvider; label: string }[];

function WaysIn({ flow }: { flow: SignInFlow }) {
  const held = flow.doing !== null;
  return (
    <>
      <div className="fr:flex fr:flex-col fr:gap-3">
        {PROVIDERS.map(({ name, label }, index) => (
          <Button
            key={name}
            variant={index === 0 ? "main" : "quiet"}
            className="fr:w-full"
            pending={held}
            onClick={() => flow.pick(name)}
            track={label}
          >
            <BrandMark name={name} inButton />
            {label}
          </Button>
        ))}
        <Button className="fr:w-full" pending={held} onClick={flow.withEmail}>
          <Symbol name="email" />
          {START_WORDS.email}
        </Button>
      </div>
      <TermsLine />
    </>
  );
}

/** The address, for a code or with a password. */
function Address({
  flow,
  withPassword,
}: {
  flow: SignInFlow;
  withPassword: boolean;
}) {
  // An address typed for a code is still there: the password is what is left.
  const [toPassword] = useState(withPassword && flow.email !== "");
  const { doing, error } = flow;
  const pending = doing === "email" || doing === "password";
  const noPassword = withPassword && flow.password === "";
  // What a wrong pair of them says is over the password, typed last.
  const ofPassword = withPassword && error !== EMAIL_CODE_COPY.invalidEmail;
  const passwordField = useRef<HTMLInputElement>(null);
  return (
    <>
      <StepForm onSubmit={flow.submit}>
        <Field label={START_WORDS.emailLabel} wrong={ofPassword ? null : error}>
          <TextField
            type="email"
            name="email"
            value={flow.email}
            autoFocus={!toPassword}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete={withPassword ? "username" : "email"}
            enterKeyHint={withPassword ? "next" : "send"}
            // Never disabled during the send: a phone's keyboard stays up for
            // the code.
            onChange={(event) => flow.typeEmail(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || !noPassword) return;
              event.preventDefault();
              passwordField.current?.focus();
            }}
          />
        </Field>
        {withPassword ? (
          <Field
            label={START_WORDS.passwordLabel}
            wrong={ofPassword ? error : null}
          >
            <TextField
              ref={passwordField}
              type="password"
              name="password"
              value={flow.password}
              autoFocus={toPassword}
              autoComplete="current-password"
              enterKeyHint="go"
              onChange={(event) => flow.typePassword(event.target.value)}
            />
          </Field>
        ) : null}
        <Button
          type="submit"
          variant="main"
          className="fr:w-full"
          pending={pending}
          unmet={
            noPassword ? START_WORDS.needed(START_WORDS.passwordLabel) : null
          }
        >
          {withPassword ? START_WORDS.signIn : START_WORDS.sendCode}
        </Button>
      </StepForm>
      {withPassword ? null : (
        <Later
          label={START_WORDS.havePassword}
          held={pending}
          onClick={flow.withPassword}
        />
      )}
    </>
  );
}

/** What a step asks, sent by its button or by Return. */
export function StepForm({
  onSubmit,
  children,
}: {
  onSubmit: () => void;
  children: ReactNode;
}) {
  const { beside } = useAround();
  return (
    <form
      noValidate
      className={
        beside
          ? "fr:flex fr:flex-col fr:gap-4"
          : "fr:flex fr:flex-col fr:gap-3.5"
      }
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {children}
    </form>
  );
}

/** The six digits, checked as the last one goes in, and another email. */
export function CodeAsked({
  code,
  onChange,
  onComplete,
  length,
  checking,
  wrong,
  error,
  seconds,
  held,
  onAgain,
}: {
  code: string;
  onChange: (code: string) => void;
  /** Where `onChange` doesn't check the whole of it by itself. */
  onComplete?: (code: string) => void;
  length: number;
  checking: boolean;
  /** How many were wrong. */
  wrong: number;
  error: string | null;
  /** Until another may be sent. */
  seconds: number;
  /** One is on its way, or being checked. */
  held: boolean;
  onAgain: () => void;
}) {
  const field = useRef<HTMLInputElement>(null);
  const why = useId();
  return (
    <>
      <CodeBoxes
        ref={field}
        autoFocus
        value={code}
        onChange={onChange}
        onComplete={onComplete}
        length={length}
        label={START_WORDS.codeLabel}
        checking={checking}
        wrong={wrong}
        invalid={error !== null}
        describedBy={error === null ? undefined : why}
      />
      <Refused id={why}>{error}</Refused>
      <Later
        label={
          seconds > 0
            ? START_WORDS.sendAgainIn(countdownClock(seconds))
            : START_WORDS.sendAgain
        }
        track={START_WORDS.sendAgain}
        held={seconds > 0 || held}
        onClick={() => {
          // The press holds this button, which would drop the keyboard's place.
          field.current?.focus();
          onAgain();
        }}
      />
    </>
  );
}
