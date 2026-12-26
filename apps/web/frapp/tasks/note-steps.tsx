"use client";

import { TASK_FORM_LABELS } from "@repo/chat-core/task-form";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { NoteStep } from "@repo/ui/web/task-note";
import { TASK_SUBTASK_TITLE_MAX_LENGTH } from "@repo/validation";
import { IconButton } from "../ui/icon-button";
import { BoxPress } from "../ui/paper";
import { PaperField } from "../ui/paper-field";

export type Step = { key: string; title: string; done: boolean };

/**
 * The steps on a task's note, the phone's `NoteSteps`: a press ticks one, its
 * × takes it off, and the last line adds one, where Enter keeps the cursor
 * for the next.
 */
export function NoteSteps({
  steps,
  onTick,
  held = false,
  onRemove,
  add,
}: {
  steps: readonly Step[];
  /** Nothing is ticked on a task still being written. */
  onTick?: (step: Step) => void;
  /** Theirs to see, not to tick. */
  held?: boolean;
  onRemove?: (step: Step) => void;
  add?: {
    typed: string;
    placeholder: string;
    onType: (typed: string) => void;
    onAdd: () => void;
    onBlur?: () => void;
  };
}) {
  return (
    <section aria-label={TASK_FORM_LABELS.steps}>
      {steps.map((step) => (
        <NoteStep
          key={step.key}
          step={step.done ? "done" : "open"}
          words={step.title}
          over={
            onTick ? (
              <BoxPress
                className="fr:inset-0"
                box={{
                  done: step.done,
                  held,
                  label: step.title,
                  track: "note-steps: tick",
                  onPress: () => onTick(step),
                }}
              />
            ) : null
          }
          remove={
            onRemove
              ? (cross) => (
                  <IconButton
                    surface="paper"
                    size="small"
                    track="note-steps: remove"
                    label={TASK_FORM_LABELS.removeStep(step.title)}
                    word={TASK_PAGE_WORDS.removeStepWord}
                    className="fr:-mr-1.5"
                    onClick={() => onRemove(step)}
                  >
                    {cross}
                  </IconButton>
                )
              : undefined
          }
        />
      ))}
      {add ? (
        <NoteStep
          step="add"
          words={(at) => (
            <PaperField
              at={at}
              label={TASK_FORM_LABELS.addStep}
              placeholder={add.placeholder}
              maxLength={TASK_SUBTASK_TITLE_MAX_LENGTH}
              value={add.typed}
              onChange={add.onType}
              onBlur={add.onBlur}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  add.onAdd();
                }
              }}
            />
          )}
        />
      ) : null}
    </section>
  );
}
