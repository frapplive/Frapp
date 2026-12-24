"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  RECORDING_SCREEN_WORDS,
  noteListRows,
  useNotesNotSaved,
  type RecordingScreen,
} from "@repo/hooks/meeting-capture";
import { cn } from "../ui/cn";
import { copyText } from "../ui/copy";
import { growField } from "../ui/grow-field";
import { IconButton } from "../ui/icon-button";
import { SendButton } from "../ui/send-button";
import { Sortable } from "../ui/sortable";
import { S } from "../ui/symbol";

/**
 * The notes taken with a recording, and the line that adds one (#8011), the
 * phone's `RecordingNotes` (`apps/mobile/frapp/minutes/notes.tsx`): every
 * note under its time, grey until the server holds it. One whose save didn't
 * land has a way to try again (it is also tried again by itself); one the
 * server refused says why, and its menu copies its words or takes it off
 * the list.
 *
 * Add a note is the list's last row, as the drawing has it: a line to type
 * into that grows with what is typed. Enter saves it, or the arrow, and the
 * caret stays for the next one. Its words are kept with the notes, so they
 * are there after another tab, another page, or a reload.
 */
export function RecordingNotes({
  screen,
  canAdd,
  onAdded,
}: {
  screen: RecordingScreen;
  /** Whether a note can still be added (`RecorderPage.canAddNote`). */
  canAdd: boolean;
  onAdded: () => void;
}) {
  const [said, setSaid] = useState("");
  useNotesNotSaved(screen.notes, setSaid);

  return (
    <>
      <Sortable
        label={RECORDING_SCREEN_WORDS.notes}
        movable={false}
        onMove={() => {}}
        rows={noteListRows(screen, copyText).map(
          ({ time, retry, menu, ...row }) => ({
            ...row,
            lead: time ? (
              <span className="fr:text-label fr:font-semibold fr:text-text-muted fr:tabular-nums">
                {time}
              </span>
            ) : undefined,
            trailing: retry ? (
              <IconButton
                size="small"
                label={RECORDING_SCREEN_WORDS.retryNote}
                onClick={retry}
              >
                <S.retry aria-hidden="true" />
              </IconButton>
            ) : undefined,
            menu: menu?.map(({ icon, ...entry }) => {
              const Icon = S[icon];
              return { ...entry, icon: <Icon /> };
            }),
          }),
        )}
      >
        {canAdd ? <NoteLine screen={screen} onAdded={onAdded} /> : null}
      </Sortable>
      <p aria-live="polite" className="fr:sr-only">
        {said}
      </p>
    </>
  );
}

function NoteLine({
  screen,
  onAdded,
}: {
  screen: RecordingScreen;
  onAdded: () => void;
}) {
  const field = useRef<HTMLTextAreaElement | null>(null);
  const reasonId = useId();
  const { draft } = screen;
  useEffect(() => growField(field.current), [draft]);
  const add = () => {
    if (screen.add()) onAdded();
    field.current?.focus();
  };
  return (
    <div
      className={cn(
        // As tall as the rows above it, its one line in the middle, and the
        // plus beside the first line as it grows.
        "fr:flex fr:min-h-row fr:flex-col fr:justify-center fr:py-1 fr:pr-1.5 fr:pl-control-inset",
        screen.notes.length > 0 && "fr:border-t fr:border-line",
      )}
    >
      <div className="fr:flex fr:items-start fr:gap-3">
        <span className="fr:flex fr:h-control fr:shrink-0 fr:items-center">
          <S.plus
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-muted"
          />
        </span>
        <textarea
          ref={field}
          rows={1}
          value={draft}
          aria-label={RECORDING_SCREEN_WORDS.addNoteLabel}
          placeholder={RECORDING_SCREEN_WORDS.addNote}
          enterKeyHint="done"
          onChange={(event) => screen.write(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              add();
            }
          }}
          className="fr:max-h-field-area fr:min-w-0 fr:flex-1 fr:resize-none fr:border-0 fr:bg-transparent fr:px-0 fr:py-1.5 fr:font-sans fr:text-body fr:text-text fr:caret-accent-text fr:outline-none fr:placeholder:text-text-muted"
        />
        {draft.trim() ? (
          <SendButton
            label={RECORDING_SCREEN_WORDS.saveNote}
            blocked={false}
            reason={null}
            reasonId={reasonId}
            onClick={add}
          />
        ) : null}
      </div>
    </div>
  );
}
