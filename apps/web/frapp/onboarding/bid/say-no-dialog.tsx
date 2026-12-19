"use client";

import { useState } from "react";
import { BID_WORDS, RUSH_BID_DECLINE_NOTE_MAX } from "@repo/validation";
import { Button } from "../../ui/button";
import { Dialog } from "../../ui/dialog";
import { Field, TextArea } from "../../ui/field";

/**
 * Saying no (`N-BidStates`, "Saying no"): over the house, not a new screen.
 * "Say no to Northfield?", who will see it, an optional note only the chair
 * reads (up to `RUSH_BID_DECLINE_NOTE_MAX`), then Keep it open and Say no.
 * Say no is not red: saying no to a bid is a fair answer, not a mistake.
 * Closing it any other way keeps the bid open, as Keep it open does; a note
 * typed and not sent is the only thing lost, and it is optional.
 */
export function SayNoDialog({
  open,
  onOpenChange,
  chapter,
  extender,
  pending,
  error,
  onSayNo,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chapter: string;
  /** The extender's first name, who reads the answer. */
  extender: string | null;
  pending: boolean;
  /** Why the last send failed, in words. */
  error: string | null;
  onSayNo: (note: string | null) => void;
}) {
  const [note, setNote] = useState("");
  return (
    <Dialog
      track="say-no-dialog: say no title"
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        onOpenChange(next);
      }}
      title={BID_WORDS.sayNoTitle(chapter)}
      line={BID_WORDS.sayNoLine(extender)}
      actions={
        <>
          <Button disabled={pending} onClick={() => onOpenChange(false)}>
            {BID_WORDS.keepOpen}
          </Button>
          <Button
            pending={pending}
            onClick={() => onSayNo(note.trim() ? note.trim() : null)}
          >
            {BID_WORDS.sayNo}
          </Button>
        </>
      }
    >
      <Field label={BID_WORDS.noteLabel(extender)} error={error}>
        <TextArea
          value={note}
          maxLength={RUSH_BID_DECLINE_NOTE_MAX}
          disabled={pending}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
    </Dialog>
  );
}
