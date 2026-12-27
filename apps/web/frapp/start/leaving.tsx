"use client";

import { START_WORDS, TERMS_PROMPT_COPY } from "@repo/validation";
import { useLeaveAccount } from "../gate/use-leave-account";
import type { MenuEntry } from "../ui/menu";
import { Symbol } from "@repo/ui/web/symbol";
import { errorToast } from "../ui/toast";

/**
 * Out of this account, from the corner of a page before the app, the web's
 * twin of the phone's `frapp/start/leaving.tsx`: someone with no chapter can't
 * reach Settings, and can still sign out or delete the account. Either ends
 * at the ways in.
 */
export function useLeaving(email: string | null) {
  const { signOut, askToDelete, leaving, confirmDialog } = useLeaveAccount({
    onFailed: (line, signOutFailed) =>
      errorToast(
        signOutFailed
          ? {
              line: TERMS_PROMPT_COPY.signOutFailed,
              track: "start: sign out failed",
              retry: out,
            }
          : {
              line,
              track: "start: delete account failed",
              // It asks again first, as the menu's row does.
              retry: askToDelete,
            },
      ),
  });
  const busy = leaving !== null;
  function out() {
    void signOut();
  }
  const menu: MenuEntry[] = [
    {
      label: START_WORDS.signOut,
      detail: email ?? undefined,
      icon: <Symbol name="leave" />,
      disabled: busy,
      onSelect: out,
    },
    {
      label: START_WORDS.deleteAccount,
      icon: <Symbol name="delete" />,
      danger: true,
      disabled: busy,
      onSelect: askToDelete,
    },
  ];
  return { busy, out, menu, dialog: confirmDialog };
}

export type Leaving = ReturnType<typeof useLeaving>;
