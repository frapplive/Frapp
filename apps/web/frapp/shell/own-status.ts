"use client";

import {
  useOwnStatusAt,
  useUpdateUserSettings,
  useUserSettings,
} from "@repo/hooks";
import {
  MEMBER_STATUS_LABEL,
  type MemberStatus,
} from "@repo/hooks/member-status";
import { awayWordFor } from "@repo/hooks/presence-status";
import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import { toast } from "../ui/toast";

/** The statuses a member sets, in the order the current app lists them. */
export const OWN_STATUSES: readonly MemberStatus[] = [
  "online",
  "idle",
  "dnd",
  "invisible",
];

/**
 * Your status, read and written in one place: the account menu at the foot
 * of the sidebar (R10MenuB) and your Profile (R9bStatus, #7437) both set it
 * through this, so they can't drift on what a pick writes or what a failure
 * says.
 *
 * `line` is what shows under your name: your own words if you wrote some,
 * else the status in a word. Away, the word comes first, so your line never
 * hides it (#6680).
 */
export function useOwnStatus() {
  const settings = useUserSettings();
  const own = useOwnStatusAt(settings.data ?? null);
  const update = useUpdateUserSettings();
  const status = own?.status ?? null;
  const away = awayWordFor(status);
  const line = own?.line
    ? away
      ? `${away} · ${own.line}`
      : own.line
    : status
      ? MEMBER_STATUS_LABEL[status]
      : "";
  const failed = () => toast({ line: OWN_PROFILE_WORDS.statusFailed });

  return {
    own,
    status,
    away,
    line,
    pending: update.isPending,
    /** A status until you change it. */
    setStatus: (next: MemberStatus) =>
      update.mutate(
        { status: next, status_expires_at: null },
        { onError: failed },
      ),
    /** Your own line, until `endsAt` (ISO) or until you clear it; `null` clears. */
    setLine: (text: string | null, endsAt: string | null) =>
      update.mutateAsync(
        text === null
          ? { custom_status: null, custom_status_expires_at: null }
          : { custom_status: text, custom_status_expires_at: endsAt },
      ),
  };
}
