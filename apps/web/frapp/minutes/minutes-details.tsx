"use client";

import { useState } from "react";
import type { MeetingMinutes } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { useMinutesDetails } from "@repo/hooks/minutes-details";
import {
  MINUTES_DETAILS_PROBLEM_WORDS,
  moveMinutesStart,
  setMinutesEnd,
  type MinutesDetailsDraft,
  type MinutesTypeValue,
} from "@repo/hooks/minutes-menu";
import {
  MEETING_OTHER_LABEL_MAX_LENGTH,
  MEETING_TYPE_LABELS,
  MEETING_TYPES,
  MINUTES_PAGE_EDITOR_COPY,
  MINUTES_READ_COPY,
  STANDARDS_MEETING_NOTE,
} from "@repo/validation";
import { Button } from "../ui/button";
import { DateField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Choice } from "../ui/segments";
import { TimeField } from "../ui/time-field";
import { toast } from "../ui/toast";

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
  onClose,
}: {
  meeting: MeetingMinutes;
  saveType?: (next: MinutesTypeValue) => Promise<boolean>;
  onClose: () => void;
}) {
  const details = useMinutesDetails(meeting, saveType);
  const [draft, setDraft] = useState<MinutesDetailsDraft>(details.stored);
  const [problem, setProblem] = useState<string | null>(null);
  const edit = (next: MinutesDetailsDraft) => {
    setProblem(null);
    setDraft(next);
  };
  const setType = (patch: Partial<MinutesTypeValue>) =>
    edit({ ...draft, type: { ...draft.type, ...patch } });

  const save = async () => {
    const result = await details.save(draft);
    if (result.ok) {
      toast({ line: WORDS.saved });
      onClose();
    } else if ("problem" in result) {
      setProblem(MINUTES_DETAILS_PROBLEM_WORDS[result.problem]);
    } else {
      setProblem(`${WORDS.saveFailed}. ${errorCopy(result.error)}`);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !details.saving) onClose();
      }}
      title={WORDS.title}
      line={details.canEditEvent ? WORDS.eventNote : WORDS.eventOnly}
      size="wide"
      actions={
        <>
          <Button size="small" onClick={onClose} disabled={details.saving}>
            {CANCEL}
          </Button>
          <Button
            size="small"
            variant="main"
            pending={details.saving}
            onClick={() => void save()}
          >
            {WORDS.save}
          </Button>
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        {details.canEditEvent ? (
          <Field label={WORDS.name}>
            <TextField
              size="base"
              value={draft.name}
              onChange={(event) => edit({ ...draft, name: event.target.value })}
            />
          </Field>
        ) : null}
        {details.timesShown ? (
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
            <DateField
              label={WORDS.when}
              value={draft.day}
              onChange={(day) => edit(moveMinutesStart(draft, { day }))}
            />
            <TimeField
              label={WORDS.starts}
              value={draft.start}
              onChange={(start) => edit(moveMinutesStart(draft, { start }))}
            />
            <span className="fr:text-meta fr:text-text-muted">–</span>
            <TimeField
              label={WORDS.ends}
              value={draft.end || null}
              anchor={draft.start}
              onChange={(end) => edit(setMinutesEnd(draft, end))}
            />
          </div>
        ) : null}
        <div className="fr:flex fr:flex-col fr:gap-2">
          <span className="fr:text-meta fr:text-text-muted">{WORDS.type}</span>
          <Choice
            label={WORDS.type}
            value={draft.type.meeting_type}
            onChange={(meeting_type) => setType({ meeting_type })}
            options={MEETING_TYPES.map((value) => ({
              value,
              label: MEETING_TYPE_LABELS[value],
            }))}
          />
          {draft.type.meeting_type === "other" ? (
            <Field label={WORDS.otherLabel}>
              <TextField
                size="base"
                value={draft.type.other_label}
                maxLength={MEETING_OTHER_LABEL_MAX_LENGTH}
                onChange={(event) =>
                  setType({ other_label: event.target.value })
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
