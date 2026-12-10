import {
  useOwnStatusAt,
  useUpdateUserSettings,
  useUserSettings,
} from "@repo/hooks";
import { ownStatusLine, type MemberStatus } from "@repo/hooks/member-status";
import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import { awayWordFor } from "@repo/hooks/presence-status";
import { toast } from "../ui/toast";

/** The statuses a member sets, in the order both apps list them. */
export const OWN_STATUSES: readonly MemberStatus[] = [
  "online",
  "idle",
  "dnd",
  "invisible",
];

/**
 * Your status, read and written for Profile's sheet (R9bPhones, "Setting
 * your status"). Web's `frapp/shell/own-status.ts`, which its account menu
 * and Profile share: the same writes and the same line under your name
 * (`ownStatusLine`).
 */
export function useOwnStatus() {
  const settings = useUserSettings();
  const own = useOwnStatusAt(settings.data ?? null);
  const update = useUpdateUserSettings();
  const status = own?.status ?? null;
  const away = awayWordFor(status);
  const failed = () => toast({ line: OWN_PROFILE_WORDS.statusFailed });
  return {
    own,
    status,
    away,
    line: ownStatusLine(own, away),
    pending: update.isPending,
    setStatus: (next: MemberStatus) =>
      update.mutate(
        { status: next, status_expires_at: null },
        { onError: failed },
      ),
    /** Rejects after saying so, so the sheet stays open on what was typed. */
    setLine: (text: string | null, endsAt: string | null) =>
      update
        .mutateAsync(
          text === null
            ? { custom_status: null, custom_status_expires_at: null }
            : { custom_status: text, custom_status_expires_at: endsAt },
        )
        .catch((error: unknown) => {
          failed();
          throw error;
        }),
  };
}
