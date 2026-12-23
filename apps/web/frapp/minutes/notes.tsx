"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  RECORDING_SCREEN_WORDS,
  type useRecordingScreen,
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
  onAdded,
}: {
  screen: ReturnType<typeof useRecordingScreen>;
  onAdded: () => void;
}) {
  const unsaved = screen.notes.filter(
    (note) => note.state === "failed" || note.state === "refused",
  );
  // Said once each: nothing else on the row tells a screen reader.
  const heard = useRef(new Set<number>());
  const [said, setSaid] = useState("");
  useEffect(() => {
    for (const note of unsaved) {
      if (note.key === null || heard.current.has(note.key)) continue;
      heard.current.add(note.key);
      setSaid(RECORDING_SCREEN_WORDS.noteNotSavedSaid(note.text));
    }
  }, [unsaved]);

  return (
    <>
      <Sortable
        label={RECORDING_SCREEN_WORDS.notes}
        movable={false}
        onMove={() => {}}
        rows={screen.notes.map((note, index) => {
          const key = note.key;
          return {
            key: key === null ? `saved-${index}` : `mine-${key}`,
            label: note.time ? `${note.time} ${note.text}` : note.text,
            title: note.text,
            lead: note.time ? (
              <span className="fr:text-label fr:font-semibold fr:text-text-muted fr:tabular-nums">
                {note.time}
              </span>
            ) : undefined,
            quiet: note.state !== "saved",
            meta:
              note.state === "refused"
                ? (note.why ?? RECORDING_SCREEN_WORDS.noteNotSaved)
                : note.state === "failed"
                  ? RECORDING_SCREEN_WORDS.noteNotSaved
                  : undefined,
            trailing:
              note.state === "failed" ? (
                <IconButton
                  size="small"
                  label={RECORDING_SCREEN_WORDS.retryNote}
                  onClick={screen.retry}
                >
                  <S.retry aria-hidden="true" />
                </IconButton>
              ) : undefined,
            // Trying a refused note again would only be refused again: its
            // words can be taken elsewhere, and the row cleared.
            menu:
              note.state === "refused" && key !== null
                ? [
                    {
                      label: RECORDING_SCREEN_WORDS.copyNote,
                      icon: <S.copy />,
                      onSelect: () =>
                        copyText(
                          note.text,
                          RECORDING_SCREEN_WORDS.noteCopied,
                          "Copy note",
                        ),
                    },
                    {
                      label: RECORDING_SCREEN_WORDS.removeNote,
                      icon: <S.delete />,
                      danger: true,
                      onSelect: () => screen.remove(key),
                    },
                  ]
                : undefined,
          };
        })}
      >
        {screen.canNote ? <NoteLine screen={screen} onAdded={onAdded} /> : null}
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
  screen: ReturnType<typeof useRecordingScreen>;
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
        "fr:flex fr:min-h-row fr:items-start fr:gap-3 fr:py-1 fr:pr-1.5 fr:pl-control-inset",
        screen.notes.length > 0 && "fr:border-t fr:border-line",
      )}
    >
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
  );
}
