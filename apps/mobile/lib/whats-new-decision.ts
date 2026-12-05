import { useCallback, useEffect, useRef, useState } from "react";
import {
  useAccountWhatsNewSeen,
  useCurrentUser,
  useRecordWhatsNewSeen,
} from "@repo/hooks";
import {
  RELEASE_NOTES,
  accountHasSeenNewest,
  decideWhatsNew,
  type ReleaseNote,
} from "@repo/validation";
import { isWelcomeDueForMember } from "@/lib/onboarding/welcome-due";
import {
  clearWhatsNewQuiet,
  markWhatsNewQuiet,
  markWhatsNewRead,
  readWhatsNewSeen,
  recordWhatsNewSeen,
  startWhatsNewBootRead,
} from "@/lib/whats-new";

/** Long enough for the launch jump into the last channel to finish sliding. */
export const WHATS_NEW_OPEN_DELAY_MS = 800;

/**
 * The version a host has taken to show in this process. Both hosts can be
 * mounted and enabled at once for a moment (a legacy screen pushed over the
 * new Frapp, whose host stays mounted under it), so whichever opens first
 * takes the entry and the other stands down, before either has recorded it.
 */
let claimed: string | null = null;

export function resetWhatsNewClaimForTests(): void {
  claimed = null;
}

/** What the host is to show, and the version it records once shown. */
export type WhatsNewShown = {
  notes: readonly ReleaseNote[];
  record: string;
};

/**
 * When What's new opens by itself on the phone, for both of its hosts:
 * today's (`components/whats-new/whats-new-host.tsx`) and the new Frapp's
 * (`frapp/shell/whats-new-host.tsx`, #6697). Each draws the sheet in its own
 * look; this is the one decision behind both, over the one set of phone
 * markers (`lib/whats-new.ts`), so a tester who moves between the two apps
 * is shown an entry once, and a fix reaches both. Web keeps the same shape
 * (`apps/web/lib/whats-new-decision.ts`).
 *
 * It checks once per mount, after the account's own record has answered
 * (`useAccountWhatsNewSeen`, a few seconds at most; without one it goes by
 * the phone's marker). A launch the welcome card is due on
 * (`lib/onboarding/welcome-due.ts`) and a fresh install record the entry
 * without showing it. A phone whose account has already seen the entry it
 * would open, because another device showed it, records it quietly and
 * marks Settings → What's new instead (#4043).
 *
 * `enabled: false` doesn't check at all, and a check under way is dropped:
 * today's host passes it under the new Frapp's routes, and a host that sits
 * out records nothing it never showed. Where both are enabled for a moment,
 * the first to open takes the entry ({@link claimed}), so it opens once.
 *
 * The host calls `presented()` once its sheet has been asked to present, so
 * a member who kills the app with it open isn't shown it again, and a sheet
 * that never presented burns nothing: the phone's marker moves up, and the
 * account records it too.
 */
export function useWhatsNewDecision({
  enabled = true,
}: { enabled?: boolean } = {}): {
  shown: WhatsNewShown | null;
  presented: () => void;
  close: () => void;
} {
  const userQuery = useCurrentUser();
  const userId = (userQuery.data as { id?: string } | undefined)?.id ?? null;
  const account = useAccountWhatsNewSeen({
    enabled: enabled && userId !== null,
  });
  // Read inside the check without re-running it when the answer changes.
  // Declared before the check's effect, so it has synced when that runs.
  const accountSeen = useRef(account.seen);
  useEffect(() => {
    accountSeen.current = account.seen;
  }, [account.seen]);
  const { mutate: recordOnAccount } = useRecordWhatsNewSeen();
  const [shown, setShown] = useState<WhatsNewShown | null>(null);
  // Once per mount: a new entry only arrives with a new bundle.
  const checked = useRef(false);

  useEffect(() => {
    if (!enabled || !userId || checked.current || !account.settled) return;
    checked.current = true;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      const [existingInstall, seen, welcomeDue] = await Promise.all([
        startWhatsNewBootRead(),
        readWhatsNewSeen(),
        isWelcomeDueForMember(userId),
      ]);
      if (!live) return;
      // A known account that hasn't seen the newest entry backs no quiet mark
      // (another account's, on a shared phone).
      if (
        accountSeen.current !== undefined &&
        !accountHasSeenNewest(RELEASE_NOTES, accountSeen.current)
      ) {
        clearWhatsNewQuiet();
      }
      const decision = decideWhatsNew({
        notes: RELEASE_NOTES,
        seen,
        welcomeDue,
        existingInstall,
      });
      if (decision.show.length === 0) {
        if (decision.record) await recordWhatsNewSeen(decision.record);
        return;
      }
      const record = decision.record;
      if (!record) return;
      if (accountHasSeenNewest(RELEASE_NOTES, accountSeen.current)) {
        await markWhatsNewQuiet(record);
        return;
      }
      timer = setTimeout(() => {
        if (!live || claimed === record) return;
        claimed = record;
        setShown({ notes: decision.show, record });
      }, WHATS_NEW_OPEN_DELAY_MS);
    })();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
      // Unmounted or set aside mid-check (a sign-out, a chapter switch, a
      // move into the new Frapp): the next check runs again, and nothing was
      // recorded for a sheet never shown.
      checked.current = false;
    };
  }, [enabled, userId, account.settled]);

  const record = shown?.record ?? null;
  const presented = useCallback(() => {
    if (!record) return;
    // Read here now: a quiet mark from an earlier entry goes too.
    void markWhatsNewRead(record);
    recordOnAccount(record);
  }, [record, recordOnAccount]);
  const close = useCallback(() => setShown(null), []);

  return { shown, presented, close };
}
