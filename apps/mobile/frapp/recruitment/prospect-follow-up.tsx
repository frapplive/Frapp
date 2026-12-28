import { useState } from "react";
import { StyleSheet, View } from "react-native";
import type { RushPipelineCandidate } from "@repo/hooks";
import {
  RUSH_PROSPECT_WORDS as WORDS,
  rushFollowUpCard,
} from "@repo/hooks/rush-prospect";
import {
  useRushFollowUpDone,
  useRushFollowUpForm,
} from "@repo/hooks/rush-prospect-side";
import { RUSH_FOLLOW_UP_NOTE_MAX } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { DateField } from "@repo/ui/phone/date-field";
import { AtInset } from "@repo/ui/phone/edge";
import { Field, TextField } from "@repo/ui/phone/field";
import { Sheet } from "@repo/ui/phone/sheet";
import { failed, RUSH_SAYS } from "./failed";
import { PressedTask, TaskStack } from "@repo/ui/phone/task-card";
import { AddMore } from "@repo/ui/phone/adding";

/**
 * Their follow-up as the task it is: what to do and by when, with a box that
 * ticks it off. A press changes it, and with none set there is what adds one,
 * for whoever may (`canEdit`).
 */
export function FollowUp({
  candidate,
  canEdit,
  viewerId,
  today,
}: {
  candidate: RushPipelineCandidate;
  canEdit: boolean;
  viewerId: string | null;
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const { pending, done } = useRushFollowUpDone(candidate, RUSH_SAYS);
  const card = rushFollowUpCard(candidate, viewerId, today);
  const edit = canEdit ? () => setOpen(true) : undefined;
  return (
    <>
      {card ? (
        <TaskStack>
          <PressedTask
            track="Prospect: follow-up"
            title={card.title}
            line={card.line}
            late={card.late}
            box={
              canEdit
                ? {
                    done: false,
                    held: pending,
                    label: `${WORDS.done}, ${card.title}`,
                    track: "Prospect: follow-up done",
                    onPress: done,
                  }
                : "open"
            }
            onOpen={edit}
          />
        </TaskStack>
      ) : edit ? (
        <AtInset>
          <AddMore
            track="Prospect: add a follow-up"
            words={WORDS.addFollowUp}
            onPress={edit}
          />
        </AtInset>
      ) : null}
      {open ? (
        <FollowUpSheet
          candidate={candidate}
          today={today}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function FollowUpSheet({
  candidate,
  today,
  onClose,
}: {
  candidate: RushPipelineCandidate;
  today: string;
  onClose: () => void;
}) {
  const form = useRushFollowUpForm({
    candidate,
    today,
    failed,
    onDone: onClose,
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={WORDS.followUp}
      changed={form.changed}
      commit={{
        label: WORDS.save,
        unmet: form.unmet,
        pending: form.pending,
        onPress: form.submit,
      }}
    >
      <View style={styles.fields}>
        <Field label={WORDS.whatToDo}>
          <TextField
            value={form.draft.note}
            maxLength={RUSH_FOLLOW_UP_NOTE_MAX}
            autoComplete="off"
            onChangeText={(note) => form.change({ note })}
          />
        </Field>
        <Field label={WORDS.when}>
          <DateField
            value={form.draft.day}
            placeholder={WORDS.pickDay}
            min={today}
            max={form.max}
            onChange={(day) => form.change({ day })}
          />
        </Field>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({ fields: { gap: space[4] } });
