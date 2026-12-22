"use client";

import { useState } from "react";
import { DIRECTORY_WORDS as WORDS } from "./directory-page";
import {
  inviteMenuActions,
  useEmailInvites,
  useRevokeInvite,
  type InviteMenuAction,
  type InvitedRow,
} from "./use-invites";
import type { Tell } from "./use-failure-line";

/** One entry of an Invited row's menu; each app adds its own icon by `action`. */
export type InvitedMenuAction = {
  action: InviteMenuAction;
  label: string;
  disabled?: boolean;
  danger?: boolean;
  onSelect: () => void;
};

/**
 * The Directory's Invited list (R15Directory) as web's and the phone's
 * `frapp/directory/invited-list.tsx` both work it: a row's menu copies the
 * link, sends an emailed invite again (the server retires the older one once
 * the new one is delivered) and takes it back, last and red, after asking.
 * Each app copies the link its own way (`copyLink`), and says a toast its
 * own way (`toast`, and `failedLine` for a write that broke).
 */
export function useInvitedList(say: {
  toast: Tell;
  failedLine: (title: string, error: unknown) => string;
  copyLink: (row: InvitedRow) => void;
}) {
  const [takingBack, setTakingBack] = useState<InvitedRow | null>(null);
  const revoke = useRevokeInvite();
  const resend = useEmailInvites();

  const sendAgain = (row: InvitedRow) =>
    resend.mutate(
      // Again with the roles it gave (#8315), by their current names.
      { role: row.role, extraRoles: row.extraRoles, emails: [row.email ?? ""] },
      {
        // The invite is made even when its email didn't go, which the
        // answer lists in `failed` rather than as an error.
        onSuccess: (answer) =>
          say.toast(
            answer.failed.length > 0
              ? WORDS.sendAgainFailed
              : WORDS.sentAgain(row.email ?? ""),
            answer.failed.length > 0 ? "failed" : undefined,
          ),
        onError: (error) =>
          say.toast(say.failedLine(WORDS.sendAgainFailed, error), "failed"),
      },
    );

  const what = takingBack
    ? takingBack.reusable
      ? null
      : (takingBack.email ?? WORDS.anInvite)
    : null;

  return {
    /** The row's menu, in order; a joined row has none. */
    actionsOf: (row: InvitedRow): InvitedMenuAction[] =>
      inviteMenuActions(row).map((action): InvitedMenuAction => {
        switch (action) {
          case "link":
            return {
              action,
              label: WORDS.copyLink,
              onSelect: () => say.copyLink(row),
            };
          case "again":
            return {
              action,
              label: WORDS.sendAgain,
              disabled: resend.isPending,
              onSelect: () => sendAgain(row),
            };
          default:
            return {
              action,
              label: WORDS.takeBack,
              danger: true,
              onSelect: () => setTakingBack(row),
            };
        }
      }),
    /** Asking before an invite is taken back. */
    asking: takingBack !== null,
    askTitle: what ? WORDS.takeBackTitle(what) : WORDS.takeBackLinkTitle,
    cancel: () => setTakingBack(null),
    revoking: revoke.isPending,
    takeBack: () => {
      if (!takingBack) return;
      revoke.mutate(takingBack.id, {
        onSuccess: () => {
          setTakingBack(null);
          say.toast(WORDS.takenBack);
        },
        onError: (error) =>
          say.toast(say.failedLine(WORDS.takeBackFailed, error), "failed"),
      });
    },
  };
}
