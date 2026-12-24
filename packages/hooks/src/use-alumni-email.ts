"use client";

import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import {
  ALUMNI_EMAIL_CODE_LENGTH,
  ALUMNI_EMAIL_REFUSAL_COPY,
  isAlumniEmailAddress,
} from "@repo/validation";
import { useEmailCodeForm } from "./email-code-form";
import { ACCOUNT_PAGE_WORDS as WORDS } from "./settings-user-pages";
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

/** Adding or changing it: the address, then its code. */
export function useAlumniEmailForm({
  onSaved,
  sayFailed,
}: {
  onSaved: () => void;
  sayFailed: (line: string) => void;
}) {
  const client = useFrappClient();
  const queryClient = useQueryClient();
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

  return useEmailCodeForm({
    words: {
      send: WORDS.alumniEmailSendCode,
      confirm: WORDS.alumniEmailConfirm,
      notAnEmail: ALUMNI_EMAIL_REFUSAL_COPY.invalid,
      sendFailed: WORDS.alumniEmailSendFailed,
      confirmFailed: WORDS.alumniEmailConfirmFailed,
    },
    codeLength: ALUMNI_EMAIL_CODE_LENGTH,
    refusals: "alumni_email.",
    isEmail: isAlumniEmailAddress,
    send,
    confirm,
    onConfirmed: onSaved,
    sayFailed,
  });
}
