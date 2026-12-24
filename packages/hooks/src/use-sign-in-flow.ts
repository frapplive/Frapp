"use client";

/**
 * Signing in, the same on web and the phone: Apple, Google, a code by email,
 * or a password. Each app passes how it asks its sign-in service (`calls`) and
 * draws what this says; which step comes next, what is said when one fails and
 * what may be tried again are decided here.
 *
 * A subpath export (`@repo/hooks/use-sign-in-flow`), like `./founding`.
 */

import { useRef, useState } from "react";
import type { ActionFailure } from "@repo/chat-core/failed-send-notice";
import { START_WORDS, toastLine } from "@repo/validation";
import {
  describeEmailCodeError,
  describeEmailSendError,
  describeOAuthStartError,
  describePasswordSignInError,
  EMAIL_CODE_COPY,
  EMAIL_CODE_LENGTH,
  EMAIL_RESEND_COOLDOWN_SECONDS,
  emailCooldownSeconds,
  isEmailNotConfirmed,
  refusedWhatWasTyped,
  SIGN_IN_FAILED,
} from "./auth-error-copy";
import { canTryAgain } from "./error-copy";
import { useSendAgainCountdown } from "./sign-in";
import type { RecordInviteStep } from "./use-invite-funnel";

export type SignInProvider = "apple" | "google";

/** How an app asks its sign-in service. Each throws what went wrong. */
export type SignInCalls = {
  /**
   * Opens Apple or Google, and answers once that is over: signed in or closed
   * on the phone, and on the web only if the page comes back from it, since
   * the buttons are held until then.
   */
  withProvider: (provider: SignInProvider) => Promise<void>;
  sendCode: (email: string) => Promise<void>;
  checkCode: (email: string, code: string) => Promise<void>;
  /** The code a password account's own sign-up email carried, sent again. */
  sendConfirmation: (email: string) => Promise<void>;
  withPassword: (email: string, password: string) => Promise<void>;
};

/**
 * Where sign-in stands: the ways in, the address (for a code, or with a
 * password), or the code that went to it. `confirm` is a password account
 * whose address was never confirmed.
 */
export type SignInStage = "ways" | "email" | "password" | "code";

/** What is being waited for, or null. */
type Doing = SignInProvider | "email" | "password" | "check" | "send" | null;

/** What went wrong, and what trying again would do. */
type Failed = ActionFailure & { again: "submit" | "check" | "send" };

export type SignInFlow = ReturnType<typeof useSignInFlow>;

/** A step's title and the line under it. The ways in have neither. */
export function signInSays({ stage, sent }: SignInFlow) {
  switch (stage) {
    case "ways":
      return null;
    case "email":
      return { title: START_WORDS.emailTitle, line: null };
    case "password":
      return { title: START_WORDS.passwordTitle, line: null };
    case "code": {
      const to = sent?.to ?? "";
      return sent?.confirm
        ? { title: START_WORDS.confirmTitle, line: START_WORDS.confirmLine(to) }
        : { title: START_WORDS.codeTitle, line: START_WORDS.codeLine(to) };
    }
  }
}

export function useSignInFlow({
  calls,
  onProviderFailed,
  onStart,
  onSignedIn,
  record,
  startAt = "ways",
}: {
  calls: SignInCalls;
  /** Apple or Google didn't open: said in a toast, never beside a field. */
  onProviderFailed: (line: string) => void;
  /** A way in was used: the flow notes it, so a return from it carries on. */
  onStart?: () => void;
  /** Signed in here. The phone hears of it from its session instead. */
  onSignedIn?: () => void;
  record?: RecordInviteStep;
  startAt?: "ways" | "email" | "password";
}) {
  const [stage, setStage] = useState<SignInStage>(startAt);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState<{ to: string; confirm: boolean } | null>(
    null,
  );
  const [code, setCodeShown] = useState("");
  /** The code as it is now, for what has been waiting while it was typed. */
  const typed = useRef("");
  const setCode = (next: string) => {
    typed.current = next;
    setCodeShown(next);
  };
  /** Codes that were wrong, which the house's door answers. */
  const [wrongCodes, setWrongCodes] = useState(0);
  const [doing, setDoing] = useState<Doing>(null);
  const [error, setError] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failed | null>(null);
  const wait = useSendAgainCountdown(0);

  const forget = () => {
    setError(null);
    setFailure(null);
  };
  const go = (next: SignInStage) => {
    forget();
    setStage(next);
  };
  /** The code step, for an address a code is on its way to. */
  const askForCode = (to: string, { confirm = false, seconds = 0 } = {}) => {
    setSent({ to, confirm });
    setCode("");
    wait.restart(seconds);
    go("code");
  };

  async function pick(provider: SignInProvider) {
    if (doing) return;
    setDoing(provider);
    onStart?.();
    record?.({ step: "sign-in-started", method: provider });
    try {
      await calls.withProvider(provider);
    } catch (caught) {
      onProviderFailed(describeOAuthStartError(caught));
    }
    setDoing(null);
  }

  /** Beside the field when what was typed was refused; else a toast. */
  const refuse = (caught: unknown, reason: string, what: string) => {
    if (refusedWhatWasTyped(caught)) setError(reason);
    else {
      setFailure({
        line: toastLine(what, reason),
        retry: canTryAgain(caught),
        again: "submit",
      });
    }
  };

  async function submit() {
    if (doing) return;
    const address = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(address)) {
      setError(EMAIL_CODE_COPY.invalidEmail);
      return;
    }
    const withPassword = stage === "password";
    if (withPassword && password === "") return;
    setDoing(withPassword ? "password" : "email");
    forget();
    onStart?.();
    try {
      if (withPassword) {
        record?.({ step: "sign-in-started", method: "password" });
        await calls.withPassword(address, password);
        onSignedIn?.();
      } else {
        await calls.sendCode(address);
        record?.({ step: "email-code-sent" });
        askForCode(address, { seconds: EMAIL_RESEND_COOLDOWN_SECONDS });
      }
    } catch (caught) {
      if (withPassword) {
        // Kept where the same one can be tried again.
        if (!canTryAgain(caught)) setPassword("");
        // No password gets past this: the code from the sign-up email does.
        if (isEmailNotConfirmed(caught)) askForCode(address, { confirm: true });
        else {
          refuse(caught, describePasswordSignInError(caught), SIGN_IN_FAILED);
        }
      } else {
        const seconds = emailCooldownSeconds(caught);
        // One went out under a minute ago; its code still works.
        if (seconds !== undefined) {
          askForCode(address, { seconds: Math.max(1, seconds) });
        } else {
          refuse(
            caught,
            describeEmailSendError(caught),
            EMAIL_CODE_COPY.sendFailed,
          );
        }
      }
    } finally {
      setDoing(null);
    }
  }

  async function check(digits: string) {
    if (doing || !sent) return;
    setDoing("check");
    forget();
    try {
      await calls.checkCode(sent.to, digits);
      record?.({ step: "email-code-verified" });
      onSignedIn?.();
    } catch (caught) {
      const { message, wrongCode } = describeEmailCodeError(caught);
      if (wrongCode) {
        setError(message);
        setCode("");
        setWrongCodes((count) => count + 1);
      } else {
        // The network or the server: the six digits stay, so trying again
        // sends the same ones.
        setFailure({
          line: toastLine(EMAIL_CODE_COPY.checkFailed, message),
          retry: true,
          again: "check",
        });
      }
    } finally {
      setDoing(null);
    }
  }

  async function sendAgain() {
    if (doing || !sent) return;
    setDoing("send");
    forget();
    let another = false;
    try {
      await (sent.confirm ? calls.sendConfirmation : calls.sendCode)(sent.to);
      another = true;
      setCode("");
      wait.restart(EMAIL_RESEND_COOLDOWN_SECONDS);
    } catch (caught) {
      const seconds = emailCooldownSeconds(caught);
      if (seconds !== undefined) wait.restart(Math.max(1, seconds));
      else {
        setFailure({
          line: toastLine(
            EMAIL_CODE_COPY.sendFailed,
            describeEmailSendError(caught),
          ),
          retry: canTryAgain(caught),
          again: "send",
        });
      }
    } finally {
      setDoing(null);
    }
    // The last email's code, typed while no other was on its way after all.
    if (!another && typed.current.length === EMAIL_CODE_LENGTH) {
      await check(typed.current);
    }
  }

  return {
    stage,
    /** What is being waited for: its button says so, and the rest hold. */
    doing,
    /** Beside the field, where it can be changed. */
    error,
    /** What a toast says, with Try again where that can help. */
    failure,
    tryAgain: () => {
      if (failure?.again === "check") void check(code);
      else if (failure?.again === "send") void sendAgain();
      else void submit();
    },
    pick: (provider: SignInProvider) => void pick(provider),
    withEmail: () => {
      record?.({ step: "sign-in-started", method: "email" });
      go("email");
    },
    withPassword: () => go("password"),
    email,
    typeEmail: (next: string) => {
      setEmail(next);
      forget();
    },
    password,
    typePassword: (next: string) => {
      setPassword(next);
      forget();
    },
    submit: () => void submit(),
    /** Where the code went, once it has. */
    sent,
    code,
    wrongCodes,
    typeCode: (next: string) => {
      // The digits being checked are the ones on the screen.
      if (doing === "check") return;
      setCode(next);
      forget();
      if (next.length === EMAIL_CODE_LENGTH) void check(next);
    },
    /** Until another email can go out. */
    seconds: wait.seconds,
    sendAgain: () => void sendAgain(),
    /**
     * One step back, or null at the ways in and while something is on its
     * way: leaving a check half done would sign someone in on another step.
     */
    back:
      doing !== null || stage === "ways"
        ? null
        : () => go(stage === "email" ? "ways" : "email"),
  };
}
