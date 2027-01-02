import { useState } from "react";
import { useDeleteAccount } from "@repo/hooks";
import { DELETE_ACCOUNT_WORDS } from "@repo/validation";
import { backworkDropNotice } from "@/lib/backwork/session";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { errorToast } from "@repo/ui/phone/toast";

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
  const [dropLine, setDropLine] = useState<string | null>(null);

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
      line={[DELETE_ACCOUNT_WORDS.line, dropLine].filter(Boolean).join(" ")}
      onClose={() => setAsking(false)}
      actions={
        <>
          <Button
            label={DELETE_ACCOUNT_WORDS.cancel}
            onPress={() => setAsking(false)}
          />
          <Button
            variant="danger"
            label={DELETE_ACCOUNT_WORDS.confirm}
            pending={deleteAccount.isPending}
            onPress={() => void confirm()}
          />
        </>
      }
    />
  );

  return {
    ask: () => {
      setDropLine(backworkDropNotice("delete-account"));
      setAsking(true);
    },
    dialog,
  };
}
