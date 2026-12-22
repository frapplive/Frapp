import { useState } from "react";
import { useDeleteAccount } from "@repo/hooks";
import { DELETE_ACCOUNT_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { errorToast } from "../ui/toast";

/**
 * Delete account, asked first (`DELETE_ACCOUNT_WORDS`): Settings › Account,
 * and the join screen for an account with no chapter, which can't reach
 * Settings (Apple 5.1.1(v), #2295). `onDeleted` signs out; it runs even if
 * the screen has gone, which is why the delete is `mutateAsync`
 * (`lib/account/delete-account-prompt.ts` says why).
 */
export function useDeleteAccountDialog({
  onDeleted,
}: {
  onDeleted: () => Promise<unknown> | void;
}) {
  const deleteAccount = useDeleteAccount();
  const [asking, setAsking] = useState(false);

  async function confirm() {
    try {
      await deleteAccount.mutateAsync();
      setAsking(false);
      await onDeleted();
    } catch {
      errorToast({
        line: `${DELETE_ACCOUNT_WORDS.failedTitle}. ${DELETE_ACCOUNT_WORDS.failedLine}`,
      });
    }
  }

  const dialog = (
    <Dialog
      open={asking}
      title={DELETE_ACCOUNT_WORDS.title}
      line={DELETE_ACCOUNT_WORDS.line}
      onClose={() => setAsking(false)}
      actions={
        <>
          <Button
            size="base"
            label={DELETE_ACCOUNT_WORDS.cancel}
            onPress={() => setAsking(false)}
          />
          <Button
            size="base"
            variant="danger"
            label={DELETE_ACCOUNT_WORDS.confirm}
            pending={deleteAccount.isPending}
            onPress={() => void confirm()}
          />
        </>
      }
    />
  );

  return { ask: () => setAsking(true), dialog };
}
