"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  SIGN_IN_WORDS,
  signInStepWords,
  type SignInStage,
} from "@repo/hooks/sign-in";
import {
  AUTH_ERROR_TITLE,
  describeAuthError,
  resolveRedirectPath,
} from "@/lib/auth/redirect";
import {
  SESSION_ENDED_PARAM,
  SESSION_ENDED_VALUE,
} from "@/lib/auth/rejected-session";
import { clearShellCache } from "@/lib/shell-cache/shell-cache-clear";
import { useWindowForm } from "../../shell/use-window-form";
import { cn } from "../../ui/cn";
import { errorToast, toast } from "../../ui/toast";
import { Window } from "../../ui/window";
import { SignInWays, type SignInStep } from "../join/sign-in-ways";
import {
  FrappLockup,
  ONBOARDING_MAIN_CLASS,
  OnboardingStep,
} from "../onboarding-frame";
import { ChapterInUse } from "./chapter-in-use";

/** The address of a step: `/sign-in?step=email`. */
const STEP_KEY = "step";
const STEP_EMAIL = "email";
/** Marks the history entry a step pushed, so its way back is the browser's. */
const STEP_PUSHED = "frappSignInStep";

/** Whether the address says a step is open. */
function addressInStep(): boolean {
  return (
    new URL(window.location.href).searchParams.get(STEP_KEY) === STEP_EMAIL
  );
}

/** This address with the step on or off, the rest of it (`redirectTo`) kept. */
function addressWithStep(on: boolean): string {
  const url = new URL(window.location.href);
  if (on) url.searchParams.set(STEP_KEY, STEP_EMAIL);
  else url.searchParams.delete(STEP_KEY);
  return `${url.pathname}${url.search}`;
}

/**
 * Sign-in in the new Frapp, served at `/sign-in` (#8311; Paul, 2026-12-19:
 * "No branding. Nothing special", then "We can lean more into characters and
 * provide less narration. We could show frapp in use"). The first screen is
 * Frapp's name and mark, a chapter using it (`ChapterInUse`), and the ways
 * in: no title and no slogan. The ways in are the invite's (`SignInWays`), so
 * Apple, Google and the email code sign in or create the account alike.
 *
 * Continue with email is a step of its own at `/sign-in?step=email`: the
 * address, then the code, each the whole page with one thing asked and the
 * way back in the bar (`OnboardingStep`). The browser's Back from either
 * returns to the first screen; the bar's Back from the code returns to the
 * address. Today's password accounts are a quiet "Have a password?" under
 * the address. Nothing makes a password account any more (Paul, 2026-12-17,
 * #6460): today's `/sign-up` comes here at the flip.
 *
 * Today's sign-in's jobs, kept: `redirectTo` (open-redirect guarded, the
 * proxy's and a check-in link's return), the callback's `authError` and the
 * API's signed-out notice said once on arrival, a kept shell dropped for
 * whoever signs in next (#5049), and the desktop app's hand-off to the
 * browser (inside `startWebOAuth`).
 */
export function SignInPage() {
  return (
    <Suspense fallback={<SignInFrame redirectTo={null} />}>
      <SignInFromAddress />
    </Suspense>
  );
}

function SignInFromAddress() {
  const searchParams = useSearchParams();
  const redirectTo = resolveRedirectPath(searchParams.get("redirectTo"));
  const authError = searchParams.get("authError");
  const sessionEnded =
    searchParams.get(SESSION_ENDED_PARAM) === SESSION_ENDED_VALUE;

  // Whoever signs in next starts with no kept shell (#5049).
  useEffect(() => clearShellCache(), []);

  // A return that couldn't become a session lands here with its reason, said
  // once on arrival (`/auth/callback` reported it).
  useEffect(() => {
    if (!authError) return;
    errorToast({
      line: `${AUTH_ERROR_TITLE}. ${describeAuthError(authError)}`,
      track: "sign-in-page: auth error title",
    });
  }, [authError]);

  // The API stopped taking the session, usually an account deleted on
  // another device (`lib/auth/rejected-session.ts`).
  useEffect(() => {
    if (sessionEnded) toast({ line: SIGN_IN_WORDS.sessionEnded });
  }, [sessionEnded]);

  return (
    <SignInFrame
      redirectTo={redirectTo}
      startInStep={searchParams.get(STEP_KEY) === STEP_EMAIL}
    />
  );
}

/**
 * The first screen, or a step. `redirectTo` is null until the address is
 * read: the ways in wait for it, so a tap can't drop a return the visit
 * carries.
 *
 * `SignInWays` holds the stage and keeps one place in the tree, so what is
 * typed survives the move between the address and the code. The page gives
 * the step its history entry, and when the browser's Back or Forward moves
 * between the first screen and a step, the ways in start again at the stage
 * the address names (`turn`).
 */
export function SignInFrame({
  redirectTo,
  startInStep = false,
}: {
  redirectTo: string | null;
  /** The address opened on a step (a reload inside one). */
  startInStep?: boolean;
}) {
  const form = useWindowForm();
  const [stage, setStage] = useState<SignInStage>(
    startInStep ? { kind: "email" } : { kind: "ways" },
  );
  // Counts the browser's own moves between the first screen and a step.
  const [turn, setTurn] = useState({ count: 0, inStep: startInStep });
  const first = stage.kind === "ways";

  useEffect(() => {
    const moved = () => {
      const inStep = addressInStep();
      setTurn((was) =>
        was.inStep === inStep ? was : { count: was.count + 1, inStep },
      );
      setStage(inStep ? { kind: "email" } : { kind: "ways" });
    };
    window.addEventListener("popstate", moved);
    return () => window.removeEventListener("popstate", moved);
  }, []);

  /** The ways in changed stage themselves: the address follows. */
  const follow = (next: SignInStage) => {
    const inStep = next.kind !== "ways";
    setStage(next);
    if (inStep === turn.inStep) return;
    setTurn((was) => ({ ...was, inStep }));
    if (inStep) {
      window.history.pushState(
        { [STEP_PUSHED]: true },
        "",
        addressWithStep(true),
      );
    } else if (window.history.state?.[STEP_PUSHED]) {
      // Opened from the first screen on this visit: it is the entry under.
      window.history.back();
    } else {
      window.history.replaceState(null, "", addressWithStep(false));
    }
  };

  const beside = first && form === "wide";
  const scene = first ? (
    <ChapterInUse
      className={
        beside
          ? "fr:max-h-full fr:w-dialog fr:shrink-0"
          : "fr:w-full fr:max-w-dialog fr:flex-1"
      }
    />
  ) : null;
  return (
    <Window>
      <main
        aria-label={first ? SIGN_IN_WORDS.label : signInStepWords(stage).title}
        className={
          beside
            ? "fr:relative fr:flex fr:min-h-0 fr:min-w-0 fr:flex-1 fr:items-center fr:justify-center fr:gap-12"
            : ONBOARDING_MAIN_CLASS
        }
      >
        <div
          className={cn(
            "fr:flex fr:min-h-0 fr:flex-col",
            beside
              ? "fr:w-dialog fr:max-w-full fr:shrink-0 fr:gap-8"
              : "fr:flex-1",
            first && !beside && "fr:items-center fr:gap-6 fr:py-4",
          )}
        >
          {first ? (
            <div className="fr:flex fr:shrink-0 fr:justify-center">
              <h1 className="fr:sr-only">{SIGN_IN_WORDS.label}</h1>
              <FrappLockup large />
            </div>
          ) : null}
          {beside ? null : scene}
          <div
            className={
              first
                ? "fr:flex fr:w-full fr:max-w-dialog fr:shrink-0 fr:flex-col fr:gap-3"
                : "fr:flex fr:min-h-0 fr:flex-1 fr:flex-col"
            }
          >
            <SignInWays
              key={turn.count}
              startWith={turn.inStep ? "email" : undefined}
              returnTo={redirectTo ?? "/"}
              disabled={redirectTo === null}
              returning
              screen="/sign-in"
              onStart={() => undefined}
              onSignedIn={() => {
                // A whole page load, so the app starts with the session.
                window.location.assign(redirectTo ?? "/");
              }}
              onStage={follow}
              step={drawStep}
            />
          </div>
        </div>
        {beside ? scene : null}
      </main>
    </Window>
  );
}

/** A step that asks something, as the page's own. */
function drawStep({ stage, body, onBack, busy }: SignInStep) {
  const { title, line } = signInStepWords(stage);
  return (
    <OnboardingStep
      title={title}
      line={line}
      // A send or a check in flight finishes first.
      onBack={() => {
        if (!busy) onBack();
      }}
      pinned={<div className="fr:flex fr:flex-col fr:gap-3">{body}</div>}
    />
  );
}
