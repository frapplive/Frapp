"use client";

import { useState } from "react";
import {
  useDeclineTaskExtension,
  useRejectTask,
  useRequestTaskExtension,
} from "@repo/hooks";
import { failureLine } from "@repo/hooks/error-copy";
import {
  extensionAsk,
  extensionAskedLine,
  extensionDraftOf,
} from "@repo/hooks/task-more-time";
import type { TaskRowModel } from "@repo/hooks/task-page";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import {
  CONTROL_WORDS,
  TASK_EXTENSION_REASON_MAX_LENGTH,
  TASK_SEND_BACK_REASON_MAX,
} from "@repo/validation";
import { Button } from "../ui/button";
import { DateField } from "../ui/date-field";
import { Dialog, DialogCancel } from "../ui/dialog";
import {
  actionFailure,
  type ActionFailure,
  useFailureToast,
} from "../ui/failure-toast";
import { Field, TextArea } from "../ui/field";
import { TimeField } from "../ui/time-field";
import { toast } from "../ui/toast";

/**
 * One reason, asked in a dialog before it sends (Send back, Decline): the
 * commit is greyed until there is a reason, and a refusal leaves the dialog
 * open on what was typed.
 */
export function ReasonDialog({
  formId,
  open,
  onOpenChange,
  title,
  line,
  label,
  placeholder,
  unmet,
  commit,
  maxLength,
  pending,
  onSend,
  failed = TASK_PAGE_WORDS.failed,
}: {
  formId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  line?: string;
  label: string;
  placeholder: string;
  /** Why Send waits for a reason; left out, the reason is optional. */
  unmet?: string;
  commit: string;
  maxLength: number;
  pending: boolean;
  onSend: (reason: string) => Promise<void>;
  /** What a refused send says, before the error's own words. */
  failed?: string;
}) {
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const trimmed = reason.trim();

  async function submit() {
    if ((!trimmed && unmet) || pending) return;
    setFailure(null);
    try {
      await onSend(trimmed);
      setReason("");
      onOpenChange(false);
    } catch (error) {
      setFailure(actionFailure(error, failureLine(error, failed)));
    }
  }
  useFailureToast(failure, {
    track: "task-dialogs: send failed",
    retry: () => void submit(),
  });

  return (
    <Dialog
      track="task-dialogs: title"
      open={open}
      onOpenChange={(next) => {
        if (!next && pending) return;
        setFailure(null);
        onOpenChange(next);
      }}
      changed={trimmed !== ""}
      busy={pending}
      title={title}
      line={line}
      actions={
        <>
          <DialogCancel disabled={pending} />
          <Button
            track="task-dialogs: commit"
            type="submit"
            form={formId}
            variant="main"
            pending={pending}
            unmet={trimmed || !unmet ? null : unmet}
          >
            {commit}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field label={label}>
          <TextArea
            value={reason}
            autoFocus
            placeholder={placeholder}
            maxLength={maxLength}
            onChange={(event) => setReason(event.target.value)}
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
  const reject = useRejectTask();
  return (
    <ReasonDialog
      formId="task-send-back"
      open={open}
      onOpenChange={onOpenChange}
      title={TASK_PAGE_WORDS.sendBackTitle}
      line={name}
      label={TASK_PAGE_WORDS.sendBackLabel}
      placeholder={TASK_PAGE_WORDS.sendBackPlaceholder}
      unmet={TASK_PAGE_WORDS.sendBackUnmet}
      commit={TASK_PAGE_WORDS.sendBack}
      maxLength={TASK_SEND_BACK_REASON_MAX}
      pending={reject.isPending}
      onSend={async (comment) => {
        await reject.mutateAsync({ id: taskId, body: { comment } });
      }}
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
  const decline = useDeclineTaskExtension();
  return (
    <ReasonDialog
      formId="task-decline-more-time"
      open={open}
      onOpenChange={onOpenChange}
      title={TASK_PAGE_WORDS.declineTitle}
      line={name}
      label={TASK_PAGE_WORDS.declineLabel}
      placeholder={TASK_PAGE_WORDS.declinePlaceholder}
      unmet={TASK_PAGE_WORDS.declineUnmet}
      commit={TASK_PAGE_WORDS.decline}
      maxLength={TASK_EXTENSION_REASON_MAX_LENGTH}
      pending={decline.isPending}
      onSend={async (reason) => {
        await decline.mutateAsync({ taskId, requestId, reason });
      }}
    />
  );
}

/**
 * Ask for more time (R3Phones' More time): a new due, a day on by default
 * (the longest approved without an officer), and why. What the API answers
 * is said in a toast: granted at once, or waiting on an officer.
 */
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
  const request = useRequestTaskExtension();
  const [opening] = useState(() => extensionDraftOf(task, now));
  const [draft, setDraft] = useState(opening);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const ask = draft ? extensionAsk(task, draft, reason, now) : null;
  const changed =
    reason.trim() !== "" ||
    draft?.date !== opening?.date ||
    draft?.time !== opening?.time;

  async function submit() {
    if (!ask || request.isPending) return;
    if (!ask.ok) {
      setProblem(ask.problem);
      return;
    }
    setProblem(null);
    setFailure(null);
    try {
      const result = await request.mutateAsync({ id: task.id, body: ask.body });
      toast({
        line: extensionAskedLine(result, now),
        track: "task-dialogs: extension asked line",
      });
      setReason("");
      onOpenChange(false);
    } catch (error) {
      setFailure(
        actionFailure(error, failureLine(error, TASK_PAGE_WORDS.failed)),
      );
    }
  }
  useFailureToast(failure, {
    track: "task-dialogs: ask failed",
    retry: () => void submit(),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && request.isPending) return;
        setProblem(null);
        setFailure(null);
        onOpenChange(next);
      }}
      changed={changed}
      busy={request.isPending}
      title={TASK_PAGE_WORDS.askTitle}
      line={TASK_PAGE_WORDS.askHint}
      actions={
        <>
          <DialogCancel disabled={request.isPending} />
          <Button
            type="submit"
            form="task-ask-more-time"
            variant="main"
            pending={request.isPending}
            unmet={reason.trim() ? null : TASK_PAGE_WORDS.askReasonUnmet}
          >
            {TASK_PAGE_WORDS.send}
          </Button>
        </>
      }
    >
      <form
        id="task-ask-more-time"
        className="fr:flex fr:flex-col fr:gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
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
        <Field label={TASK_PAGE_WORDS.askReasonLabel} error={problem}>
          <TextArea
            value={reason}
            autoFocus
            placeholder={TASK_PAGE_WORDS.askReasonPlaceholder}
            maxLength={TASK_EXTENSION_REASON_MAX_LENGTH}
            onChange={(event) => {
              setReason(event.target.value);
              if (problem) setProblem(null);
            }}
          />
        </Field>
      </form>
    </Dialog>
  );
}

/**
 * A destructive step asked once (Take off this task, Delete): the way out
 * first, the red commit last.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  line,
  commit,
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  line: string;
  commit: string;
  pending: boolean;
  onConfirm: () => void;
}) {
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
            variant="quiet"
            disabled={pending}
            onClick={() => onOpenChange(false)}
          >
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            track="task-dialogs: commit"
            variant="danger"
            pending={pending}
            onClick={onConfirm}
          >
            {commit}
          </Button>
        </>
      }
    />
  );
}
