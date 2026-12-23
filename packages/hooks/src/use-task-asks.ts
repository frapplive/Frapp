"use client";

import { useState } from "react";
import type { ActionFailure } from "@repo/chat-core/failed-send-notice";
import {
  TASK_EXTENSION_REASON_MAX_LENGTH,
  TASK_SEND_BACK_REASON_MAX,
} from "@repo/validation";
import { failureLine } from "./error-copy";
import {
  extensionAsk,
  extensionAskedLine,
  extensionDraftOf,
} from "./task-more-time";
import type { TaskRowModel } from "./task-page";
import { actionFailure } from "./use-failure-line";
import { TASK_PAGE_WORDS } from "./use-task-page";
import {
  useDeclineTaskExtension,
  useRequestTaskExtension,
} from "./use-task-extensions";
import { useRejectTask } from "./use-tasks";

/**
 * What a task's page asks before it sends: Send back and Decline, which
 * want a reason, and Ask for more time. Web draws them as dialogs
 * (`apps/web/frapp/tasks/task-dialogs.tsx`), the phone as sheets
 * (`apps/mobile/frapp/tasks/task-sheets.tsx`).
 */

/** One reason asked before something sends. */
export interface ReasonAsk {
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
}

/**
 * A {@link ReasonAsk}'s field and send: the commit waits for a reason, and a
 * refusal leaves it open on what was typed. `onClose` runs once it is sent
 * or put away, never while a send is on its way.
 */
export function useReasonForm({
  unmet,
  pending,
  onSend,
  failed = TASK_PAGE_WORDS.failed,
  onClose,
}: Pick<ReasonAsk, "unmet" | "pending" | "onSend" | "failed"> & {
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const trimmed = reason.trim();
  const waits = trimmed || !unmet ? null : unmet;
  return {
    reason,
    setReason,
    changed: trimmed !== "",
    unmet: waits,
    failure,
    submit: async () => {
      if (waits || pending) return;
      setFailure(null);
      try {
        await onSend(trimmed);
        setReason("");
        onClose();
      } catch (error) {
        setFailure(actionFailure(error, failureLine(error, failed)));
      }
    },
    close: () => {
      if (pending) return;
      setFailure(null);
      onClose();
    },
  };
}

/** Send back, with what needs to change (R3Task, R3Phones). */
export function useSendBackAsk({
  taskId,
  name,
}: {
  taskId: string;
  /** Whose work goes back, under the title. */
  name: string;
}): ReasonAsk {
  const reject = useRejectTask();
  return {
    title: TASK_PAGE_WORDS.sendBackTitle,
    line: name,
    label: TASK_PAGE_WORDS.sendBackLabel,
    placeholder: TASK_PAGE_WORDS.sendBackPlaceholder,
    unmet: TASK_PAGE_WORDS.sendBackUnmet,
    commit: TASK_PAGE_WORDS.sendBack,
    maxLength: TASK_SEND_BACK_REASON_MAX,
    pending: reject.isPending,
    onSend: async (comment) => {
      await reject.mutateAsync({ id: taskId, body: { comment } });
    },
  };
}

/** Decline more time, with why (R3Task's Decline). */
export function useDeclineAsk({
  taskId,
  requestId,
  name,
}: {
  taskId: string;
  requestId: string;
  name: string;
}): ReasonAsk {
  const decline = useDeclineTaskExtension();
  return {
    title: TASK_PAGE_WORDS.declineTitle,
    line: name,
    label: TASK_PAGE_WORDS.declineLabel,
    placeholder: TASK_PAGE_WORDS.declinePlaceholder,
    unmet: TASK_PAGE_WORDS.declineUnmet,
    commit: TASK_PAGE_WORDS.decline,
    maxLength: TASK_EXTENSION_REASON_MAX_LENGTH,
    pending: decline.isPending,
    onSend: async (reason) => {
      await decline.mutateAsync({ taskId, requestId, reason });
    },
  };
}

/**
 * Ask for more time (R3Phones' More time): a new due, a day on by default
 * (the longest approved without an officer), and why. What the API answers
 * is said with `say`: granted at once, or waiting on an officer.
 */
export function useAskMoreTime({
  task,
  now,
  say,
  onClose,
}: {
  task: TaskRowModel;
  now: Date;
  say: (line: string) => void;
  onClose: () => void;
}) {
  const request = useRequestTaskExtension();
  const pending = request.isPending;
  const [opening] = useState(() => extensionDraftOf(task, now));
  const [draft, setDraft] = useState(opening);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  return {
    /** The new due, or `null` for a task with none. */
    draft,
    setDraft,
    reason,
    typeReason: (next: string) => {
      setReason(next);
      if (problem) setProblem(null);
    },
    /** What the due or the reason is refused for, said under the reason. */
    problem,
    failure,
    pending,
    unmet: reason.trim() ? null : TASK_PAGE_WORDS.askReasonUnmet,
    changed:
      reason.trim() !== "" ||
      draft?.date !== opening?.date ||
      draft?.time !== opening?.time,
    submit: async () => {
      if (!draft || pending) return;
      const ask = extensionAsk(task, draft, reason, now);
      if (!ask.ok) {
        setProblem(ask.problem);
        return;
      }
      setProblem(null);
      setFailure(null);
      try {
        const result = await request.mutateAsync({
          id: task.id,
          body: ask.body,
        });
        say(extensionAskedLine(result, now));
        setReason("");
        onClose();
      } catch (error) {
        setFailure(
          actionFailure(error, failureLine(error, TASK_PAGE_WORDS.failed)),
        );
      }
    },
    close: () => {
      if (pending) return;
      setProblem(null);
      setFailure(null);
      onClose();
    },
  };
}
