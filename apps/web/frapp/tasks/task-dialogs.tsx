"use client";

import { useState } from "react";
import type { TaskRowModel } from "@repo/hooks/task-page";
import {
  useAskMoreTime,
  useDeclineAsk,
  useReasonForm,
  useSendBackAsk,
  type ReasonAsk,
} from "@repo/hooks/use-task-asks";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import {
  CONTROL_WORDS,
  TASK_EXTENSION_REASON_MAX_LENGTH,
} from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Checkbox } from "@repo/ui/web/checkbox";
import { DateField } from "@repo/ui/web/date-field";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextArea } from "@repo/ui/web/field";
import { TimeField } from "@repo/ui/web/time-field";
import { toast } from "@repo/ui/web/toast";

/**
 * One reason, asked in a dialog before it sends (Send back, Decline): the
 * commit is greyed until there is a reason, and a refusal leaves the dialog
 * open on what was typed (`useReasonForm`).
 */
export function ReasonDialog({
  formId,
  open,
  onOpenChange,
  ...ask
}: ReasonAsk & {
  formId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { title, line, label, placeholder, commit, maxLength, pending } = ask;
  const form = useReasonForm({ ...ask, onClose: () => onOpenChange(false) });
  useFailureToast(form.failure, {
    track: "task-dialogs: send failed",
    retry: () => void form.submit(),
  });

  return (
    <Dialog
      track="task-dialogs: title"
      open={open}
      onOpenChange={(next) => {
        if (!next) form.close();
      }}
      changed={form.changed}
      busy={pending}
      title={title}
      line={line}
      actions={
        <>
          <DialogCancel disabled={pending} />
          <Button
            label={commit}
            track="task-dialogs: commit"
            type="submit"
            form={formId}
            variant="main"
            pending={pending}
            unmet={form.unmet}
          />
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          void form.submit();
        }}
      >
        <Field label={label}>
          <TextArea
            value={form.reason}
            autoFocus
            placeholder={placeholder}
            maxLength={maxLength}
            onChange={(event) => form.setReason(event.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}

/** Send back, with what needs to change (R3Task, R3Phones). */
export function SendBackDialog({
  taskId,
  name,
  open,
  onOpenChange,
}: {
  taskId: string;
  /** Whose work goes back, under the title. */
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <ReasonDialog
      formId="task-send-back"
      open={open}
      onOpenChange={onOpenChange}
      {...useSendBackAsk({ taskId, name })}
    />
  );
}

/** Decline more time, with why (R3Task's Decline). */
export function DeclineDialog({
  taskId,
  requestId,
  name,
  open,
  onOpenChange,
}: {
  taskId: string;
  requestId: string;
  name: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <ReasonDialog
      formId="task-decline-more-time"
      open={open}
      onOpenChange={onOpenChange}
      {...useDeclineAsk({ taskId, requestId, name })}
    />
  );
}

/** Ask for more time (R3Phones' More time), by `useAskMoreTime`. */
export function AskMoreTimeDialog({
  task,
  now,
  open,
  onOpenChange,
}: {
  task: TaskRowModel;
  now: Date;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const ask = useAskMoreTime({
    task,
    now,
    say: (line) => toast({ line, track: "task-dialogs: extension asked line" }),
    onClose: () => onOpenChange(false),
  });
  const { draft, setDraft, pending } = ask;
  useFailureToast(ask.failure, {
    track: "task-dialogs: ask failed",
    retry: () => void ask.submit(),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) ask.close();
      }}
      changed={ask.changed}
      busy={pending}
      title={TASK_PAGE_WORDS.askTitle}
      actions={
        <>
          <DialogCancel disabled={pending} />
          <Button
            label={TASK_PAGE_WORDS.send}
            type="submit"
            form="task-ask-more-time"
            variant="main"
            pending={pending}
            unmet={ask.unmet}
          />
        </>
      }
    >
      <form
        id="task-ask-more-time"
        className="fr:flex fr:flex-col fr:gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void ask.submit();
        }}
      >
        {draft ? (
          <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-2">
            <DateField
              label={TASK_PAGE_WORDS.askNewDue}
              value={draft.date}
              now={now}
              onChange={(date) => setDraft({ ...draft, date })}
            />
            {draft.time !== null ? (
              <TimeField
                label={TASK_PAGE_WORDS.askTime}
                value={draft.time}
                onChange={(time) => setDraft({ ...draft, time })}
              />
            ) : null}
          </div>
        ) : null}
        <Field label={TASK_PAGE_WORDS.askReasonLabel} error={ask.problem}>
          <TextArea
            value={ask.reason}
            autoFocus
            placeholder={TASK_PAGE_WORDS.askReasonPlaceholder}
            maxLength={TASK_EXTENSION_REASON_MAX_LENGTH}
            onChange={(event) => ask.typeReason(event.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}

/**
 * A destructive step asked once (Take off this task, Delete): the way out
 * first, the red commit last. With `agree`, a box to tick comes before the
 * commit, for a loss one slip should never cause (deleting minutes).
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  line,
  agree,
  commit,
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  line: string;
  /** What is ticked first, and what the greyed commit says until it is. */
  agree?: { label: string; unmet: string };
  commit: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  const [agreed, setAgreed] = useState(false);
  // Asked again, it is ticked again.
  if (!open && agreed) setAgreed(false);
  return (
    <Dialog
      track="task-dialogs: title"
      open={open}
      onOpenChange={(next) => {
        if (!next && pending) return;
        onOpenChange(next);
      }}
      title={title}
      line={line}
      actions={
        <>
          <Button
            label={CONTROL_WORDS.cancel}
            variant="quiet"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          />
          <Button
            label={commit}
            track="task-dialogs: commit"
            variant="danger"
            unmet={agree && !agreed ? agree.unmet : null}
            pending={pending}
            onClick={onConfirm}
          />
        </>
      }
    >
      {agree ? (
        <Checkbox
          checked={agreed}
          disabled={pending}
          track="task-dialogs: agree"
          onCheckedChange={setAgreed}
        >
          {agree.label}
        </Checkbox>
      ) : null}
    </Dialog>
  );
}
