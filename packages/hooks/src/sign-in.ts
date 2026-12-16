import { useCallback, useEffect, useState } from "react";
import { EMAIL_CODE_LENGTH, EMAIL_CODE_COPY } from "./auth-error-copy";

/**
 * Sign-in in the new Frapp (Cutover 4.6, #6564): the words and the small
 * rules web's `/sign-in` and the phone's `/x/sign-in` both draw, so the two
 * say the same thing. Boards: `M-Phone` 1, `N-PhoneStates` 1 and 4, and the
 * "Jordan, new phone" lane of `O-Paths` (`spec/ui/reference/onboarding/`).
 * The ways in themselves (Apple, Google, Email me a code, the Terms line)
 * are `JOIN_WORDS`', shared with the invite.
 */
export const SIGN_IN_WORDS = {
  /** Frapp speaking, before it knows the chapter: the gold eyebrow. */
  eyebrow: "Frapp",
  /**
   * The title, by where the member is signing in (`M-Phone` 1; the desktop
   * app's first launch in `N-WebDesktop`). A browser is neither a phone nor
   * a computer of the member's own, so it says the browser.
   */
  title: {
    phone: "Your chapter, on this phone.",
    computer: "Your chapter, on this computer.",
    browser: "Your chapter, in this browser.",
  },
  /** The dashed row above the panel: an invite link copied before the app. */
  joining: "Joining a chapter?",
  paste: "Paste",
  /** Android: Apple, for an account made on an iPhone, tucked behind this. */
  otherWays: "Other ways to sign in",
  /** Today's password accounts, tucked under the ways in. */
  havePassword: "Have a password?",
  /**
   * Today's password sign-up, kept reachable from the new sign-in until
   * Paul decides whether it goes (#6564).
   */
  passwordSignUp: "Create an account with a password",
  passwordLabel: "Password",
  signIn: "Sign in",

  /** The email code, in place of the title (`N-PhoneStates` 1). */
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

/** Where a member is signing in, for the title. */
export type SignInPlace = keyof typeof SIGN_IN_WORDS.title;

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
