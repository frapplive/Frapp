"use client";

import { useState } from "react";
import {
  RELEASE_NOTES,
  formatReleaseNoteDate,
  nothingMatchesLine,
  releaseNoteChangeMeta,
  releaseNoteChangesByDate,
  releaseNoteGroups,
} from "@repo/validation";
import { Pane, PaneBody } from "../../ui/pane";
import { PaneHeader } from "../../ui/pane-header";
import { Group } from "../../ui/row";
import { SectionHeader } from "../../ui/section-header";
import { EmptyLine } from "../../ui/states";

/**
 * What's new as a page (proposed, #7423): the same notes the dialog shows a
 * glance of, every change under its day, each with the part of the app it
 * touched over it, as the dialog draws them. One search finds a change. The
 * notes are the real list, so the page is drawn at its real length.
 */
export function WhatsNewSheet() {
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const all = RELEASE_NOTES.flatMap((note) =>
    releaseNoteGroups(note).flatMap((group) =>
      group.lines.map((line) => ({ date: note.date, place: group.place, line })),
    ),
  );
  // Every note, grouped by day as the dialog groups them; the search
  // covers the same changes its placeholder counts.
  const days = releaseNoteChangesByDate(
    all.filter((change) => !wanted || change.line.toLowerCase().includes(wanted)),
  );
  const total = all.length;
  return (
    <Pane>
      <PaneHeader
        title="What's new"
        search={{
          value: query,
          onChange: setQuery,
          placeholder: `Search ${total} changes`,
        }}
        onClose={() => {}}
      />
      <PaneBody>
        {days.length === 0 ? <EmptyLine>{nothingMatchesLine(query)}</EmptyLine> : null}
        {days.map((day) => (
          <section key={day.date} className="fr:flex fr:flex-col fr:gap-2">
            <SectionHeader
              title={formatReleaseNoteDate(day.date)}
              count={day.changes.length}
            />
            <Group>
              {day.changes.map((change) => (
                <div
                  role="listitem"
                  key={change.line}
                  className="fr:flex fr:flex-col fr:gap-0.5 fr:border-t fr:border-line fr:px-control-inset fr:py-3 fr:first:border-t-0"
                >
                  <span className="fr:text-small fr:text-text-muted">
                    {releaseNoteChangeMeta(change.line, change.place)}
                  </span>
                  <span className="fr:text-body fr:text-text">{change.line}</span>
                </div>
              ))}
            </Group>
          </section>
        ))}
      </PaneBody>
    </Pane>
  );
}
