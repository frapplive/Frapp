import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  useDeclineTaskExtension,
  useRejectTask,
  useRequestTaskExtension,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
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
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { DateField, TimeField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { TextArea } from "../ui/field";
import { Sheet } from "../ui/sheet";
import { toast } from "../ui/toast";

/**
 * The task screen's sheets, web's dialogs (`apps/web/frapp/tasks/
 * task-dialogs.tsx`) with their words in their order: one reason before it
 * sends (Send back, Decline), Ask for more time, and the one destructive
 * question (Take off this task, Delete).
 */
export function ReasonSheet({
  open,
  onClose,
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
  open: boolean;
  onClose: () => void;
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
  const [problem, setProblem] = useState<string | null>(null);
  const trimmed = reason.trim();
  const close = () => {
    if (pending) return;
    setProblem(null);
    onClose();
  };
  const submit = async () => {
    if ((!trimmed && unmet) || pending) return;
    setProblem(null);
    try {
      await onSend(trimmed);
      setReason("");
      onClose();
    } catch (error) {
      setProblem(`${failed} ${errorCopy(error)}`);
    }
  };
  return (
    <Sheet open={open} onClose={close} label={title} height="fit">
      <View style={styles.sheet}>
        <View style={styles.head}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          {line ? <Text style={styles.meta}>{line}</Text> : null}
        </View>
        <TextArea
          value={reason}
          autoFocus
          placeholder={placeholder}
          accessibilityLabel={label}
          maxLength={maxLength}
          onChangeText={(next) => {
            setReason(next);
            if (problem) setProblem(null);
          }}
        />
        {problem ? (
          <Text accessibilityLiveRegion="polite" style={styles.problem}>
            {problem}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={close}
          />
          <Button
            variant="main"
            label={commit}
            unmet={trimmed || !unmet ? null : unmet}
            pending={pending}
            onPress={() => void submit()}
          />
        </View>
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
  const reject = useRejectTask();
  return (
    <ReasonSheet
      open={open}
      onClose={onClose}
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
  const decline = useDeclineTaskExtension();
  return (
    <ReasonSheet
      open={open}
      onClose={onClose}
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

/** Ask for more time (R3Phones' More time): a new due, and why. */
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
  const request = useRequestTaskExtension();
  const [draft, setDraft] = useState(() => extensionDraftOf(task, now));
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const close = () => {
    if (request.isPending) return;
    setProblem(null);
    onClose();
  };
  const submit = async () => {
    if (!draft || request.isPending) return;
    const ask = extensionAsk(task, draft, reason, now);
    if (!ask.ok) {
      setProblem(ask.problem);
      return;
    }
    setProblem(null);
    try {
      const result = await request.mutateAsync({ id: task.id, body: ask.body });
      toast({ line: extensionAskedLine(result, now) });
      setReason("");
      onClose();
    } catch (error) {
      setProblem(`${TASK_PAGE_WORDS.failed} ${errorCopy(error)}`);
    }
  };
  return (
    <Sheet
      open={open}
      onClose={close}
      label={TASK_PAGE_WORDS.askTitle}
      height="fit"
    >
      <View style={styles.sheet}>
        <View style={styles.head}>
          <Text accessibilityRole="header" style={styles.title}>
            {TASK_PAGE_WORDS.askTitle}
          </Text>
          <Text style={styles.meta}>{TASK_PAGE_WORDS.askHint}</Text>
        </View>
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
          value={reason}
          placeholder={TASK_PAGE_WORDS.askReasonPlaceholder}
          accessibilityLabel={TASK_PAGE_WORDS.askReasonLabel}
          maxLength={TASK_EXTENSION_REASON_MAX_LENGTH}
          onChangeText={(next) => {
            setReason(next);
            if (problem) setProblem(null);
          }}
        />
        {problem ? (
          <Text accessibilityLiveRegion="polite" style={styles.problem}>
            {problem}
          </Text>
        ) : null}
        <View style={styles.actions}>
          <Button
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={close}
          />
          <Button
            variant="main"
            label={TASK_PAGE_WORDS.send}
            unmet={reason.trim() ? null : TASK_PAGE_WORDS.askReasonLabel}
            pending={request.isPending}
            onPress={() => void submit()}
          />
        </View>
      </View>
    </Sheet>
  );
}

/** One destructive step, asked once: the way out first, the red commit last. */
export function ConfirmStep({
  open,
  onClose,
  title,
  line,
  commit,
  pending,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  line: string;
  commit: string;
  pending: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog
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
            variant="danger"
            label={commit}
            pending={pending}
            onPress={onConfirm}
          />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  sheet: {
    gap: space[3],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[2],
  },
  head: { gap: space[1] },
  title: { ...text("title"), color: color.text },
  meta: { ...text("meta"), color: color.textMuted },
  problem: { ...text("meta"), color: color.bad },
  due: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: space[2],
  },
});
