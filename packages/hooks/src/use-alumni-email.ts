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
  ALUMNI_EMAIL_CODE_LENGTH,
  ALUMNI_EMAIL_REFUSAL_COPY,
  isAlumniEmailAddress,
  REQUEST_VALIDATION_FAILED_CODE,
  toastLine,
} from "@repo/validation";
import { canTryAgain, errorCopy, sentRefusalOf } from "./error-copy";
import { ACCOUNT_PAGE_WORDS as WORDS } from "./settings-user-pages";
import { useSendAgainCountdown } from "./sign-in";
import { useFrappClient } from "./use-frapp-client";
import { useCurrentUser } from "./use-user";

/**
 * The email for after graduation (#8922), Settings › Account on both apps:
 * an address a member gives beside the one they sign in with, proved by a
 * six-digit code. Once they are an alumnus their chapters see it in the
 * sign-in email's place. It never signs anyone in.
 */

/** `alumni_email` off a `/v1/users/me` row, which carries no response type. */
function alumniEmailOf(data: unknown): string | null {
  const raw =
    data && typeof data === "object"
      ? (data as { alumni_email?: unknown }).alumni_email
      : null;
  return typeof raw === "string" && raw ? raw : null;
}

export function useAlumniEmail() {
  const user = useCurrentUser();
  return {
    status: user.data
      ? ("ready" as const)
      : user.isError
        ? ("error" as const)
        : ("loading" as const),
    error: user.error,
    retry: () => void user.refetch(),
    email: alumniEmailOf(user.data),
  };
}

/** Your row, and the lists that show your address to your chapter. */
function saved(queryClient: QueryClient, alumni_email: string | null) {
  queryClient.setQueryData(["user", "me"], (old: unknown) =>
    old && typeof old === "object" ? { ...old, alumni_email } : old,
  );
  void queryClient.invalidateQueries({ queryKey: ["user", "me"], exact: true });
  void queryClient.invalidateQueries({ queryKey: ["members"] });
}

const recordAs = (action: "send" | "confirm" | "remove") => ({
  onSuccess: () => captureUiEvent("alumni-email", { action, ok: true }),
  onError: () => captureUiEvent("alumni-email", { action, ok: false }),
});

export function useRemoveAlumniEmail() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const record = recordAs("remove");
  return useMutation({
    mutationKey: ["alumni-email.remove"],
    mutationFn: async () => {
      const { error } = await client.DELETE("/v1/users/me/alumni-email");
      if (error) throw error;
    },
    onSuccess: () => {
      record.onSuccess();
      saved(queryClient, null);
    },
    onError: record.onError,
  });
}

/**
 * Adding or changing it: the address, then its code. What was typed wrong is
 * said on the field it was typed in; anything else is the app's toast.
 */
export function useAlumniEmailForm({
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
    mutationKey: ["alumni-email.send"],
    mutationFn: async (address: string) => {
      const { data, error: refused } = await client.POST(
        "/v1/users/me/alumni-email",
        { body: { email: address } },
      );
      if (refused) throw refused;
      return data;
    },
    ...recordAs("send"),
  });
  const confirmed = recordAs("confirm");
  const confirm = useMutation({
    mutationKey: ["alumni-email.confirm"],
    mutationFn: async (value: string) => {
      const { data, error: refused } = await client.POST(
        "/v1/users/me/alumni-email/confirm",
        { body: { code: value } },
      );
      if (refused) throw refused;
      return data;
    },
    onSuccess: (answer) => {
      confirmed.onSuccess();
      saved(queryClient, answer.alumni_email);
    },
    onError: confirmed.onError,
  });

  const failed = (cause: unknown, what: string) => {
    const refusal = sentRefusalOf(cause, "alumni_email.");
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
        setError(ALUMNI_EMAIL_REFUSAL_COPY.invalid);
        return;
      }
      failed(cause, WORDS.alumniEmailSendFailed);
    }
  }

  async function check(value: string) {
    if (confirm.isPending || value.length < ALUMNI_EMAIL_CODE_LENGTH) return;
    setError(null);
    try {
      await confirm.mutateAsync(value);
      onSaved();
    } catch (cause) {
      failed(cause, WORDS.alumniEmailConfirmFailed);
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
            label: WORDS.alumniEmailSendCode,
            // The wait is the account's, so another address owes it too.
            unmet: !typed
              ? WORDS.alumniEmailNeeded
              : wait.seconds > 0
                ? WORDS.alumniEmailWait
                : null,
            press: () => {
              if (!typed || wait.seconds > 0) return;
              if (!isAlumniEmailAddress(typed)) {
                setError(ALUMNI_EMAIL_REFUSAL_COPY.invalid);
                return;
              }
              void sendTo(typed);
            },
          }
        : {
            label: WORDS.alumniEmailConfirm,
            unmet:
              code.length < ALUMNI_EMAIL_CODE_LENGTH
                ? WORDS.alumniEmailCodeNeeded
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
