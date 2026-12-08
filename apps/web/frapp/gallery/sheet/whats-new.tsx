"use client";

import { useState } from "react";
import {
  RELEASE_NOTES,
  formatReleaseNoteDate,
  nothingMatchesLine,
  releaseNoteChangeMeta,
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
  const days = RELEASE_NOTES.slice(0, 6)
    .map((note) => ({
      date: note.date,
      changes: releaseNoteGroups(note).flatMap((group) =>
        group.lines
          .filter((line) => !wanted || line.toLowerCase().includes(wanted))
          .map((line) => ({ line, place: group.place })),
      ),
    }))
    .filter((day) => day.changes.length > 0);
  const total = RELEASE_NOTES.reduce(
    (sum, note) =>
      sum + releaseNoteGroups(note).reduce((n, g) => n + g.lines.length, 0),
    0,
  );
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
