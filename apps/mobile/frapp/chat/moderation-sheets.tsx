import { StyleSheet, Text, View } from "react-native";
import { BLOCK_CONFIRM_LABEL } from "@repo/chat-core/block-copy";
import { CHAT_MUTE_COPY } from "@repo/chat-core/chat-mute";
import { CHAT_TIMEOUT_COPY } from "@repo/chat-core/chat-timeout";
import {
  useBlockMember,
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
  type BlockTarget,
  type ModerationTarget,
  type ModerationToasts,
  type MuteTarget,
} from "@repo/hooks/moderation-forms";
import {
  CHAT_MUTE_REASON_MAX,
  CHAT_TIMEOUT_REASON_MAX,
  CONTROL_WORDS,
} from "@repo/validation";
import { color, space, text } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Choice } from "../ui/segments";
import { Sheet } from "../ui/sheet";
import { toast, toastLine } from "../ui/toast";

const TOASTS: ModerationToasts = {
  say: (line) => toast({ line, track: "moderation-sheets: line" }),
  sayFailed: (title, reason) =>
    toast({
      line: toastLine(title, reason),
      track: "moderation-sheets: toast line",
    }),
};

const BLOCK_TOASTS: ModerationToasts = {
  say: (line) => toast({ line, track: "moderation-sheets: blocked line" }),
  sayFailed: TOASTS.sayFailed,
};

/**
 * Time a member out from a message's sheet (#6006), web's dialog as a sheet
 * (`moderation-dialogs.tsx` there): how long, an optional reason they see,
 * and Lift timeout while one runs. The profile read says first when they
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

  return (
    <Sheet
      track="moderation-sheets: title"
      open={form.open}
      onClose={form.close}
      title={form.title}
      changed={form.changed}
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
            size="base"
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
          <>
            <Field label={CHAT_TIMEOUT_COPY.duration}>
              <Choice
                options={TIMEOUT_DURATION_CHOICES}
                value={form.duration}
                onChange={form.setDuration}
                label={CHAT_TIMEOUT_COPY.duration}
              />
            </Field>
            <Field label={CHAT_TIMEOUT_COPY.reason}>
              <TextField
                value={form.reason}
                maxLength={CHAT_TIMEOUT_REASON_MAX}
                placeholder={CHAT_TIMEOUT_COPY.reasonPlaceholder}
                onChangeText={form.setReason}
              />
            </Field>
          </>
        )}
        {form.failure ? (
          <Text accessibilityRole="alert" style={styles.failure}>
            {form.failure}
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}

/**
 * Mute a member from a message's sheet (#6334), web's dialog as a sheet:
 * this channel or all channels, an optional reason they see, and Unmute
 * where they already are (`viewer_can_mute` says first when they can't be).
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

  return (
    <Sheet
      track="moderation-sheets: title"
      open={form.open}
      onClose={form.close}
      title={form.title}
      changed={form.changed}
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
            size="base"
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
        ) : (
          <>
            {form.scopes ? (
              <Field label={CHAT_MUTE_COPY.where}>
                <Choice
                  options={form.scopes}
                  value={form.scope}
                  onChange={form.setScope}
                  label={CHAT_MUTE_COPY.where}
                />
              </Field>
            ) : null}
            <Field label={CHAT_MUTE_COPY.reason}>
              <TextField
                value={form.reason}
                maxLength={CHAT_MUTE_REASON_MAX}
                placeholder={CHAT_MUTE_COPY.reasonPlaceholder}
                onChangeText={form.setReason}
              />
            </Field>
          </>
        )}
        {form.failure ? (
          <Text accessibilityRole="alert" style={styles.failure}>
            {form.failure}
          </Text>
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
}: {
  target: BlockTarget | null;
  onClose: () => void;
  /**
   * The API answered "not a member" (`isMemberNotFound`), the one sure sign
   * they left: the caller stops offering Block for them, as today's does.
   */
  onNotAMember?: (userId: string) => void;
}) {
  const block = useBlockMember();
  const form = useBlockForm({
    target,
    onClose,
    onNotAMember,
    settingsPlace: "in Settings",
    block,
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
            size="base"
            label={CONTROL_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="danger"
            size="base"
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
  ...write
}: AskFirstWords & {
  open: boolean;
  onClose: () => void;
}) {
  const ask = useAskFirst({
    ...write,
    onClose,
    say: (title, why) =>
      toast({
        line: why ? toastLine(title, why) : title,
        track: "moderation-sheets: toast line",
      }),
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
            size="base"
            label={CONTROL_WORDS.cancel}
            onPress={ask.cancel}
          />
          <Button
            track="moderation-sheets: commit"
            variant="main"
            size="base"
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
  failure: { ...text("meta"), color: color.bad },
});
