"use client";

import { useState } from "react";
import { codeOf } from "@repo/api-sdk";
import { REQUEST_VALIDATION_FAILED_CODE, toastLine } from "@repo/validation";
import { canTryAgain, errorCopy, sentRefusalOf } from "./error-copy";
import { useSendAgainCountdown } from "./sign-in";

/** What every such form says, whichever email it proves. */
export const EMAIL_CODE_WORDS = {
  /** Why a step's button can't be pressed yet. */
  emailNeeded: "Email needed",
  codeNeeded: "Code needed",
  wait: "Wait to resend",
  code: "6-digit code",
  resend: "Send a new code",
  another: "Use another email",
} as const;

/** What it says about its own email. */
export interface EmailCodeFormWords {
  /** The first step's button, and the second's. */
  send: string;
  confirm: string;
  notAnEmail: string;
  sendFailed: string;
  confirmFailed: string;
}

type Step<Input, Answer> = {
  mutateAsync: (input: Input) => Promise<Answer>;
  isPending: boolean;
};

/**
 * Proving an email address with a six-digit code, on both apps: the address,
 * then its code (a contact email, #8944; the school email an officer asks to
 * join a council with, #8916). What was typed wrong is said
 * on the field it was typed in; anything else goes to `sayFailed`.
 */
export function useEmailCodeForm({
  words,
  codeLength,
  refusals,
  isEmail,
  send,
  confirm,
  onConfirmed,
  sayFailed,
  starts = "",
}: {
  words: EmailCodeFormWords;
  codeLength: number;
  /** The API's own refusals, shown as sent: "contact_email.". */
  refusals: string;
  isEmail: (typed: string) => boolean;
  send: Step<string, { email: string; resend_after_seconds: number }>;
  confirm: Step<string, unknown>;
  onConfirmed: () => void;
  /** `again` where nothing on the step would do it again. */
  sayFailed: (line: string, again?: () => void) => void;
  /** An address to start from, there to be changed. */
  starts?: string;
}) {
  const [email, setEmail] = useState(starts);
  const [code, setCode] = useState("");
  /** Where the newest code went; `null` while the address is being typed. */
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Codes that were wrong, which a drawing of the boxes answers. */
  const [wrongCodes, setWrongCodes] = useState(0);
  const wait = useSendAgainCountdown(0);

  const failed = (cause: unknown, what: string, again?: () => void) => {
    const refusal = sentRefusalOf(cause, refusals);
    if (refusal) setError(refusal);
    else sayFailed(toastLine(what, errorCopy(cause, what)), again);
  };

  async function sendTo(address: string) {
    if (send.isPending) return;
    setError(null);
    try {
      const answer = await send.mutateAsync(address);
      setSentTo(answer.email);
      setCode("");
      wait.restart(answer.resend_after_seconds);
    } catch (cause) {
      // The address is all it sends, so a refused body is a refused address.
      if (codeOf(cause) === REQUEST_VALIDATION_FAILED_CODE) {
        setError(words.notAnEmail);
        return;
      }
      failed(cause, words.sendFailed);
    }
  }

  async function check(value: string) {
    if (confirm.isPending || value.length < codeLength) return;
    setError(null);
    try {
      await confirm.mutateAsync(value);
      // Nothing is waiting in an inbox, so another address can be sent to now.
      wait.restart(0);
      onConfirmed();
    } catch (cause) {
      // A dropped connection keeps the digits, to be sent again.
      const kept = canTryAgain(cause);
      failed(
        cause,
        words.confirmFailed,
        kept ? () => void check(value) : undefined,
      );
      if (!kept) {
        setCode("");
        setWrongCodes((count) => count + 1);
      }
    }
  }

  const typed = email.trim();
  return {
    sentTo,
    codeLength,
    email,
    setEmail: (next: string) => {
      setEmail(next);
      setError(null);
    },
    code,
    setCode: (next: string) => {
      setCode(next);
      setError(null);
    },
    error,
    /** Says what is wrong with the address, where the screen found it out. */
    refuse: setError,
    wrongCodes,
    /** Something typed that closing would lose. */
    changed: typed.length > 0,
    pending: send.isPending || confirm.isPending,
    checking: confirm.isPending,
    /** Seconds until a new code may be sent; 0 once it may. */
    wait: wait.seconds,
    /** The step's one main action. */
    main:
      sentTo === null
        ? {
            label: words.send,
            // The wait is the account's, so another address owes it too.
            unmet: !typed
              ? EMAIL_CODE_WORDS.emailNeeded
              : wait.seconds > 0
                ? EMAIL_CODE_WORDS.wait
                : null,
            press: () => {
              if (!typed || wait.seconds > 0) return;
              if (!isEmail(typed)) {
                setError(words.notAnEmail);
                return;
              }
              void sendTo(typed);
            },
          }
        : {
            label: words.confirm,
            unmet:
              code.length < codeLength ? EMAIL_CODE_WORDS.codeNeeded : null,
            press: () => void check(code),
          },
    check: (value: string) => void check(value),
    resend: () => {
      if (sentTo !== null) void sendTo(sentTo);
    },
    /** Back to the address, as it was typed. */
    useAnother: () => {
      setSentTo(null);
      setCode("");
      setError(null);
    },
    /** For the next time it opens. */
    reset: () => {
      setEmail("");
      setCode("");
      setSentTo(null);
      setError(null);
    },
  };
}

export type EmailCodeForm = ReturnType<typeof useEmailCodeForm>;
