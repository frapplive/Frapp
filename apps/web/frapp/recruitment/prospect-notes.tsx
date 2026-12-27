"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import type { RushNote, RushPipelineCandidate } from "@repo/hooks";
import { RUSH_PROSPECT_WORDS as WORDS } from "@repo/hooks/rush-prospect";
import {
  rushNoteDay,
  useRushNewest,
  useRushNoteComposer,
  useRushNoteLine,
  type RushNoteAction,
  type RushNoteLineProps,
  type RushProspectFaces,
} from "@repo/hooks/rush-prospect-pane";
import { Note } from "@repo/ui/web/note";
import { RUSH_NOTE_MAX } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "../ui/dialog";
import { Face } from "@repo/ui/web/face";
import { TextArea } from "@repo/ui/web/field";
import { growField } from "@repo/ui/web/grow-field";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { LinkButton } from "@repo/ui/web/link-button";
import { SendButton } from "../ui/send-button";
import { Symbol } from "@repo/ui/web/symbol";
import { failed } from "./failed";

const NOTE_ACTION_ICONS: Record<RushNoteAction["action"], ReactNode> = {
  edit: <Symbol name="edit" />,
  delete: <Symbol name="delete" />,
};

/** What members wrote about them, the newest last, beside where one writes. */
export function Notes({
  notes,
  faces,
  viewerId,
  today,
  ...of
}: Omit<RushNoteLineProps, "note" | "mine"> & {
  notes: readonly RushNote[];
  faces: RushProspectFaces;
  viewerId: string | null;
  today: string;
}) {
  const shown = useRushNewest(notes, "last");
  return (
    <>
      {shown.showAll ? (
        <div className="fr:flex fr:self-start">
          <LinkButton
            label={shown.showAll.label}
            track="prospect: all notes"
            onClick={shown.showAll.show}
          />
        </div>
      ) : null}
      {shown.items.map((note) => (
        <NoteLine
          key={note.id}
          {...of}
          note={note}
          mine={viewerId !== null && note.author_id === viewerId}
          faces={faces}
          today={today}
        />
      ))}
    </>
  );
}

/**
 * One note. Its author edits it in place or deletes it while their role writes
 * notes (`rush:notes`), and `rush:manage` deletes anyone's, as the API allows.
 */
function NoteLine({
  faces,
  today,
  ...props
}: RushNoteLineProps & { faces: RushProspectFaces; today: string }) {
  const { note, mine } = props;
  const line = useRushNoteLine({ ...props, failed });
  const { editing, setEditing, deleting, setDeleting, save } = line;
  const entries: MenuEntry[] = line.actions.map(({ action, ...entry }) => ({
    ...entry,
    icon: NOTE_ACTION_ICONS[action],
  }));
  return (
    <>
      <Note
        face={
          <Face
            size="medium"
            name={note.author_name}
            src={faces.avatarFor(note.author_id)}
            tint={faces.avatarTintFor(note.author_id)}
          />
        }
        name={mine ? WORDS.you : note.author_name}
        day={rushNoteDay(note, today)}
        writing={editing !== null}
        words={
          editing === null ? (
            note.body
          ) : (
            <form
              className="fr:flex fr:flex-col fr:gap-2 fr:pt-1"
              onSubmit={(event) => {
                event.preventDefault();
                save();
              }}
            >
              <TextArea
                aria-label={WORDS.editNote}
                value={editing}
                autoFocus
                maxLength={RUSH_NOTE_MAX}
                onChange={(event) => setEditing(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    setEditing(null);
                  }
                }}
              />
              <div className="fr:flex fr:justify-end fr:gap-2">
                <Button
                  label={WORDS.cancel}
                  size="small"
                  onClick={() => setEditing(null)}
                />
                <Button
                  label={WORDS.save}
                  type="submit"
                  size="small"
                  variant="main"
                  pending={line.saving}
                  unmet={line.unmet}
                />
              </div>
            </form>
          )
        }
        menu={
          editing === null && entries.length > 0 ? (
            <MoreMenu
              size="small"
              label={WORDS.noteMenu(note.author_name)}
              entries={entries}
            />
          ) : null
        }
      />
      <Dialog
        open={deleting}
        onOpenChange={setDeleting}
        title={WORDS.deleteQuestion}
        line={WORDS.deleteLine(mine, note.author_name)}
        actions={
          <>
            <Button
              label={WORDS.cancel}
              size="small"
              onClick={() => setDeleting(false)}
            />
            <Button
              label={WORDS.deleteNote}
              size="small"
              variant="danger"
              pending={line.removing}
              onClick={line.remove}
            />
          </>
        }
      />
    </>
  );
}

/**
 * Where a note is written (`rush:notes`): one round field that grows with it,
 * and Send. Enter sends and Shift+Enter starts a line, as chat's composer
 * does. A half-written one is kept per prospect, so opening another and coming
 * back finds it.
 */
export function NoteField({
  candidate,
  draftable,
}: {
  candidate: RushPipelineCandidate;
  draftable: boolean;
}) {
  const reasonId = useId();
  const { draft, setDraft, body, submit } = useRushNoteComposer({
    candidateId: candidate.id,
    draftable,
    failed,
  });
  const field = useRef<HTMLTextAreaElement | null>(null);
  const reason = body ? null : WORDS.writeFirst;

  useEffect(() => {
    growField(field.current);
  }, [draft]);

  return (
    <div className="fr:flex fr:min-h-composer fr:items-end fr:gap-2 fr:rounded-drop fr:bg-fill-control fr:p-1.5 fr:pl-5">
      <textarea
        ref={field}
        data-grows
        rows={1}
        aria-label={WORDS.noteLabel(candidate.display_name)}
        placeholder={WORDS.notePlaceholder(candidate.display_name)}
        value={draft}
        maxLength={RUSH_NOTE_MAX}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (
            event.key === "Enter" &&
            !event.shiftKey &&
            !event.nativeEvent.isComposing
          ) {
            event.preventDefault();
            submit();
          }
        }}
        className="fr:max-h-field-area fr:min-w-0 fr:flex-1 fr:resize-none fr:self-center fr:border-0 fr:bg-transparent fr:py-1.5 fr:font-sans fr:text-body fr:text-text fr:outline-none fr:placeholder:truncate fr:placeholder:text-text-muted"
      />
      <SendButton
        label={WORDS.addNote}
        blocked={!body}
        reason={reason}
        reasonId={reasonId}
        onClick={submit}
      />
      {reason ? (
        <span id={reasonId} hidden>
          {reason}
        </span>
      ) : null}
    </div>
  );
}
