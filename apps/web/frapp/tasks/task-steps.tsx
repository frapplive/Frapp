"use client";

import { TASK_FORM_LABELS } from "@repo/chat-core/task-form";
import type { TaskStepsView } from "@repo/hooks/task-steps";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { TaskStep } from "@repo/ui/web/task-card";
import { TASK_SUBTASK_TITLE_MAX_LENGTH } from "@repo/validation";
import { IconButton } from "@repo/ui/web/icon-button";
import { PaperField } from "@repo/ui/web/paper-field";
import { BoxPress } from "@repo/ui/web/box";

/**
 * The steps on an opened task, the phone's `TaskSteps`: a press ticks one, its
 * × takes it off, and the last line adds one, where Enter keeps the cursor
 * for the next.
 */
export function TaskSteps({
  steps,
  onTick,
  held = false,
  onRemove,
  add,
}: TaskStepsView) {
  return (
    <section aria-label={TASK_FORM_LABELS.steps}>
      {steps.map((step) => (
        <TaskStep
          key={step.key}
          step={step.done ? "done" : "open"}
          held={held}
          words={step.title}
          over={
            onTick ? (
              <BoxPress
                over="row"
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
                  <div className="fr:-mr-1.5">
                    <IconButton
                      size="small"
                      track="note-steps: remove"
                      label={TASK_FORM_LABELS.removeStep(step.title)}
                      word={TASK_PAGE_WORDS.removeStepWord}

                      onClick={() => onRemove(step)}
                    >
                      {cross}
                    </IconButton>
                  </div>
                )
              : undefined
          }
        />
      ))}
      {add ? (
        <TaskStep
          step="add"
          words={(at) => (
            <PaperField
              on="task"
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
