import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  BLOCK_CONFIRM_LABEL,
  BLOCK_FAILURE_BODY,
  BLOCK_NOT_A_MEMBER_BODY,
  blockConfirmBody,
  blockConfirmTitle,
  blockedLine,
  blockFailedTitle,
  isMemberNotFound,
} from "@repo/chat-core/block-copy";
import { CHAT_MUTE_COPY, muteIn } from "@repo/chat-core/chat-mute";
import {
  CHAT_TIMEOUT_COPY,
  runningTimeoutLine,
} from "@repo/chat-core/chat-timeout";
import {
  useBlockMember,
  useLiftChatTimeout,
  useMemberByUserId,
  useMuteMember,
  useNowDate,
  useTimeOutMember,
  useUnmuteMember,
} from "@repo/hooks";
import {
  formWrite,
  useAskFirst,
  type AskFirstWords,
} from "@repo/hooks/ask-first";
import {
  CHAT_MUTE_REASON_MAX,
  CHAT_TIMEOUT_DURATIONS,
  CHAT_TIMEOUT_REASON_MAX,
  CONTROL_WORDS,
  type ChatTimeoutDurationKey,
} from "@repo/validation";
import { color, space, text } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Choice } from "../ui/segments";
import { Sheet } from "../ui/sheet";
import { toast, toastLine } from "../ui/toast";

/** Who a moderation form is about: a member by `users.id`, and their name. */
export type ModerationTarget = { userId: string; name: string };

const DURATIONS = CHAT_TIMEOUT_DURATIONS.map((duration) => ({
  value: duration.key,
  label: duration.label,
}));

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
  const [duration, setDuration] = useState<ChatTimeoutDurationKey>("1h");
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const pending = timeOut.isPending || lift.isPending;

  const openedKey = target?.userId ?? null;
  const [openedFor, setOpenedFor] = useState(openedKey);
  if (openedKey !== openedFor) {
    setOpenedFor(openedKey);
    setDuration("1h");
    setReason("");
    setFailure(null);
  }

  const member = profile.data;
  const memberId = member?.id ?? null;
  const allowed = member?.viewer_can_timeout === true;
  const running = runningTimeoutLine(
    member?.chat_timeout_until,
    member?.chat_timeout_reason,
    now,
  );
  const close = () => {
    if (!pending) onClose();
  };
  const name = target?.name ?? "";
  const run = formWrite(onClose, setFailure, (line) =>
    toast({ line, track: "moderation-sheets: line" }),
  );

  return (
    <Sheet
      track="moderation-sheets: title"
      open={target !== null}
      onClose={close}
      title={CHAT_TIMEOUT_COPY.title(name)}
      changed={duration !== "1h" || reason !== ""}
      commit={{
        label: CHAT_TIMEOUT_COPY.commit,
        unmet: allowed ? null : CHAT_TIMEOUT_COPY.outOfReach,
        pending: timeOut.isPending,
        onPress: () => {
          if (!memberId || !allowed) return;
          setFailure(null);
          void run(
            timeOut.mutateAsync({ memberId, duration, reason }),
            CHAT_TIMEOUT_COPY.failed,
            CHAT_TIMEOUT_COPY.done(name),
          );
        },
      }}
      options={
        running && allowed ? (
          <Button
            variant="quiet"
            size="base"
            label={CHAT_TIMEOUT_COPY.lift}
            pending={lift.isPending}
            onPress={() => {
              if (!memberId) return;
              setFailure(null);
              void run(
                lift.mutateAsync({ memberId }),
                CHAT_TIMEOUT_COPY.liftFailed,
                CHAT_TIMEOUT_COPY.lifted(name),
              );
            }}
          />
        ) : null
      }
    >
      <View style={styles.body}>
        <Text style={styles.line}>{CHAT_TIMEOUT_COPY.effect}</Text>
        {running ? <Text style={styles.strong}>{running}</Text> : null}
        {member && !allowed ? (
          <Text accessibilityRole="alert" style={styles.line}>
            {CHAT_TIMEOUT_COPY.outOfReach}
          </Text>
        ) : (
          <>
            <Field label={CHAT_TIMEOUT_COPY.duration}>
              <Choice
                options={DURATIONS}
                value={duration}
                onChange={setDuration}
                label={CHAT_TIMEOUT_COPY.duration}
              />
            </Field>
            <Field label={CHAT_TIMEOUT_COPY.reason}>
              <TextField
                value={reason}
                maxLength={CHAT_TIMEOUT_REASON_MAX}
                placeholder={CHAT_TIMEOUT_COPY.reasonPlaceholder}
                onChangeText={setReason}
              />
            </Field>
          </>
        )}
        {failure ? (
          <Text accessibilityRole="alert" style={styles.failure}>
            {failure}
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}

/**
 * Mute's target: the member, and the channel the message was in, or `null`
 * from a member's page, which mutes in all channels (#7529).
 */
export type MuteTarget = ModerationTarget & {
  channel: { id: string; name: string } | null;
};

type MuteScope = "channel" | "everywhere";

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
  const [scope, setScope] = useState<MuteScope>("channel");
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const pending = mute.isPending || unmute.isPending;

  const openedKey = target
    ? `${target.userId}:${target.channel?.id ?? ""}`
    : null;
  const openingScope: MuteScope = target?.channel ? "channel" : "everywhere";
  const [openedFor, setOpenedFor] = useState(openedKey);
  if (openedKey !== openedFor) {
    setOpenedFor(openedKey);
    setScope(openingScope);
    setReason("");
    setFailure(null);
  }

  const member = profile.data;
  const memberId = member?.id ?? null;
  const allowed = member?.viewer_can_mute === true;
  const where = scope === "channel" ? (target?.channel ?? null) : null;
  const whereName = where?.name ?? null;
  const current = muteIn(member?.chat_mutes, where?.id ?? null);
  const close = () => {
    if (!pending) onClose();
  };
  const name = target?.name ?? "";
  const run = formWrite(onClose, setFailure, (line) =>
    toast({ line, track: "moderation-sheets: line" }),
  );
  const scopes = target?.channel
    ? [
        { value: "channel" as const, label: `#${target.channel.name}` },
        { value: "everywhere" as const, label: CHAT_MUTE_COPY.everywhere },
      ]
    : null;

  return (
    <Sheet
      track="moderation-sheets: title"
      open={target !== null}
      onClose={close}
      title={CHAT_MUTE_COPY.title(name, whereName)}
      changed={reason !== "" || scope !== openingScope}
      commit={{
        label: CHAT_MUTE_COPY.commit,
        unmet: allowed ? null : CHAT_MUTE_COPY.outOfReach,
        pending: mute.isPending,
        onPress: () => {
          if (!memberId || !allowed) return;
          setFailure(null);
          void run(
            mute.mutateAsync({
              memberId,
              channelId: where?.id ?? null,
              reason,
            }),
            CHAT_MUTE_COPY.failed,
            CHAT_MUTE_COPY.done(name, whereName),
          );
        },
      }}
      options={
        current && allowed ? (
          <Button
            track="moderation-sheets: unmute"
            variant="quiet"
            size="base"
            label={CHAT_MUTE_COPY.unmute(whereName)}
            pending={unmute.isPending}
            onPress={() => {
              if (!memberId) return;
              setFailure(null);
              void run(
                unmute.mutateAsync({ memberId, channelId: where?.id ?? null }),
                CHAT_MUTE_COPY.unmuteFailed,
                CHAT_MUTE_COPY.undone(name, whereName),
              );
            }}
          />
        ) : null
      }
    >
      <View style={styles.body}>
        <Text style={styles.line}>{CHAT_MUTE_COPY.effect(whereName)}</Text>
        {current ? (
          <Text style={styles.strong}>
            {CHAT_MUTE_COPY.mutedIn(whereName, current.reason)}
          </Text>
        ) : null}
        {member && !allowed ? (
          <Text accessibilityRole="alert" style={styles.line}>
            {CHAT_MUTE_COPY.outOfReach}
          </Text>
        ) : (
          <>
            {scopes ? (
              <Field label={CHAT_MUTE_COPY.where}>
                <Choice
                  options={scopes}
                  value={scope}
                  onChange={setScope}
                  label={CHAT_MUTE_COPY.where}
                />
              </Field>
            ) : null}
            <Field label={CHAT_MUTE_COPY.reason}>
              <TextField
                value={reason}
                maxLength={CHAT_MUTE_REASON_MAX}
                placeholder={CHAT_MUTE_COPY.reasonPlaceholder}
                onChangeText={setReason}
              />
            </Field>
          </>
        )}
        {failure ? (
          <Text accessibilityRole="alert" style={styles.failure}>
            {failure}
          </Text>
        ) : null}
      </View>
    </Sheet>
  );
}

/** Block's target: also whether the roster lists them (`blockConfirmBody`). */
export type BlockTarget = ModerationTarget & { inDirectory: boolean };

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
  const name = target?.name ?? "";
  return (
    <Dialog
      track="moderation-sheets: block confirm title"
      open={target !== null}
      title={blockConfirmTitle(name)}
      line={blockConfirmBody(target?.inDirectory ?? true, "in Settings")}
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
            pending={block.isPending}
            onPress={() => {
              if (!target) return;
              block.mutate(target.userId, {
                onSuccess: () => {
                  onClose();
                  toast({
                    line: blockedLine(name),
                    track: "moderation-sheets: blocked line",
                  });
                },
                onError: (error) => {
                  onClose();
                  const gone = isMemberNotFound(error);
                  if (gone) onNotAMember?.(target.userId);
                  toast({
                    line: toastLine(
                      blockFailedTitle(name),
                      gone ? BLOCK_NOT_A_MEMBER_BODY : BLOCK_FAILURE_BODY,
                    ),
                    track: "moderation-sheets: toast line",
                  });
                },
              });
            }}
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
