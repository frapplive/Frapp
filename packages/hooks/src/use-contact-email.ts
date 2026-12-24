"use client";

import { useState } from "react";
import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { codeOf } from "@repo/api-sdk";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import {
  CONTACT_EMAIL_CODE_LENGTH,
  CONTACT_EMAIL_REFUSAL_COPY,
  CONTACT_EMAILS_MAX,
  emailReach,
  HIDDEN_BY_APPLE,
  isContactEmailAddress,
  preferredEmail,
  REQUEST_VALIDATION_FAILED_CODE,
  toastLine,
  type EmailsOfUser,
} from "@repo/validation";
import { canTryAgain, errorCopy, sentRefusalOf } from "./error-copy";
import { ownEmailsOf } from "./own-profile";
import { ACCOUNT_PAGE_WORDS as WORDS } from "./settings-user-pages";
import { useSendAgainCountdown } from "./sign-in";
import { useFrappClient } from "./use-frapp-client";
import { useCurrentUser } from "./use-user";

/**
 * The emails a member shares with their chapters (#8944), Settings › Account
 * on both apps: the one they sign in with, and any they add, each proved by a
 * six-digit code. One is preferred, which is the one everyone writes to.
 * None that they add signs anyone in.
 */

/** One of your emails, as its row shows it. */
export interface ContactEmailRow {
  /** The address, which every change names it by. */
  email: string;
  /** What the row says: the address, or why it can't be shown. */
  title: string;
  preferred: boolean;
  /** Another one that people can write to. */
  canPrefer: boolean;
  /** One you added; the sign-in email stays. */
  canRemove: boolean;
}

/** Sign-in email first, then the added ones as they were added. */
export function contactEmailRows(user: EmailsOfUser): ContactEmailRow[] {
  const preferred = preferredEmail(user);
  const added = user.contact_emails ?? [];
  const row = (email: string, canRemove: boolean): ContactEmailRow => {
    const reach = emailReach(email);
    return {
      email,
      title: reach === "hidden" ? HIDDEN_BY_APPLE : email,
      preferred: email === preferred,
      canPrefer: email !== preferred && reach === "ok",
      canRemove,
    };
  };
  return [
    // The stand-in of a sign-in that gave no address is no email.
    ...(emailReach(user.email) === "none" || added.includes(user.email)
      ? []
      : [row(user.email, false)]),
    ...added.map((email) => row(email, true)),
  ];
}

export function useContactEmails() {
  const user = useCurrentUser();
  const emails = ownEmailsOf(user.data);
  return {
    status: user.data
      ? ("ready" as const)
      : user.isError
        ? ("error" as const)
        : ("loading" as const),
    error: user.error,
    retry: () => void user.refetch(),
    rows: emails ? contactEmailRows(emails) : [],
    /** Why no more can be added, or null. */
    full:
      (emails?.contact_emails?.length ?? 0) >= CONTACT_EMAILS_MAX
        ? WORDS.contactEmailsFull
        : null,
  };
}

/** What each change answers with: the emails you added, and the choice. */
type Saved = { contact_email: string | null; contact_emails: string[] };

/** Your row, and the lists that show your address to your chapter. */
function saved(queryClient: QueryClient, answer: Saved) {
  const { contact_email, contact_emails } = answer;
  queryClient.setQueryData(["user", "me"], (old: unknown) =>
    old && typeof old === "object"
      ? { ...old, contact_email, contact_emails }
      : old,
  );
  void queryClient.invalidateQueries({ queryKey: ["user", "me"], exact: true });
  void queryClient.invalidateQueries({ queryKey: ["members"] });
}

const recordAs = (action: "send" | "confirm" | "prefer" | "remove") => ({
  onSuccess: () => captureUiEvent("contact-email", { action, ok: true }),
  onError: () => captureUiEvent("contact-email", { action, ok: false }),
});

export function usePreferContactEmail() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const record = recordAs("prefer");
  return useMutation({
    mutationKey: ["contact-email.prefer"],
    mutationFn: async (email: string) => {
      const { data, error } = await client.PUT(
        "/v1/users/me/contact-emails/preferred",
        { body: { email } },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: (answer) => {
      record.onSuccess();
      saved(queryClient, answer);
    },
    onError: record.onError,
  });
}

export function useRemoveContactEmail() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const record = recordAs("remove");
  return useMutation({
    mutationKey: ["contact-email.remove"],
    mutationFn: async (email: string) => {
      const { data, error } = await client.POST(
        "/v1/users/me/contact-emails/remove",
        { body: { email } },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: (answer) => {
      record.onSuccess();
      saved(queryClient, answer);
    },
    onError: record.onError,
  });
}

/**
 * Adding one: the address, then its code. What was typed wrong is
 * said on the field it was typed in; anything else is the app's toast.
 */
export function useContactEmailForm({
  onSaved,
  sayFailed,
}: {
  onSaved: () => void;
  sayFailed: (line: string) => void;
}) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  /** Where the newest code went; `null` while the address is being typed. */
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wait = useSendAgainCountdown(0);

  const send = useMutation({
    mutationKey: ["contact-email.send"],
    mutationFn: async (address: string) => {
      const { data, error: refused } = await client.POST(
        "/v1/users/me/contact-emails",
        { body: { email: address } },
      );
      if (refused) throw refused;
      return data;
    },
    ...recordAs("send"),
  });
  const confirmed = recordAs("confirm");
  const confirm = useMutation({
    mutationKey: ["contact-email.confirm"],
    mutationFn: async (value: string) => {
      const { data, error: refused } = await client.POST(
        "/v1/users/me/contact-emails/confirm",
        { body: { code: value } },
      );
      if (refused) throw refused;
      return data;
    },
    onSuccess: (answer) => {
      confirmed.onSuccess();
      saved(queryClient, answer);
    },
    onError: confirmed.onError,
  });

  const failed = (cause: unknown, what: string) => {
    const refusal = sentRefusalOf(cause, "contact_email.");
    if (refusal) setError(refusal);
    else sayFailed(toastLine(what, errorCopy(cause, what)));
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
        setError(CONTACT_EMAIL_REFUSAL_COPY.invalid);
        return;
      }
      failed(cause, WORDS.contactEmailSendFailed);
    }
  }

  async function check(value: string) {
    if (confirm.isPending || value.length < CONTACT_EMAIL_CODE_LENGTH) return;
    setError(null);
    try {
      await confirm.mutateAsync(value);
      onSaved();
    } catch (cause) {
      failed(cause, WORDS.contactEmailConfirmFailed);
      // A dropped connection keeps the digits, so Confirm sends them again.
      if (!canTryAgain(cause)) setCode("");
    }
  }

  const typed = email.trim();
  return {
    sentTo,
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
            label: WORDS.contactEmailSendCode,
            // The wait is the account's, so another address owes it too.
            unmet: !typed
              ? WORDS.contactEmailNeeded
              : wait.seconds > 0
                ? WORDS.contactEmailWait
                : null,
            press: () => {
              if (!typed || wait.seconds > 0) return;
              if (!isContactEmailAddress(typed)) {
                setError(CONTACT_EMAIL_REFUSAL_COPY.invalid);
                return;
              }
              void sendTo(typed);
            },
          }
        : {
            label: WORDS.contactEmailConfirm,
            unmet:
              code.length < CONTACT_EMAIL_CODE_LENGTH
                ? WORDS.contactEmailCodeNeeded
                : null,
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
