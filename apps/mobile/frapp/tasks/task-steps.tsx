import { TASK_FORM_LABELS } from "@repo/chat-core/task-form";
import type { TaskStepsView } from "@repo/hooks/task-steps";
import { TASK_SUBTASK_TITLE_MAX_LENGTH } from "@repo/validation";
import { TaskStep } from "@repo/ui/phone/task-card";
import { selectionHaptic } from "@repo/ui/phone/haptics";
import { PaperField } from "@repo/ui/phone/paper-field";
import { RemovePress } from "../ui/remove-press";
import { BoxPress } from "@repo/ui/phone/box";

/**
 * The steps on an opened task, web's `TaskSteps`: a press ticks one, its ×
 * takes it off, and the last line adds one, where Return keeps the keyboard
 * up for the next.
 */
export function TaskSteps({
  steps,
  onTick,
  held = false,
  onRemove,
  add,
}: TaskStepsView) {
  return (
    <>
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
                  onPress: () => {
                    selectionHaptic();
                    onTick(step);
                  },
                }}
              />
            ) : null
          }
          remove={
            onRemove
              ? (cross) => (
                  <RemovePress
                    track="note-steps: remove"
                    label={TASK_FORM_LABELS.removeStep(step.title)}
                    onPress={() => onRemove(step)}
                  >
                    {cross}
                  </RemovePress>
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
              role="body"
              label={TASK_FORM_LABELS.addStep}
              placeholder={add.placeholder}
              maxLength={TASK_SUBTASK_TITLE_MAX_LENGTH}
              value={add.typed}
              onChange={add.onType}
              onBlur={add.onBlur}
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={add.onAdd}
            />
          )}
        />
      ) : null}
    </>
  );
}
