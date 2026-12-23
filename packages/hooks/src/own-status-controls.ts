import { canTryAgain, failureLine } from "./error-copy";
import { onFirstTry } from "./first-try";
import {
  ownStatusLine,
  ownStatusUntil,
  untilLabel,
  type MemberStatus,
  type OwnStatus,
} from "./member-status";
import { OWN_PROFILE_WORDS } from "./own-profile";
import { awayWordFor } from "./presence-status";
import type {
  useUpdateUserSettings,
  useUserSettings,
} from "./use-notifications";
import type { useOwnStatusAt } from "./use-own-status-at";
import type { Tell } from "./use-failure-line";

/** The statuses a member sets, in the order both apps list them. */
export const OWN_STATUSES: readonly MemberStatus[] = [
  "online",
  "idle",
  "dnd",
  "invisible",
];

/**
 * Your status, read and written the same way on web (the account menu,
 * R10MenuB, and your Profile, R9bStatus, #7437) and on the phone (Profile's
 * sheet, R9bPhones), so they can't drift on what a pick writes or what a
 * failure says. Each app reads `own` (`useOwnStatusAt`) and `update`
 * (`useUpdateUserSettings`) and shows the failure in its own toast.
 *
 * `line` is what shows under your name: your own words if you wrote some,
 * else the status in a word. Away, the word comes first, so your line never
 * hides it (#6680).
 */
export function ownStatusControls({
  own,
  update,
  say,
  clear,
}: {
  own: OwnStatus | null;
  update: ReturnType<typeof useUpdateUserSettings>;
  /** Shows a line in the app's toast. */
  say: Tell;
  /** Takes down what `say` said failed: a newer pick replaces it. */
  clear: () => void;
}) {
  const status = own?.status ?? null;
  const away = awayWordFor(status);
  // The promise, not `mutate`'s own `onError`: that one is dropped once the
  // phone's sheet closes, and the failure would never be said.
  const setStatus = (next: MemberStatus, endsAt: string | null = null) => {
    clear();
    update
      .mutateAsync({ status: next, status_expires_at: endsAt })
      .catch((error: unknown) =>
        say(
          failureLine(error, OWN_PROFILE_WORDS.statusFailed),
          "failed",
          canTryAgain(error) ? () => setStatus(next, endsAt) : undefined,
        ),
      );
  };
  return {
    own,
    status,
    away,
    line: ownStatusLine(own, away),
    /** When `line` ends ("Until 3:45 PM"), or `null`. */
    until: ownStatusUntil(own, new Date()),
    /** When the status itself ends (Do Not Disturb's length), or `null`. */
    statusUntil:
      own?.statusEndsAt != null && Number.isFinite(own.statusEndsAt)
        ? untilLabel(own.statusEndsAt, new Date())
        : null,
    pending: update.isPending,
    /** A status until `endsAt` (ISO; Do Not Disturb's lengths), or until you change it. */
    setStatus,
    /**
     * Your own line, until `endsAt` (ISO) or until you clear it; `null`
     * clears. Whoever set it says a failure, over what was typed.
     */
    setLine: (text: string | null, endsAt: string | null) =>
      update.mutateAsync(
        text === null
          ? { custom_status: null, custom_status_expires_at: null }
          : { custom_status: text, custom_status_expires_at: endsAt },
      ),
  };
}

/**
 * `ownStatusControls` over the app's own reads: each app passes the reads
 * it imports from `@repo/hooks`, so a spec's mock of them holds.
 */
export function useOwnStatusControls(
  reads: {
    useUserSettings: typeof useUserSettings;
    useOwnStatusAt: typeof useOwnStatusAt;
    useUpdateUserSettings: typeof useUpdateUserSettings;
  },
  say: Tell,
  clear: () => void,
) {
  const settings = reads.useUserSettings();
  return {
    ...ownStatusControls({
      own: reads.useOwnStatusAt(settings.data ?? null),
      update: reads.useUpdateUserSettings(),
      say,
      clear,
    }),
    /** Your status is on its way, so its line is held (`onFirstTry`). */
    coming: onFirstTry(settings),
  };
}
