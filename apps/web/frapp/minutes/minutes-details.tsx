"use client";

import type { MeetingMinutes } from "@repo/hooks";
import { useMinutesDetailsForm } from "@repo/hooks/minutes-details";
import {
  MEETING_TYPE_OPTIONS,
  type MinutesTypeValue,
} from "@repo/hooks/minutes-menu";
import {
  MEETING_OTHER_LABEL_MAX_LENGTH,
  MINUTES_PAGE_EDITOR_COPY,
  MINUTES_READ_COPY,
  STANDARDS_MEETING_NOTE,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { DateField } from "@repo/ui/web/date-field";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextField } from "@repo/ui/web/field";
import { Choice } from "@repo/ui/web/segments";
import { TimeField } from "@repo/ui/web/time-field";
import { tellAs } from "@repo/ui/web/toast";

const WORDS = MINUTES_READ_COPY.details;
const CANCEL = MINUTES_PAGE_EDITOR_COPY.cancel;

/**
 * Edit details from the minutes' ⋯ (#7897 row 11): the meeting's name and
 * time, which belong to its event, and its kind, in one form, as today's
 * `components/meetings/minutes-details-dialog.tsx` has them. What it may
 * change and what Save sends is `useMinutesDetails`
 * (`@repo/hooks/minutes-details`). Who reads the minutes stays with the
 * event (#7891). The phone's `frapp/minutes/minutes-details.tsx` is this
 * form as a sheet.
 */
export function MinutesDetailsDialog({
  meeting,
  saveType,
  eventFields = true,
  onClose,
}: {
  meeting: MeetingMinutes;
  saveType?: (next: MinutesTypeValue) => Promise<boolean>;
  /** False on the event page, whose own Edit owns the name and time. */
  eventFields?: boolean;
  onClose: () => void;
}) {
  const details = useMinutesDetailsForm(meeting, {
    saveType,
    eventFields,
    tell: tellAs("minutes-details: line"),
    onSaved: onClose,
  });
  const { draft, problem } = details;
  useFailureToast(details.failure, {
    track: "minutes-details: not saved",
    retry: () => void details.submit(),
  });

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !details.saving) onClose();
      }}
      changed={details.changed}
      busy={details.saving}
      title={details.eventFields ? WORDS.title : WORDS.typeTitle}
      line={
        !details.eventFields
          ? WORDS.typeOnly
          : details.canEditEvent
            ? WORDS.eventNote
            : WORDS.eventOnly
      }
      size="wide"
      actions={
        <>
          <DialogCancel size="small" disabled={details.saving} label={CANCEL} />
          <Button
            label={WORDS.save}
            size="small"
            variant="main"
            pending={details.saving}
            onClick={() => void details.submit()}
          />
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        {details.canEditEvent ? (
          <Field label={WORDS.name}>
            <TextField
              size="base"
              value={draft.name}
              onChange={(event) => details.setName(event.target.value)}
            />
          </Field>
        ) : null}
        {details.timesShown ? (
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
            <DateField
              label={WORDS.when}
              value={draft.day}
              onChange={details.setDay}
            />
            <TimeField
              label={WORDS.starts}
              value={draft.start}
              onChange={details.setStart}
            />
            <span className="fr:text-meta fr:text-text-muted">–</span>
            <TimeField
              label={WORDS.ends}
              value={draft.end || null}
              anchor={draft.start}
              onChange={details.setEnd}
            />
          </div>
        ) : null}
        <div className="fr:flex fr:flex-col fr:gap-2">
          <span className="fr:text-meta fr:text-text-muted">{WORDS.type}</span>
          <Choice
            label={WORDS.type}
            value={draft.type.meeting_type}
            onChange={(meeting_type) => details.setType({ meeting_type })}
            options={MEETING_TYPE_OPTIONS}
          />
          {draft.type.meeting_type === "other" ? (
            <Field label={WORDS.otherLabel}>
              <TextField
                size="base"
                value={draft.type.other_label}
                maxLength={MEETING_OTHER_LABEL_MAX_LENGTH}
                onChange={(event) =>
                  details.setType({ other_label: event.target.value })
                }
              />
            </Field>
          ) : null}
          <p className="fr:m-0 fr:text-meta fr:text-text-muted">
            {STANDARDS_MEETING_NOTE}
          </p>
        </div>
        <div aria-live="polite">
          {problem ? (
            <p className="fr:m-0 fr:text-meta fr:text-bad">{problem}</p>
          ) : null}
        </div>
      </div>
    </Dialog>
  );
}
