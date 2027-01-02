"use client";

import { record } from "@repo/observability/identified-posthog";
import type { components } from "@repo/api-sdk";
import { isEveryoneRole } from "@repo/validation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createChapterQueryKeys } from "./chapter-query-keys";
import { useEmailCodeForm } from "./email-code-form";
import { onFirstTry, useFailedRead } from "./first-try";
import { CONTACT_EMAIL_FORM } from "./use-contact-email";
import { useActiveChapterId, useFrappClient } from "./use-frapp-client";

/**
 * The email a role keeps when its officer changes (#6598;
 * `spec/behavior/rbac.md` § A role's email): a Google account that opens the
 * role's folders in the chapter's Drive. It is a row on the role's page, once
 * the chapter has connected a folder, and for as long as the role keeps one.
 */
export const roleEmailKeys = createChapterQueryKeys("role-emails");

type RoleEmails = components["schemas"]["RoleEmailsDto"];
type RoleEmail = components["schemas"]["RoleEmailDto"];

export const ROLE_EMAIL_WORDS = {
  label: "Email",
  add: "Add",
  change: "Change email",
  remove: "Remove",
  removeTitle: "Remove this email?",
  refused: "Google won't share with this email",
  addTitle: (role: string) => `Add an email to ${role}`,
  changeTitle: (role: string) => `Change ${role}'s email`,
  line: "For this role's folders in Google Drive.",
  field: "Email",
  placeholder: "officer@example.com",
  saved: "Email added",
  more: (email: string) => `More for ${email}`,
  removeFailed: "Couldn't remove the email",
  readFailed: "Couldn't load its email",
} as const;

function useRoleEmails({ enabled }: { enabled: boolean }) {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useQuery({
    queryKey: roleEmailKeys.list(chapterId!),
    queryFn: async ({ signal }): Promise<RoleEmails> => {
      const { data, error } = await client.GET("/v1/roles/emails", { signal });
      if (error) throw error;
      return data;
    },
    enabled: enabled && !!chapterId,
    staleTime: 60_000,
  });
}

/** One role's email. Everyone has none: they have no inbox of their own. */
export function useRoleEmail(
  /** Null while the roles are still being read. */
  role: { id: string; system_key?: string | null } | null,
  /** Holds `roles:manage`, which the read asks for. */
  canManage: boolean,
) {
  const everyone = role !== null && isEveryoneRole(role);
  const emails = useRoleEmails({ enabled: canManage && !everyone });
  const failed = useFailedRead(emails);
  const read = everyone ? undefined : emails.data;
  const kept = read?.emails.find((each) => each.role_id === role?.id);
  return {
    /** Out for the first time, so the page it is on waits. */
    coming: onFirstTry(emails),
    failed: everyone ? null : failed,
    /** One can be added or changed: the chapter has a Drive folder. */
    offered: read?.offered ?? false,
    email: kept?.email ?? null,
    refused: kept?.refused ?? false,
  };
}

export type RoleEmailKept = ReturnType<typeof useRoleEmail>;

const recordAs = (action: "send" | "confirm" | "remove") => ({
  onSuccess: () => record("role-email", { action, ok: true }),
  onError: () => record("role-email", { action, ok: false }),
});

/** Changes one role's row in the list the page reads. */
function useRoleEmailWriter(roleId: string) {
  const chapterId = useActiveChapterId();
  const queryClient = useQueryClient();
  return (next: RoleEmail | null) => {
    if (!chapterId) return;
    queryClient.setQueryData<RoleEmails>(
      roleEmailKeys.list(chapterId),
      (current) =>
        current && {
          ...current,
          emails: [
            ...current.emails.filter((each) => each.role_id !== roleId),
            ...(next ? [next] : []),
          ],
        },
    );
  };
}

/** Adding it, or putting another in its place: the address, then its code. */
export function useRoleEmailForm({
  roleId,
  onSaved,
  sayFailed,
}: {
  roleId: string;
  onSaved: () => void;
  sayFailed: (line: string, again?: () => void) => void;
}) {
  const client = useFrappClient();
  const write = useRoleEmailWriter(roleId);
  const path = { path: { id: roleId } };
  const send = useMutation({
    mutationKey: ["role-email.send"],
    mutationFn: async (email: string) => {
      const { data, error } = await client.POST("/v1/roles/{id}/email", {
        params: path,
        body: { email },
      });
      if (error) throw error;
      return data;
    },
    ...recordAs("send"),
  });
  const confirmed = recordAs("confirm");
  const confirm = useMutation({
    mutationKey: ["role-email.confirm"],
    mutationFn: async (code: string) => {
      const { data, error } = await client.POST(
        "/v1/roles/{id}/email/confirm",
        { params: path, body: { code } },
      );
      if (error) throw error;
      return data;
    },
    onSuccess: (saved) => {
      confirmed.onSuccess();
      write(saved);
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

export function useRemoveRoleEmail(roleId: string) {
  const client = useFrappClient();
  const write = useRoleEmailWriter(roleId);
  const recorded = recordAs("remove");
  return useMutation({
    mutationKey: ["role-email.remove"],
    mutationFn: async () => {
      const { error } = await client.DELETE("/v1/roles/{id}/email", {
        params: { path: { id: roleId } },
      });
      if (error) throw error;
    },
    onSuccess: () => {
      recorded.onSuccess();
      write(null);
    },
    onError: recorded.onError,
  });
}
