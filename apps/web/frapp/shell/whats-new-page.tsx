"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useRecordWhatsNewSeen } from "@repo/hooks";
import {
  FRESH_RELEASE_NOTE_CAPTION,
  RELEASE_NOTES,
  WHATS_NEW_PAGE_WORDS,
  allReleaseNoteChanges,
  formatReleaseNoteDate,
  freshReleaseNoteLines,
  nothingMatchesLine,
  releaseNoteChangeMeta,
  releaseNoteChangesByDate,
  searchReleaseNoteChanges,
  type ReleaseNoteChange,
} from "@repo/validation";
import { markWhatsNewSeen } from "@/lib/whats-new";
import { useFreshReleaseLines } from "@/lib/whats-new-fresh";
import { cn } from "../ui/cn";
import { Pane, PaneBody } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { Group } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { EmptyLine } from "../ui/states";
import { CHAT_PATH } from "./pages";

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
  const [typed, setTyped] = useState("");
  const query = useDeferredValue(typed);
  const fresh = useFreshReleaseLines();
  useMarkSeen();

  const all = useMemo(() => allReleaseNoteChanges(), []);
  const marked = useMemo(() => freshLines(fresh), [fresh]);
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
        onClose={() => router.push(CHAT_PATH)}
      />
      <PaneBody>
        {marked.size > 0 ? (
          <p className="fr:m-0 fr:text-small fr:text-text-muted">
            {FRESH_RELEASE_NOTE_CAPTION}
          </p>
        ) : null}
        {days.length === 0 ? (
          <EmptyLine>{nothingMatchesLine(query)}</EmptyLine>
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
                <Change
                  key={`${change.place}:${change.line}`}
                  change={change}
                  fresh={marked.has(change.line)}
                />
              ))}
            </Group>
          </section>
        ))}
      </PaneBody>
    </Pane>
  );
}

/** One change: the part of the app it touched, and the line. */
function Change({
  change,
  fresh,
}: {
  change: ReleaseNoteChange;
  fresh: boolean;
}) {
  return (
    <div
      role="listitem"
      className="fr:flex fr:flex-col fr:gap-0.5 fr:border-t fr:border-line fr:px-control-inset fr:py-3 fr:first:border-t-0"
    >
      <span className="fr:text-small fr:text-text-muted">
        {releaseNoteChangeMeta(change.line, change.place)}
      </span>
      <span
        className={cn("fr:text-body fr:text-text", fresh && "fr:font-semibold")}
      >
        {fresh ? <span className="fr:sr-only">New: </span> : null}
        {change.line}
      </span>
    </div>
  );
}

/** Every line this browser's latest deploy brought, across the notes. */
function freshLines(fresh: readonly string[]): Set<string> {
  const lines = new Set<string>();
  for (const note of RELEASE_NOTES) {
    for (const line of freshReleaseNoteLines(note, fresh)) lines.add(line);
  }
  return lines;
}

/**
 * Reading the page is seeing the notes: the newest entry is recorded as
 * seen here and on the account, once per visit (today's `WhatsNewSeen`).
 */
function useMarkSeen() {
  const { mutate: recordOnAccount } = useRecordWhatsNewSeen();
  useEffect(() => {
    const version = markWhatsNewSeen();
    if (version) recordOnAccount(version);
    // Once per visit; `mutate` is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
