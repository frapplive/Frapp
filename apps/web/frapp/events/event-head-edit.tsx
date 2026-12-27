"use client";

import { useRef, useState, type ReactNode } from "react";
import type { EventFormDraft } from "@repo/chat-core/event-form";
import {
  EVENT_HEAD_EDIT_WORDS,
  type useEventHeadEdit,
} from "@repo/hooks/event-head-edit";
import { Button } from "@repo/ui/web/button";
import { InPlaceReader } from "../ui/in-place";
import { Popover } from "@repo/ui/web/popover";
import { EventWhenControls } from "./event-when";

export type EventHeadEditing = ReturnType<typeof useEventHeadEdit>;

/**
 * Only When's own fields, laid on the event as it stands when the change is
 * saved: a name or where someone else changed while the panel was open is
 * never sent back as it was when it opened.
 */
function withWhenOf(
  draft: EventFormDraft,
  picked: EventFormDraft,
): EventFormDraft {
  return {
    ...draft,
    date: picked.date,
    endDate: picked.endDate,
    startTime: picked.startTime,
    endTime: picked.endTime,
    allDay: picked.allDay,
    timeTbd: picked.timeTbd,
    lastDay: picked.lastDay,
  };
}

/**
 * The event page's when, changed where it is read (Paul, 2026-12-16). It
 * reads as the ticket's day and time, with the pencil and a fill on hover; a
 * press opens When's own controls under it (`EventWhenControls`, the form's),
 * a quick panel that floats from the line as a date's month does. Save, or
 * a press outside, saves; Escape leaves it as it was. A repeating meeting is
 * asked "Change which events?" first, as Edit asks.
 */
export function WhenInPlace({
  editing,
  whenText,
  children,
}: {
  editing: EventHeadEditing;
  /** The when as words, for its name: "Today, Wednesday, December 16 · 7 – 8 PM". */
  whenText: string;
  /** Its day over its time, as the ticket reads. */
  children: ReactNode;
}) {
  const [draft, setDraft] = useState<EventFormDraft | null>(null);
  // Escape closes without saving; any other close saves what was picked.
  const escaped = useRef(false);
  // One save at a time: a press outside while Save is on its way (or while
  // "Change which events?" asks) sends nothing more.
  const saving = useRef(false);
  const open = draft !== null;
  const problem =
    editing.problem?.field === "when" ? editing.problem.text : null;

  const save = async (picked: EventFormDraft) => {
    if (saving.current) return;
    saving.current = true;
    try {
      const ok = await editing.save("when", (draft) =>
        withWhenOf(draft, picked),
      );
      if (ok) setDraft(null);
    } finally {
      saving.current = false;
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          escaped.current = false;
          editing.clearProblem();
          setDraft(editing.draft);
          return;
        }
        if (saving.current) return;
        if (escaped.current || !draft) {
          editing.clearProblem();
          setDraft(null);
          return;
        }
        void save(draft);
      }}
      onEscapeKeyDown={() => {
        escaped.current = true;
      }}
      // The popover's own width: its controls wrap in a narrow window
      // rather than running past its edge.
      width="base"
      label={EVENT_HEAD_EDIT_WORDS.whenEditor}
      trigger={
        <InPlaceReader
          word={open ? null : EVENT_HEAD_EDIT_WORDS.editWhen}
          problem={open ? null : problem}
          aria-haspopup="dialog"
          aria-label={`${EVENT_HEAD_EDIT_WORDS.editWhen}: ${whenText}`}
        >
          {children}
        </InPlaceReader>
      }
    >
      {draft ? (
        <>
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
            <EventWhenControls
              draft={draft}
              update={(next) => {
                editing.clearProblem();
                setDraft(next);
              }}
            />
          </div>
          {problem ? (
            <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
              {problem}
            </p>
          ) : null}
          <div className="fr:flex fr:justify-end">
            <Button
              label={
                editing.pending === "when"
                  ? EVENT_HEAD_EDIT_WORDS.saving
                  : EVENT_HEAD_EDIT_WORDS.save
              }
              variant="main"
              size="small"
              pending={editing.pending === "when"}
              onClick={() => void save(draft)}
            />
          </div>
        </>
      ) : null}
    </Popover>
  );
}
