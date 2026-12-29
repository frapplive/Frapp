import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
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
import { color, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Checkbox } from "@repo/ui/phone/checkbox";
import { DateField } from "@repo/ui/phone/date-field";
import { TimeField } from "@repo/ui/phone/time-field";
import { Dialog } from "@repo/ui/phone/dialog";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { TextArea } from "@repo/ui/phone/field";
import { Sheet } from "@repo/ui/phone/sheet";
import { toast } from "@repo/ui/phone/toast";

/**
 * The task screen's sheets, web's dialogs (`apps/web/frapp/tasks/
 * task-dialogs.tsx`) over the same `@repo/hooks/use-task-asks`: one reason
 * before it sends (Send back, Decline), Ask for more time, and the one
 * destructive question (Take off this task, Delete).
 */
export function ReasonSheet({
  open,
  onClose,
  ...ask
}: ReasonAsk & { open: boolean; onClose: () => void }) {
  const { title, line, label, placeholder, commit, maxLength, pending } = ask;
  const form = useReasonForm({ ...ask, onClose });
  useFailureToast(form.failure, {
    track: "task-sheets: send failed",
    retry: () => void form.submit(),
  });
  return (
    <Sheet
      track="task-sheets: title"
      open={open}
      onClose={form.close}
      title={title}
      height="fit"
      changed={form.changed}
      busy={pending}
      commit={{
        label: commit,
        track: "task-sheets: commit",
        unmet: form.unmet,
        pending,
        onPress: () => void form.submit(),
      }}
    >
      <View style={styles.sheet}>
        {/* A sentence, often longer than the head's one meta line. */}
        {line ? <Text style={styles.meta}>{line}</Text> : null}
        <TextArea
          value={form.reason}
          autoFocus
          placeholder={placeholder}
          accessibilityLabel={label}
          maxLength={maxLength}
          onChangeText={form.setReason}
        />
      </View>
    </Sheet>
  );
}

export function SendBackSheet({
  taskId,
  name,
  open,
  onClose,
}: {
  taskId: string;
  name: string;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <ReasonSheet
      open={open}
      onClose={onClose}
      {...useSendBackAsk({ taskId, name })}
    />
  );
}

export function DeclineSheet({
  taskId,
  requestId,
  name,
  open,
  onClose,
}: {
  taskId: string;
  requestId: string;
  name: string;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <ReasonSheet
      open={open}
      onClose={onClose}
      {...useDeclineAsk({ taskId, requestId, name })}
    />
  );
}

/** Ask for more time (R3Phones' More time), by `useAskMoreTime`. */
export function AskMoreTimeSheet({
  task,
  now,
  open,
  onClose,
}: {
  task: TaskRowModel;
  now: Date;
  open: boolean;
  onClose: () => void;
}) {
  const ask = useAskMoreTime({
    task,
    now,
    say: (line) => toast({ line, track: "task-sheets: extension asked line" }),
    onClose,
  });
  const { draft, setDraft, problem } = ask;
  useFailureToast(ask.failure, {
    track: "task-sheets: ask failed",
    retry: () => void ask.submit(),
  });
  return (
    <Sheet
      open={open}
      onClose={ask.close}
      title={TASK_PAGE_WORDS.askTitle}
      height="fit"
      changed={ask.changed}
      busy={ask.pending}
      commit={{
        label: TASK_PAGE_WORDS.send,
        unmet: ask.unmet,
        pending: ask.pending,
        onPress: () => void ask.submit(),
      }}
    >
      <View style={styles.sheet}>
        {draft ? (
          <View style={styles.due}>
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
          </View>
        ) : null}
        <TextArea
          value={ask.reason}
          placeholder={TASK_PAGE_WORDS.askReasonPlaceholder}
          accessibilityLabel={TASK_PAGE_WORDS.askReasonLabel}
          maxLength={TASK_EXTENSION_REASON_MAX_LENGTH}
          onChangeText={ask.typeReason}
        />
        {problem ? (
          <Text accessibilityLiveRegion="polite" style={styles.problem}>
            {problem}
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}

/**
 * One destructive step, asked once: the way out first, the red commit last.
 * With `agree`, a box to tick comes before the commit, for a loss one slip
 * should never cause (deleting minutes).
 */
export function ConfirmStep({
  open,
  onClose,
  title,
  line,
  agree,
  commit,
  pending,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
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
      track="task-sheets: title"
      open={open}
      title={title}
      line={line}
      onClose={() => (pending ? undefined : onClose())}
      actions={
        <>
          <Button
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            track="task-sheets: commit"
            variant="danger"
            label={commit}
            unmet={agree && !agreed ? agree.unmet : null}
            pending={pending}
            onPress={onConfirm}
          />
        </>
      }
    >
      {agree ? (
        <Checkbox
          checked={agreed}
          disabled={pending}
          track="task-sheets: agree"
          onCheckedChange={setAgreed}
        >
          {agree.label}
        </Checkbox>
      ) : null}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  sheet: { gap: space[3], paddingBottom: space[2] },
  meta: { ...text("meta"), color: color.textMuted },
  problem: { ...text("meta"), color: color.bad },
  due: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
