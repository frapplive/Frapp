import { useState } from "react";
import { START_WORDS, TERMS_PROMPT_COPY } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { consumeRememberedInviteToken } from "@/lib/onboarding/invite-token";
import { useDeleteAccountDialog } from "../settings/delete-account-dialog";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { errorToast } from "@repo/ui/phone/toast";

/**
 * Out of this account, from the corner of a screen before the app: Settings
 * can't be reached from here, and Apple asks that an account made in the app
 * can be deleted in it (5.1.1(v), #2295).
 */
export function useLeaving() {
  const { email, signOut } = useAuthSession();
  const [busy, setBusy] = useState(false);
  const out = async () => {
    setBusy(true);
    // The remembered invite was this account's, not the next one's.
    consumeRememberedInviteToken();
    try {
      await signOut();
    } catch {
      errorToast({
        line: TERMS_PROMPT_COPY.signOutFailed,
        track: "start: sign out failed",
        retry: () => void out(),
      });
    } finally {
      setBusy(false);
    }
  };
  const deleting = useDeleteAccountDialog({ onDeleted: out });
  const menu: MenuEntry[] = [
    {
      label: START_WORDS.signOut,
      detail: email ?? undefined,
      icon: "leave",
      disabled: busy,
      onSelect: () => void out(),
    },
    {
      label: START_WORDS.deleteAccount,
      icon: "delete",
      danger: true,
      disabled: busy,
      onSelect: deleting.ask,
    },
  ];
  return { busy, out: () => void out(), menu, dialog: deleting.dialog };
}

export type Leaving = ReturnType<typeof useLeaving>;
