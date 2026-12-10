"use client";

import { useState } from "react";
import { useDeleteAccount } from "@repo/hooks";
import { DELETE_ACCOUNT_WORDS } from "@repo/validation";
import { bulkDropNotice } from "@/lib/backwork-bulk/session";
import { signOutCurrentSession } from "@/lib/auth/session";
import { SIGN_IN_PATH } from "../routes";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";

/**
 * The two ways out of the app for good or for now: signing out, and deleting
 * the account. A gate offers both, because an account that will not pass it
 * must still be able to leave. Each ends on the sign-in page by a full page
 * load, so nothing of the session stays in memory.
 */
export function useLeaveAccount({
  onFailed,
}: {
  /** Says what failed, in the gate's own error line. */
  onFailed: (line: string, signOutFailed?: boolean) => void;
}) {
  const deleteAccount = useDeleteAccount();
  const [asking, setAsking] = useState(false);
  // What Bulk upload would drop with the account, read as the question opens
  // (#3499), as today's Delete account says it.
  const [dropLine, setDropLine] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<"sign-out" | "delete" | null>(null);

  async function signOut() {
    setLeaving("sign-out");
    try {
      await signOutCurrentSession();
      window.location.assign(SIGN_IN_PATH);
    } catch {
      setLeaving(null);
      onFailed("", true);
    }
  }

  async function deleteForGood() {
    setAsking(false);
    setLeaving("delete");
    try {
      await deleteAccount.mutateAsync();
    } catch {
      setLeaving(null);
      onFailed(
        `${DELETE_ACCOUNT_WORDS.failedTitle}. ${DELETE_ACCOUNT_WORDS.failedLine}`,
      );
      return;
    }
    try {
      await signOutCurrentSession();
    } catch {
      // The account is gone, so the session is dead whether or not this
      // tab managed to drop its copy; the sign-in page is still the place.
    }
    window.location.assign(SIGN_IN_PATH);
  }

  const confirmDialog = (
    <Dialog
      open={asking}
      onOpenChange={setAsking}
      title={DELETE_ACCOUNT_WORDS.title}
      line={
        dropLine
          ? `${DELETE_ACCOUNT_WORDS.line} ${dropLine}`
          : DELETE_ACCOUNT_WORDS.line
      }
      actions={
        <>
          <Button size="small" onClick={() => setAsking(false)}>
            {DELETE_ACCOUNT_WORDS.cancel}
          </Button>
          <Button
            size="small"
            variant="danger"
            onClick={() => void deleteForGood()}
          >
            {DELETE_ACCOUNT_WORDS.confirm}
          </Button>
        </>
      }
    />
  );

  return {
    signOut,
    askToDelete: () => {
      setDropLine(bulkDropNotice("delete-account"));
      setAsking(true);
    },
    leaving,
    confirmDialog,
  };
}
