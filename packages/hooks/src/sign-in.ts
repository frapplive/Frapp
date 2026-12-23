import { useCallback, useEffect, useState } from "react";
import { EMAIL_CODE_LENGTH, EMAIL_CODE_COPY } from "./auth-error-copy";

/**
 * Sign-in in the new Frapp (Cutover 4.6, #6564; redrawn in #8311): the
 * words and the small rules web's `/sign-in` and the phone's `/sign-in` both
 * draw, so the two say the same thing. The first screen's picture is
 * `FIRST_SCREEN_SCENE` in `@repo/validation`.
 * The ways in themselves (Apple, Google, email, the Terms line)
 * are `JOIN_WORDS`', shared with the invite.
 */
export const SIGN_IN_WORDS = {
  /** Frapp's name beside its mark, and what the mark is read by. */
  eyebrow: "Frapp",
  /** What the first screen is, for a screen reader: it has no title. */
  label: "Sign in to Frapp",
  /** Android: Apple, for an account made on an iPhone, tucked behind this. */
  otherWays: "Other ways to sign in",
  /** Today's password accounts, tucked under the address. */
  havePassword: "Have a password?",
  passwordLabel: "Password",
  signIn: "Sign in",

  /** The address, a step of its own (#8311). */
  emailTitle: "What's your email?",
  passwordTitle: "Sign in with your password.",
  /** The email code, the step after it (`N-PhoneStates` 1). */
  codeTitle: "Check your email.",
  codeLine: (masked: string) =>
    `We sent a ${EMAIL_CODE_LENGTH}-digit code to ${masked}`,
  /** A password account whose address was never confirmed. */
  confirmTitle: "Confirm your email.",
  confirmLine: (masked: string) => EMAIL_CODE_COPY.unconfirmed(masked),
  sendAgainIn: (seconds: number) => `Send again in ${countdownClock(seconds)}`,
  sendAgain: "Send again",
  /** After a check that failed for a reason other than a wrong code. */
  tryAgain: "Try again",

  /** The API stopped taking the session (an account deleted elsewhere). */
  sessionEnded:
    "You've been signed out. This account no longer exists or its session ended.",

  /** Signed in with an Apple address Frapp's chapter never saw (#5775). */
  relayTitle: "This account has no chapter yet.",
  signedInAs: (email: string) => `Signed in as ${email}`,
  relayCardTitle: "Apple hid your email",
  relayCardLine:
    "Your chapter knows you by another address. Sign in the way you did before, or paste your chapter's link.",
  signInAnotherWay: "Sign in another way",
} as const;

/**
 * Where the ways in stand: the buttons, an address being typed (for a code
 * or with a password), or the code that went to it.
 */
export type SignInStage =
  | { kind: "ways" }
  | { kind: "email" }
  | { kind: "password" }
  | { kind: "code"; email: string; confirm: boolean };

/** A stage that asks something, which sign-in gives a screen of its own. */
export type SignInStepStage = Exclude<SignInStage, { kind: "ways" }>;

/** The title of a step and the line under it, the same on web and the phone. */
export function signInStepWords(stage: SignInStepStage): {
  title: string;
  line: string | null;
} {
  if (stage.kind === "email") {
    return { title: SIGN_IN_WORDS.emailTitle, line: null };
  }
  if (stage.kind === "password") {
    return { title: SIGN_IN_WORDS.passwordTitle, line: null };
  }
  const masked = maskEmail(stage.email);
  return stage.confirm
    ? {
        title: SIGN_IN_WORDS.confirmTitle,
        line: SIGN_IN_WORDS.confirmLine(masked),
      }
    : { title: SIGN_IN_WORDS.codeTitle, line: SIGN_IN_WORDS.codeLine(masked) };
}

/**
 * An address as the code step shows it: the first letter, three dots, and
 * the domain, so a screen over a shoulder doesn't read it out
 * (`N-PhoneStates` 1: "j•••@state.edu"). Anything without an `@` is shown
 * as it was given.
 */
export function maskEmail(email: string): string {
  const address = email.trim();
  const at = address.lastIndexOf("@");
  if (at < 1) return address;
  return `${address[0]}•••${address.slice(at)}`;
}

/**
 * Apple's Hide My Email (#5775): an account signed in with Apple whose
 * address is the relay Apple made up, which no chapter's invite or roster
 * knows.
 */
export function isApplePrivateRelay(email: string | null | undefined): boolean {
  return /@privaterelay\.appleid\.com$/i.test(email?.trim() ?? "");
}

/** "0:42", as the boards count a wait down. */
export function countdownClock(seconds: number): string {
  const whole = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/**
 * The seconds before Send again is offered, counting down from `initial`,
 * and `restart` for after a new email goes out (GoTrue allows one a minute).
 * Zero means it can be sent. Counted from a deadline, not by ticks, so time
 * spent in Mail (an app in the background, a suspended tab) still counts.
 */
export function useSendAgainCountdown(
  initial: number,
  now: () => number = Date.now,
): {
  seconds: number;
  restart: (seconds: number) => void;
} {
  const [until, setUntil] = useState(() => now() + Math.max(0, initial) * 1000);
  // A tick only makes the hook read the clock again; the seconds are always
  // what is left until the deadline.
  const [, setTick] = useState(0);
  const seconds = Math.max(0, Math.ceil((until - now()) / 1000));
  const waiting = seconds > 0;
  useEffect(() => {
    if (!waiting) return undefined;
    const timer = setInterval(() => setTick((tick) => tick + 1), 1000);
    return () => clearInterval(timer);
  }, [waiting, until]);
  const restart = useCallback(
    (next: number) => setUntil(now() + Math.max(0, next) * 1000),
    [now],
  );
  return { seconds, restart };
}
