"use client";

import { useState } from "react";
import type { RushPipelineCandidate } from "@repo/hooks";
import {
  RUSH_PROSPECT_WORDS as WORDS,
  rushFollowUpCard,
} from "@repo/hooks/rush-prospect";
import {
  useRushFollowUpDone,
  useRushFollowUpForm,
} from "@repo/hooks/rush-prospect-side";
import { RUSH_FOLLOW_UP_NOTE_MAX } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { DateField } from "@repo/ui/web/date-field";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { Field, TextField } from "@repo/ui/web/field";
import { failed, RUSH_SAYS } from "./failed";
import { PressedTask } from "@repo/ui/web/task-card";
import { AddMore } from "@repo/ui/web/adding";

/**
 * Their follow-up as the task it is: what to do and by when, with a box that
 * ticks it off. A press changes it, and with none set there is what adds one,
 * for whoever may (`canEdit`).
 */
export function FollowUp({
  candidate,
  canEdit,
  viewerId,
  today,
}: {
  candidate: RushPipelineCandidate;
  canEdit: boolean;
  viewerId: string | null;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const { pending, done } = useRushFollowUpDone(candidate, RUSH_SAYS);
  const card = rushFollowUpCard(candidate, viewerId, today);
  const edit = canEdit ? () => setOpen(true) : undefined;
  return (
    <>
      {card ? (
        <PressedTask
          track="prospect: follow-up"
          title={card.title}
          line={card.line}
          late={card.late}
          box={
            canEdit
              ? {
                  done: false,
                  held: pending,
                  label: `${WORDS.done}, ${card.title}`,
                  track: "prospect: follow-up done",
                  onPress: done,
                }
              : "open"
          }
          onOpen={edit}
        />
      ) : edit ? (
        <AddMore
          track="prospect: add a follow-up"
          words={WORDS.addFollowUp}
          onPress={edit}
        />
      ) : null}
      {open ? (
        <FollowUpDialog
          candidate={candidate}
          today={today}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function FollowUpDialog({
  candidate,
  today,
  onClose,
}: {
  candidate: RushPipelineCandidate;
  today: string;
  onClose: () => void;
}) {
  const form = useRushFollowUpForm({
    candidate,
    today,
    failed,
    onDone: onClose,
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={WORDS.followUp}
      changed={form.changed}
      busy={form.pending}
      actions={
        <>
          <DialogCancel />
          <Button
            label={WORDS.save}
            variant="main"
            unmet={form.unmet}
            pending={form.pending}
            onClick={form.submit}
          />
        </>
      }
    >
      <form
        className="fr:flex fr:flex-col fr:gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          form.submit();
        }}
      >
        <Field label={WORDS.whatToDo}>
          <TextField
            autoFocus
            value={form.draft.note}
            maxLength={RUSH_FOLLOW_UP_NOTE_MAX}
            autoComplete="off"
            onChange={(event) => form.change({ note: event.target.value })}
          />
        </Field>
        <Field label={WORDS.when}>
          <DateField
            value={form.draft.day}
            placeholder={WORDS.pickDay}
            min={today}
            max={form.max}
            onChange={(day) => form.change({ day })}
          />
        </Field>
      </form>
    </Dialog>
  );
}
