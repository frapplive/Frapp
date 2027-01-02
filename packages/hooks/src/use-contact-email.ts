"use client";

import {
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { record } from "@repo/observability/identified-posthog";
import {
  CONTACT_EMAIL_CODE_LENGTH,
  CONTACT_EMAIL_REFUSAL_COPY,
  CONTACT_EMAILS_MAX,
  emailReach,
  HIDDEN_BY_APPLE,
  isContactEmailAddress,
  preferredEmail,
  type EmailsOfUser,
} from "@repo/validation";
import { useEmailCodeForm } from "./email-code-form";
import { onFirstTry } from "./first-try";
import { ownEmailsOf } from "./own-profile";
import { ACCOUNT_PAGE_WORDS as WORDS } from "./settings-user-pages";
import { useFrappClient } from "./use-frapp-client";
import {
  currentUserIdOf,
  invalidateProfileReads,
  useCurrentUser,
} from "./use-user";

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
  const row = (email: string): ContactEmailRow => {
    const reach = emailReach(email);
    return {
      email,
      title: reach === "hidden" ? HIDDEN_BY_APPLE : email,
      preferred: email === preferred,
      canPrefer: email !== preferred && reach === "ok",
      canRemove: email !== user.email,
    };
  };
  return [
    // The stand-in of a sign-in that gave no address is no email.
    ...(emailReach(user.email) === "none" ? [] : [row(user.email)]),
    // One they added can become what they sign in with later.
    ...added.filter((email) => email !== user.email).map(row),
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
    /** Out for the first time, so what stands under it waits. */
    coming: onFirstTry(user),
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

/** Whose change it is, read as it is sent. */
const asker = (queryClient: QueryClient) => ({
  userId: currentUserIdOf(queryClient.getQueryData(["user", "me"])),
});

/**
 * Your row, and every list that shows your address. Only over the same
 * account's row, as `useUpdateUser` does: an answer can land after a sign-out.
 */
function saved(
  queryClient: QueryClient,
  answer: Saved,
  { userId }: ReturnType<typeof asker>,
) {
  const { contact_email, contact_emails } = answer;
  queryClient.setQueryData(["user", "me"], (old: unknown) =>
    old && userId !== null && currentUserIdOf(old) === userId
      ? { ...old, contact_email, contact_emails }
      : old,
  );
  void invalidateProfileReads(queryClient);
}

const recordAs = (action: "send" | "confirm" | "prefer" | "remove") => ({
  onSuccess: () => record("contact-email", { action, ok: true }),
  onError: () => record("contact-email", { action, ok: false }),
});

export function usePreferContactEmail() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const recorded = recordAs("prefer");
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
    onMutate: () => asker(queryClient),
    onSuccess: (answer, _email, from) => {
      recorded.onSuccess();
      saved(queryClient, answer, from);
    },
    onError: recorded.onError,
  });
}

export function useRemoveContactEmail() {
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const recorded = recordAs("remove");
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
    onMutate: () => asker(queryClient),
    onSuccess: (answer, _email, from) => {
      recorded.onSuccess();
      saved(queryClient, answer, from);
    },
    onError: recorded.onError,
  });
}

/**
 * What every form with a contact email's code says and checks. A role's email
 * (`use-role-emails.ts`) is proved by the same codes.
 */
export const CONTACT_EMAIL_FORM = {
  words: {
    send: WORDS.contactEmailSendCode,
    confirm: WORDS.contactEmailConfirm,
    notAnEmail: CONTACT_EMAIL_REFUSAL_COPY.invalid,
    sendFailed: WORDS.contactEmailSendFailed,
    confirmFailed: WORDS.contactEmailConfirmFailed,
  },
  codeLength: CONTACT_EMAIL_CODE_LENGTH,
  refusals: "contact_email.",
  isEmail: isContactEmailAddress,
} as const;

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
    onMutate: () => asker(queryClient),
    onSuccess: (answer, _code, from) => {
      confirmed.onSuccess();
      saved(queryClient, answer, from);
    },
    onError: confirmed.onError,
  });

  return useEmailCodeForm({
    ...CONTACT_EMAIL_FORM,
    send,
    confirm,
    onConfirmed: onSaved,
    sayFailed,
  });
}
