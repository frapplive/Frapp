import { StyleSheet, Text, View } from "react-native";
import { BLOCK_CONFIRM_LABEL } from "@repo/chat-core/block-copy";
import { CHAT_MUTE_COPY } from "@repo/chat-core/chat-mute";
import { CHAT_TIMEOUT_COPY } from "@repo/chat-core/chat-timeout";
import {
  useBlockMember,
  useBlockSharedPerson,
  useLiftChatTimeout,
  useMemberByUserId,
  useMuteMember,
  useNowDate,
  useTimeOutMember,
  useUnmuteMember,
} from "@repo/hooks";
import { useAskFirst, type AskFirstWords } from "@repo/hooks/ask-first";
import {
  TIMEOUT_DURATION_CHOICES,
  useBlockForm,
  useMuteForm,
  useTimeOutForm,
  type ModerationTarget,
  type ModerationToasts,
  type MuteTarget,
} from "@repo/hooks/moderation-forms";
import { CONTROL_WORDS, toastLine } from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Field } from "@repo/ui/phone/field";
import { Choice } from "@repo/ui/phone/segments";
import { Sheet } from "@repo/ui/phone/sheet";
import { errorToast, tellAs } from "@repo/ui/phone/toast";

const TOASTS: ModerationToasts = {
  say: tellAs("moderation-sheets: line"),
  sayFailed: (title, reason) =>
    errorToast({
      line: toastLine(title, reason),
      track: "moderation-sheets: toast line",
    }),
};

const BLOCK_TOASTS: ModerationToasts = {
  say: tellAs("moderation-sheets: blocked line"),
  sayFailed: TOASTS.sayFailed,
};

/**
 * Time a member out from a message's sheet (#6006), web's dialog as a sheet
 * (`moderation-dialogs.tsx` there): how long, and Lift timeout while one
 * runs (no reason since #8299). The profile read says first when they
 * rank too high (`viewer_can_timeout`); the server checks again.
 */
export function TimeOutSheet({
  target,
  onClose,
}: {
  target: ModerationTarget | null;
  onClose: () => void;
}) {
  const profile = useMemberByUserId(target?.userId ?? "");
  const timeOut = useTimeOutMember();
  const lift = useLiftChatTimeout();
  const now = useNowDate();
  const form = useTimeOutForm({
    target,
    onClose,
    profile,
    now,
    timeOut,
    lift,
    toasts: TOASTS,
  });
  useFailureToast(form.failure, {
    track: "Time out: failed",
    retry: () =>
      form.failure?.of === "undo" ? form.liftTimeout() : form.submit(),
  });

  return (
    <Sheet
      track="moderation-sheets: title"
      open={form.open}
      onClose={form.close}
      title={form.title}
      changed={form.changed}
      busy={form.timeOutPending || form.liftPending}
      commit={{
        label: CHAT_TIMEOUT_COPY.commit,
        unmet: form.allowed ? null : CHAT_TIMEOUT_COPY.outOfReachWord,
        pending: form.timeOutPending,
        onPress: form.submit,
      }}
      options={
        form.canLift ? (
          <Button
            variant="quiet"
            label={CHAT_TIMEOUT_COPY.lift}
            pending={form.liftPending}
            onPress={form.liftTimeout}
          />
        ) : null
      }
    >
      <View style={styles.body}>
        <Text style={styles.line}>{CHAT_TIMEOUT_COPY.effect}</Text>
        {form.running ? (
          <Text style={styles.strong}>{form.running}</Text>
        ) : null}
        {form.outOfReach ? (
          <Text accessibilityRole="alert" style={styles.line}>
            {CHAT_TIMEOUT_COPY.outOfReach}
          </Text>
        ) : (
          <Field label={CHAT_TIMEOUT_COPY.duration}>
            <Choice
              options={TIMEOUT_DURATION_CHOICES}
              value={form.duration}
              onChange={form.setDuration}
              label={CHAT_TIMEOUT_COPY.duration}
            />
          </Field>
        )}
      </View>
    </Sheet>
  );
}

/**
 * Mute a member from a message's sheet (#6334), web's dialog as a sheet:
 * this channel or all channels, and Unmute where they already are (no
 * reason since #8299) (`viewer_can_mute` says first when they can't be).
 */
export function MuteSheet({
  target,
  onClose,
}: {
  target: MuteTarget | null;
  onClose: () => void;
}) {
  const profile = useMemberByUserId(target?.userId ?? "");
  const mute = useMuteMember();
  const unmute = useUnmuteMember();
  const form = useMuteForm({
    target,
    onClose,
    profile,
    mute,
    unmute,
    toasts: TOASTS,
  });
  useFailureToast(form.failure, {
    track: "Mute: failed",
    retry: () =>
      form.failure?.of === "undo" ? form.unmuteMember() : form.submit(),
  });

  return (
    <Sheet
      track="moderation-sheets: title"
      open={form.open}
      onClose={form.close}
      title={form.title}
      changed={form.changed}
      busy={form.mutePending || form.unmutePending}
      commit={{
        label: CHAT_MUTE_COPY.commit,
        unmet: form.allowed ? null : CHAT_MUTE_COPY.outOfReachWord,
        pending: form.mutePending,
        onPress: form.submit,
      }}
      options={
        form.canUnmute ? (
          <Button
            track="moderation-sheets: unmute"
            variant="quiet"
            label={form.unmuteLabel}
            pending={form.unmutePending}
            onPress={form.unmuteMember}
          />
        ) : null
      }
    >
      <View style={styles.body}>
        <Text style={styles.line}>{form.effect}</Text>
        {form.currentLine ? (
          <Text style={styles.strong}>{form.currentLine}</Text>
        ) : null}
        {form.outOfReach ? (
          <Text accessibilityRole="alert" style={styles.line}>
            {CHAT_MUTE_COPY.outOfReach}
          </Text>
        ) : form.scopes ? (
          <Field label={CHAT_MUTE_COPY.where}>
            <Choice
              options={form.scopes}
              value={form.scope}
              onChange={form.setScope}
              label={CHAT_MUTE_COPY.where}
            />
          </Field>
        ) : null}
      </View>
    </Sheet>
  );
}

/**
 * Asks, then blocks a message's sender (#2687), in today's words
 * (`@repo/chat-core/block-copy`, "in Settings" where the phone keeps the
 * Blocked members list). The block list's cache takes it, and the
 * timeline redraws their rows as the blocked placeholder.
 */
export function BlockDialog({
  target,
  onClose,
  onNotAMember,
  sharedChannelId = null,
}: {
  target: ModerationTarget | null;
  onClose: () => void;
  /** The conversation between chapters they are in, which is how one is found. */
  sharedChannelId?: string | null;
  /**
   * The API answered "not a member" (`isMemberNotFound`), the one sure sign
   * they left: the caller stops offering Block for them, as today's does.
   */
  onNotAMember?: (userId: string) => void;
}) {
  const between = sharedChannelId !== null;
  const blockMember = useBlockMember();
  const blockShared = useBlockSharedPerson(sharedChannelId ?? "");
  const form = useBlockForm({
    target,
    onClose,
    onNotAMember,
    block: between ? blockShared : blockMember,
    between,
    toasts: BLOCK_TOASTS,
  });

  return (
    <Dialog
      track="moderation-sheets: block confirm title"
      open={form.open}
      title={form.title}
      line={form.line}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="danger"
            label={BLOCK_CONFIRM_LABEL}
            pending={form.pending}
            onPress={form.confirm}
          />
        </>
      }
    />
  );
}

/**
 * Asks before one quick undo from a member's page (#7529), with the words
 * and write `@repo/hooks/ask-first` gives it (`useLiftTimeoutAsk`,
 * `useUnmuteAsk`, `useUnblockAsk`), as today's
 * profile asks: Lift timeout, Unmute in a channel, and Unblock. Web's
 * `AskFirst` in `moderation-dialogs.tsx`. `run` does the write; the dialog
 * closes, then a toast says what happened or why it didn't.
 */
export function AskFirst({
  open,
  onClose,
  title,
  line,
  commit,
  danger = false,
  ...write
}: AskFirstWords & {
  open: boolean;
  onClose: () => void;
}) {
  const ask = useAskFirst({
    ...write,
    onClose,
    tell: tellAs("moderation-sheets: ask first"),
  });
  return (
    <Dialog
      track="moderation-sheets: title"
      open={open}
      title={title}
      line={line}
      onClose={ask.cancel}
      actions={
        <>
          <Button
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={ask.cancel}
          />
          <Button
            track="moderation-sheets: commit"
            variant={danger ? "danger" : "main"}
            label={commit}
            pending={ask.pending}
            onPress={ask.confirm}
          />
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  body: { gap: space[3], paddingBottom: space[2] },
  line: { ...text("body"), color: color.textMuted },
  strong: { ...text("body", "semibold"), color: color.text },
});
