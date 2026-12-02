"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useAccessibleChapters,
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
import { isWelcomeDue } from "@/lib/onboarding/welcome-due";
import { useChapterStore } from "@/lib/stores/chapter-store";
import {
  accountPredatesNote,
  clearWhatsNewPending,
  clearWhatsNewQuiet,
  markWhatsNewQuiet,
  markWhatsNewSeen,
  markWhatsNewUnread,
  readWhatsNewSeen,
  restoreWhatsNewQuiet,
  skipWhatsNew,
  useWhatsNewPending,
} from "@/lib/whats-new";
import { startWhatsNewFresh } from "@/lib/whats-new-fresh";

/** Long enough for the landing route's own dialogs to have opened first. */
export const WHATS_NEW_OPEN_DELAY_MS = 800;

/** Anything modal or menu-like already on screen. */
const BLOCKING_LAYER =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

type Membership = { chapter_id: string };

/**
 * When What's new opens by itself (#3943), for both apps' hosts: today's
 * (`components/whats-new/whats-new-host.tsx`) and the new Frapp's
 * (`frapp/shell/whats-new-host.tsx`, #6447). Each draws the dialog in its
 * own look; this is the one decision behind both, over the one set of
 * browser markers (`lib/whats-new.ts`), so a tester who moves between the
 * apps is shown an entry once and a fix reaches both.
 *
 * It waits its turn. Nothing is decided until the member's account and
 * chapter are known, so a member with no chapter is never checked. A visit
 * a new member's welcome card owns (`lib/onboarding/welcome-due.ts`) records
 * the entry without showing it. When it is time to open, it stands down if
 * another dialog or menu is up or the address is one it must not cover
 * (`suppressedPrefixes`): the entry stays unread, the account menu's What's
 * new row carries a mark, and the next navigation tries again.
 *
 * The entry is recorded as seen when it opens, so a reload doesn't bring it
 * back, and on the account too (#4043): a browser whose account has already
 * seen the entry, because another device showed it, records it quietly and
 * leaves the row marked until What's new is opened here.
 *
 * Returns the entries to show, or `null`, and how to close them.
 */
export function useWhatsNewDecision(
  pathname: string | null,
  suppressedPrefixes: readonly string[],
): { shown: readonly ReleaseNote[] | null; close: () => void } {
  const activeChapterId = useChapterStore((s) => s.activeChapterId);
  const chaptersQuery = useAccessibleChapters();
  const user = useCurrentUser().data as
    { id?: string; created_at?: string | null } | undefined;
  const account = useAccountWhatsNewSeen({ enabled: Boolean(user) });
  const { mutate: recordOnAccount } = useRecordWhatsNewSeen();

  const membership = useMemo(() => {
    const memberships = Array.isArray(chaptersQuery.data)
      ? (chaptersQuery.data as Membership[])
      : [];
    if (!activeChapterId) return null;
    return memberships.find((m) => m.chapter_id === activeChapterId) ?? null;
  }, [activeChapterId, chaptersQuery.data]);

  const pending = useWhatsNewPending();
  const [shown, setShown] = useState<readonly ReleaseNote[] | null>(null);
  // Once per page load: a new entry only arrives with a new bundle.
  const decided = useRef(false);

  useEffect(() => {
    // A quiet mark from an earlier page load stays until What's new is opened.
    restoreWhatsNewQuiet();
    // Which lines this deploy brought, on every page load, so a deploy counts
    // even when the notes are never opened on it (`lib/whats-new-fresh.ts`).
    startWhatsNewFresh();
  }, []);

  useEffect(() => {
    const newest = RELEASE_NOTES[0];
    if (decided.current || !newest || !user || !membership) return;
    if (!account.settled) return;
    decided.current = true;
    // A known account that hasn't seen the newest entry backs no quiet mark.
    if (
      account.seen !== undefined &&
      !accountHasSeenNewest(RELEASE_NOTES, account.seen)
    ) {
      clearWhatsNewQuiet();
    }
    const existingInstall = accountPredatesNote(user.created_at, newest);
    const decision = decideWhatsNew({
      notes: RELEASE_NOTES,
      seen: readWhatsNewSeen(),
      welcomeDue: isWelcomeDue(user.id ?? null, membership.chapter_id),
      existingInstall,
    });
    if (decision.show.length === 0) {
      if (decision.record) skipWhatsNew(decision.record);
      return;
    }
    if (decision.record && accountHasSeenNewest(RELEASE_NOTES, account.seen)) {
      markWhatsNewQuiet(decision.record);
      return;
    }
    markWhatsNewUnread(existingInstall);
  }, [user, membership, account.settled, account.seen]);

  // The list's identity, not its contents, is what a caller passes anew.
  const suppressedKey = suppressedPrefixes.join("\n");
  useEffect(() => {
    if (!pending) return;
    const suppressed = suppressedKey.split("\n").filter(Boolean);
    if (
      suppressed.some(
        (prefix) => pathname === prefix || pathname?.startsWith(`${prefix}/`),
      )
    ) {
      return;
    }
    const timer = setTimeout(() => {
      if (document.querySelector(BLOCKING_LAYER)) return;
      // Again, against the marker as it is now: the member may have read the
      // page, or another tab may have shown the dialog, since the first check.
      const decision = decideWhatsNew({
        notes: RELEASE_NOTES,
        seen: readWhatsNewSeen(),
        welcomeDue: false,
        existingInstall: pending.existingInstall,
      });
      if (decision.show.length === 0) {
        // Read elsewhere meanwhile (the page, another tab): clear only what
        // this host set, and leave a quiet mark another tab may have set.
        clearWhatsNewPending();
        return;
      }
      const version = markWhatsNewSeen();
      setShown(decision.show);
      if (version) recordOnAccount(version);
    }, WHATS_NEW_OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pending, pathname, suppressedKey, recordOnAccount]);

  return { shown, close: () => setShown(null) };
}
