"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  useAccessibleChapters,
  useAccountWhatsNewSeen,
  useCurrentUser,
  useRecordWhatsNewSeen,
} from "@repo/hooks";
import {
  RELEASE_NOTES,
  RELEASE_NOTE_PLACES,
  SHELL_WORDS,
  accountHasSeenNewest,
  decideWhatsNew,
  formatReleaseNoteDate,
  releaseNoteArea,
  releaseNoteChangesByDate,
  whatsNewPreview,
  type ReleaseNote,
  type ReleaseNotePlace,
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
import {
  startWhatsNewFresh,
  useFreshReleaseLines,
} from "@/lib/whats-new-fresh";
import { realPathFor } from "../preview.js";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { FOCUS_CLASS } from "../ui/focus";

/** Long enough for a page's own dialogs to have opened first. */
export const WHATS_NEW_OPEN_DELAY_MS = 800;

/** Anything modal or menu-like already on screen. */
const BLOCKING_LAYER =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

export const WHATS_NEW_HOST_WORDS = {
  title: SHELL_WORDS.whatsNew,
  seeAll: "See all updates",
} as const;

const SEE_ALL_CLASS =
  "fr:self-start fr:rounded-control fr:text-label fr:font-semibold fr:text-accent-text";

type Membership = { chapter_id: string };

/**
 * What's new opening by itself in the new Frapp (#6447), once, after an
 * update brings a new entry or new lines in the newest one. The rule is
 * today's, `decideWhatsNew` in `@repo/validation`, fed from the same
 * browser markers today's host keeps (`lib/whats-new.ts`, open to the new
 * tree by name), so a tester who moves between the two apps is shown an
 * entry once, not once per app. The account's own record (#4043) is read
 * and written the same way.
 *
 * It waits its turn as today's does: nothing is decided until the account
 * and chapter are known, a visit the welcome card owns records the entry
 * without showing it, and it stands down while another dialog or menu is up
 * or on `/whats-new` itself; the account menu's What's new row then
 * carries the dot until the notes are read.
 *
 * Drawn as the system's dialog: the first few changes under their dates,
 * each with the part of the app it changed, and the one way to the rest.
 * No Got it: Escape and a click on the dim close it.
 */
export function WhatsNewHost() {
  const pathname = realPathFor(usePathname());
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
  const fresh = useFreshReleaseLines();
  const [shown, setShown] = useState<readonly ReleaseNote[] | null>(null);
  // Once per page load: a new entry only arrives with a new bundle.
  const decided = useRef(false);

  useEffect(() => {
    restoreWhatsNewQuiet();
    startWhatsNewFresh();
  }, []);

  useEffect(() => {
    const newest = RELEASE_NOTES[0];
    if (decided.current || !newest || !user || !membership) return;
    if (!account.settled) return;
    decided.current = true;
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

  useEffect(() => {
    if (!pending) return;
    if (pathname === "/whats-new" || pathname.startsWith("/whats-new/")) return;
    const timer = setTimeout(() => {
      if (document.querySelector(BLOCKING_LAYER)) return;
      // Again, against the marker as it is now: the notes may have been
      // read, or another tab may have shown them, since the first check.
      const decision = decideWhatsNew({
        notes: RELEASE_NOTES,
        seen: readWhatsNewSeen(),
        welcomeDue: false,
        existingInstall: pending.existingInstall,
      });
      if (decision.show.length === 0) {
        clearWhatsNewPending();
        return;
      }
      const version = markWhatsNewSeen();
      setShown(decision.show);
      if (version) recordOnAccount(version);
    }, WHATS_NEW_OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pending, pathname, recordOnAccount]);

  if (!shown) return null;
  const close = () => setShown(null);
  const preview = whatsNewPreview(shown, "web", fresh);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={WHATS_NEW_HOST_WORDS.title}
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        {releaseNoteChangesByDate(preview.changes).map((day) => (
          <section
            key={day.date}
            aria-labelledby={`whats-new-${day.date}`}
            className="fr:flex fr:flex-col fr:gap-2"
          >
            <h3
              id={`whats-new-${day.date}`}
              className="fr:m-0 fr:text-small fr:font-semibold fr:text-text-muted"
            >
              {formatReleaseNoteDate(day.date)}
            </h3>
            <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2 fr:p-0">
              {day.changes.map((change) => (
                <WhatsNewChange
                  key={change.line}
                  line={change.line}
                  place={change.place}
                />
              ))}
            </ul>
          </section>
        ))}
        <Link
          href="/whats-new"
          onClick={close}
          className={cn(SEE_ALL_CLASS, FOCUS_CLASS)}
        >
          {WHATS_NEW_HOST_WORDS.seeAll}
        </Link>
      </div>
    </Dialog>
  );
}

/** One change: what part of the app it touched, and the line itself. */
function WhatsNewChange({
  line,
  place,
}: {
  line: string;
  place: ReleaseNotePlace;
}) {
  const { label } = releaseNoteArea(line);
  const placeLabel = RELEASE_NOTE_PLACES.find((p) => p.place === place)?.label;
  return (
    <li className="fr:flex fr:flex-col fr:gap-0.5">
      <span className="fr:text-small fr:text-text-muted">
        {placeLabel ? `${label}, ${placeLabel}` : label}
      </span>
      <span className="fr:text-body fr:text-text">{line}</span>
    </li>
  );
}
