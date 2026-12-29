"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useRecordWhatsNewSeen } from "@repo/hooks";
import {
  FRESH_RELEASE_NOTE_CAPTION,
  RELEASE_NOTES,
  WHATS_NEW_PAGE_WORDS,
  allReleaseNoteChanges,
  formatReleaseNoteDate,
  freshReleaseLinesIn,
  releaseNoteChangesByDate,
  searchReleaseNoteChanges,
} from "@repo/validation";
import { markWhatsNewSeen } from "@/lib/whats-new";
import { useFreshReleaseLines } from "@/lib/whats-new-fresh";
import { NothingFound } from "@repo/ui/web/empty-place";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group } from "@repo/ui/web/group";
import { ReleaseLine } from "@repo/ui/web/release-line";
import { SectionHeader } from "@repo/ui/web/section-header";
import { CHAT_PATH } from "./pages";
import { useReturnTo } from "./place-address";
import { usePageSeen } from "../new-version/use-page-seen";
import { useRouter } from "@repo/ui/web/page-move";

/**
 * What's new as a page (3H, #7693; board P3HWhatsNew, Paul's yes of
 * 2026-12-11): every change in the notes under its day, the part of the app
 * it touched over it, as the dialog that opens by itself draws them
 * (`whats-new-host.tsx`), and one search over all of them
 * (`searchReleaseNoteChanges`, the phone's too). Opened from the account
 * menu's What's new and from the dialog's See all updates.
 *
 * Kept from today's page (`components/whats-new/whats-new.tsx`): opening it
 * records the newest entry as seen in this browser and on the account, which
 * clears the account menu's dot; and the lines this browser's latest deploy
 * brought are set in semibold under one caption saying so. Left behind, as
 * the board draws it: the entry's own title and the glyph tile beside each
 * change. The day and the area say the same.
 */
export function WhatsNewPage() {
  const router = useRouter();
  const returnTo = useReturnTo();
  const [typed, setTyped] = useState("");
  const query = useDeferredValue(typed);
  const fresh = useFreshReleaseLines();
  useMarkSeen();

  const all = useMemo(() => allReleaseNoteChanges(RELEASE_NOTES), []);
  const marked = useMemo(
    () => freshReleaseLinesIn(RELEASE_NOTES, fresh),
    [fresh],
  );
  const days = useMemo(
    () => releaseNoteChangesByDate(searchReleaseNoteChanges(all, query)),
    [all, query],
  );

  return (
    <Pane>
      <PaneHeader
        title={WHATS_NEW_PAGE_WORDS.title}
        search={{
          value: typed,
          onChange: setTyped,
          placeholder: WHATS_NEW_PAGE_WORDS.search(all.length),
        }}
        onClose={() => router.push(returnTo(CHAT_PATH))}
      />
      <PaneBody>
        {marked.size > 0 ? (
          <p className="fr:m-0 fr:text-small fr:text-text-muted">
            {FRESH_RELEASE_NOTE_CAPTION}
          </p>
        ) : null}
        {days.length === 0 ? (
          <NothingFound query={query} onClear={() => setTyped("")} />
        ) : null}
        {days.map((day) => (
          <section
            key={day.date}
            aria-label={formatReleaseNoteDate(day.date)}
            className="fr:flex fr:flex-col fr:gap-2"
          >
            <SectionHeader
              title={formatReleaseNoteDate(day.date)}
              count={day.changes.length}
            />
            <Group>
              {day.changes.map((change) => (
                <ReleaseLine
                  key={`${change.place}:${change.line}`}
                  change={change}
                  fresh={marked.has(change.line)}
                  grouped
                />
              ))}
            </Group>
          </section>
        ))}
      </PaneBody>
    </Pane>
  );
}

/**
 * Reading the page is seeing the notes: the newest entry is recorded as
 * seen here and on the account, once per visit (today's `WhatsNewSeen`).
 */
function useMarkSeen() {
  const { mutate: recordOnAccount } = useRecordWhatsNewSeen();
  const pageSeen = usePageSeen();
  useEffect(() => {
    if (!pageSeen) return;
    const version = markWhatsNewSeen();
    if (version) recordOnAccount(version);
    // Once per visit; `mutate` is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageSeen]);
}
