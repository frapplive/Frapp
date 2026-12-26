"use client";

import { useState } from "react";
import { TASK_FORM_LABELS } from "@repo/chat-core/task-form";
import { TASK_SUBTASKS_MAX } from "@repo/validation";
import { failureLine } from "./error-copy";
import type { Notice } from "./use-failure-line";
import { withTypedStep, type TaskFormModel } from "./use-task-form";
import { TASK_PAGE_WORDS, type TaskPageSteps } from "./use-task-page";
import {
  useAddSubtask,
  useRemoveStepWithUndo,
  useSetSubtaskDone,
} from "./use-tasks";

export type NoteStepRow = { key: string; title: string; done: boolean };

/** The steps on a task's note, as either app's `NoteSteps` takes them. */
export interface NoteStepsView {
  steps: readonly NoteStepRow[];
  /** Nothing is ticked on a task still being written. */
  onTick?: (step: NoteStepRow) => void;
  /** Theirs to see, not to tick. */
  held?: boolean;
  onRemove?: (step: NoteStepRow) => void;
  /** The last line, which adds one: not once the steps are full. */
  add?: {
    typed: string;
    placeholder: string;
    onType: (typed: string) => void;
    onAdd: () => void;
    onBlur?: () => void;
  };
}

const placeholderAfter = (count: number) =>
  count > 0 ? TASK_FORM_LABELS.stepPlaceholder : TASK_FORM_LABELS.addStep;

/**
 * A new task's steps (#4003), written on its note: Enter adds one, and so
 * does leaving the line. `act` is the form's action with the step still being
 * typed, so none is lost (#7976).
 */
export function useStepsToWrite(
  {
    draft,
    update,
    onAction,
  }: Pick<TaskFormModel, "draft" | "update" | "onAction">,
  /** Whether the form has steps (`taskFormRows`). */
  shown: boolean,
): { steps: NoteStepsView | null; act: () => void } {
  const [typed, setTyped] = useState("");
  const rows = draft.steps.map((title, index) => ({
    key: `${index}-${title}`,
    title,
    done: false,
  }));
  const change = (steps: string[]) => {
    const next = { ...draft, steps };
    update(next);
    return next;
  };
  const add = () => {
    const steps = shown ? withTypedStep(draft.steps, typed) : null;
    if (!steps) return undefined;
    setTyped("");
    return change(steps);
  };
  return {
    act: () => onAction(add()),
    steps: shown
      ? {
          steps: rows,
          onRemove: ({ key }) =>
            void change(
              rows.filter((row) => row.key !== key).map(({ title }) => title),
            ),
          add:
            rows.length < TASK_SUBTASKS_MAX
              ? {
                  typed,
                  placeholder: placeholderAfter(rows.length),
                  onType: setTyped,
                  onAdd: () => void add(),
                  onBlur: () => void add(),
                }
              : undefined,
        }
      : null,
  };
}

/**
 * A task's steps on its page (#7914): the assignee or an officer ticks one,
 * and an officer (`tasks:manage`) adds and removes them. While the chapter
 * can't change anything (`hold`) a press on a box says why, as the box by the
 * task's name does, and no step is added or taken off.
 */
export function useNoteSteps(
  taskId: string,
  { rows, canTick, canEdit, full }: TaskPageSteps,
  { hold, notify }: { hold: string | null; notify: (notice: Notice) => void },
): NoteStepsView {
  const [typed, setTyped] = useState("");
  const tick = useSetSubtaskDone();
  const add = useAddSubtask();
  const remove = useRemoveStepWithUndo();
  const edits = canEdit && hold === null;
  const failed = (error: unknown) =>
    notify({
      failed: true,
      line: failureLine(error, TASK_PAGE_WORDS.stepFailed),
    });
  return {
    steps: rows.map(({ id, title, done }) => ({ key: id, title, done })),
    held: !canTick,
    onTick: ({ key, done }) =>
      hold !== null
        ? notify({ line: hold })
        : tick.mutate(
            { taskId, subtaskId: key, done: !done },
            { onError: failed },
          ),
    onRemove: edits
      ? ({ key, title, done }) =>
          remove.remove(
            taskId,
            { id: key, title, done },
            {
              failed,
              removed: (undo) =>
                notify({
                  line: TASK_PAGE_WORDS.stepRemoved,
                  action: { label: TASK_PAGE_WORDS.undo, onAction: undo },
                }),
            },
          )
      : undefined,
    add:
      edits && !full
        ? {
            typed,
            placeholder: placeholderAfter(rows.length),
            onType: setTyped,
            onAdd: () => {
              const title = typed.trim();
              if (!title) return;
              add.mutate({ taskId, title }, { onError: failed });
              setTyped("");
            },
          }
        : undefined,
  };
}
