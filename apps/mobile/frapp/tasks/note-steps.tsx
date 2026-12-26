import { Pressable, StyleSheet } from "react-native";
import { TASK_FORM_LABELS } from "@repo/chat-core/task-form";
import { TASK_SUBTASK_TITLE_MAX_LENGTH } from "@repo/validation";
import { opacity, size, space } from "@repo/theme/phone";
import { NoteStep } from "@repo/ui/phone/task-note";
import { selectionHaptic } from "@/lib/haptics";
import { BoxPress } from "../ui/paper";
import { PaperField } from "../ui/paper-field";
import { pressTag } from "../ui/press-name";
import { touchReach } from "../ui/touch";

export type Step = { key: string; title: string; done: boolean };

/**
 * The steps on a task's note, web's `NoteSteps`: a press ticks one, its ×
 * takes it off, and the last line adds one, where Return keeps the keyboard
 * up for the next.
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
    <>
      {steps.map((step) => (
        <NoteStep
          key={step.key}
          step={step.done ? "done" : "open"}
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
                  <Pressable
                    {...pressTag("note-steps: remove")}
                    accessibilityRole="button"
                    accessibilityLabel={TASK_FORM_LABELS.removeStep(step.title)}
                    hitSlop={CROSS_REACH}
                    onPress={() => onRemove(step)}
                    style={({ pressed }) => [
                      styles.cross,
                      pressed && styles.pressed,
                    ]}
                  >
                    {cross}
                  </Pressable>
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

/** The cross is a small thing, and a touch on it answers across 44. */
const CROSS_REACH = touchReach(size.controlSmall);

const styles = StyleSheet.create({
  cross: {
    width: size.controlSmall,
    height: size.controlSmall,
    marginRight: -space[1.5],
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: { opacity: opacity.pressed },
});
