"use client";

import { useState } from "react";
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
import { toastLine } from "../root/toast-bridge";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Choice } from "../ui/segments";
import { toast } from "../ui/toast";

/** Who a moderation dialog is about: a member by `users.id`, and their name. */
export type ModerationTarget = { userId: string; name: string };

const DURATIONS = CHAT_TIMEOUT_DURATIONS.map((duration) => ({
  value: duration.key,
  label: duration.label,
}));

/**
 * Time a member out of the chapter's channels from a message's menu (#6006,
 * `spec/behavior/chat/README.md` § Timeouts), as today's dialog does: how
 * long, an optional reason they see, and Lift timeout while one runs. It
 * reads the member's profile first, so a member ranked too high is told so
 * before anything is sent (`viewer_can_timeout`); the server checks again.
 */
export function TimeOutDialog({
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

  // Each opening starts fresh (it passes through `null` on every close).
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
  const run = formWrite(onClose, setFailure, (line) =>
    toast({ line, track: "moderation-dialogs: line" }),
  );
  const name = target?.name ?? "";

  return (
    <Dialog
      track="moderation-dialogs: title"
      open={target !== null}
      onOpenChange={(open) => (open ? undefined : close())}
      title={CHAT_TIMEOUT_COPY.title(name)}
      line={CHAT_TIMEOUT_COPY.effect}
      actions={
        <>
          {running && allowed ? (
            <Button
              variant="quiet"
              pending={lift.isPending}
              onClick={() => {
                if (!memberId) return;
                setFailure(null);
                void run(
                  lift.mutateAsync({ memberId }),
                  CHAT_TIMEOUT_COPY.liftFailed,
                  CHAT_TIMEOUT_COPY.lifted(name),
                );
              }}
            >
              {CHAT_TIMEOUT_COPY.lift}
            </Button>
          ) : null}
          <Button variant="quiet" onClick={close}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant="main"
            unmet={allowed ? null : CHAT_TIMEOUT_COPY.outOfReachWord}
            pending={timeOut.isPending}
            onClick={() => {
              if (!memberId || !allowed) return;
              setFailure(null);
              void run(
                timeOut.mutateAsync({ memberId, duration, reason }),
                CHAT_TIMEOUT_COPY.failed,
                CHAT_TIMEOUT_COPY.done(name),
              );
            }}
          >
            {CHAT_TIMEOUT_COPY.commit}
          </Button>
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        {running ? <p className="fr:m-0 fr:text-body">{running}</p> : null}
        {member && !allowed ? (
          <p role="alert" className="fr:m-0 fr:text-body fr:text-text-muted">
            {CHAT_TIMEOUT_COPY.outOfReach}
          </p>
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
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          </>
        )}
        {failure ? (
          <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
            {failure}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

/**
 * Mute's target: the member, and the channel the message was in, or `null`
 * from a member's page, which mutes in all channels (#7529), as today's
 * profile does.
 */
export type MuteTarget = ModerationTarget & {
  channel: { id: string; name: string } | null;
};

type MuteScope = "channel" | "everywhere";

/**
 * Mute a member from a message's menu (#6334, `spec/behavior/chat/README.md`
 * § Mutes), as today's dialog does: this channel or all channels, an
 * optional reason they see, and Unmute where they already are. From a
 * member's page there is no channel, so it mutes in all channels with no
 * pick. It reads the profile first, so a member ranked too high is told so
 * (`viewer_can_mute`).
 */
export function MuteDialog({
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
  const [openedFor, setOpenedFor] = useState(openedKey);
  if (openedKey !== openedFor) {
    setOpenedFor(openedKey);
    setScope(target?.channel ? "channel" : "everywhere");
    setReason("");
    setFailure(null);
  }

  const member = profile.data;
  const memberId = member?.id ?? null;
  const allowed = member?.viewer_can_mute === true;
  // Where it points: the message's channel, or every channel (`null`).
  const where = scope === "channel" ? (target?.channel ?? null) : null;
  const whereName = where?.name ?? null;
  const current = muteIn(member?.chat_mutes, where?.id ?? null);
  const close = () => {
    if (!pending) onClose();
  };
  const name = target?.name ?? "";
  const run = formWrite(onClose, setFailure, (line) =>
    toast({ line, track: "moderation-dialogs: line" }),
  );
  const scopes = target?.channel
    ? [
        { value: "channel" as const, label: `#${target.channel.name}` },
        { value: "everywhere" as const, label: CHAT_MUTE_COPY.everywhere },
      ]
    : null;

  return (
    <Dialog
      track="moderation-dialogs: title"
      open={target !== null}
      onOpenChange={(open) => (open ? undefined : close())}
      title={CHAT_MUTE_COPY.title(name, whereName)}
      line={CHAT_MUTE_COPY.effect(whereName)}
      actions={
        <>
          {current && allowed ? (
            <Button
              track="moderation-dialogs: unmute"
              variant="quiet"
              pending={unmute.isPending}
              onClick={() => {
                if (!memberId) return;
                setFailure(null);
                void run(
                  unmute.mutateAsync({
                    memberId,
                    channelId: where?.id ?? null,
                  }),
                  CHAT_MUTE_COPY.unmuteFailed,
                  CHAT_MUTE_COPY.undone(name, whereName),
                );
              }}
            >
              {CHAT_MUTE_COPY.unmute(whereName)}
            </Button>
          ) : null}
          <Button variant="quiet" onClick={close}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant="main"
            unmet={allowed ? null : CHAT_MUTE_COPY.outOfReachWord}
            pending={mute.isPending}
            onClick={() => {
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
            }}
          >
            {CHAT_MUTE_COPY.commit}
          </Button>
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        {current ? (
          <p className="fr:m-0 fr:text-body">
            {CHAT_MUTE_COPY.mutedIn(whereName, current.reason)}
          </p>
        ) : null}
        {member && !allowed ? (
          <p role="alert" className="fr:m-0 fr:text-body fr:text-text-muted">
            {CHAT_MUTE_COPY.outOfReach}
          </p>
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
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          </>
        )}
        {failure ? (
          <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
            {failure}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

/** Block's target: also whether the roster lists them (`blockConfirmBody`). */
export type BlockTarget = ModerationTarget & { inDirectory: boolean };

/**
 * Asks, then blocks a message's sender (#2687), in today's words
 * (`@repo/chat-core/block-copy`). The block list's cache takes the block,
 * and the timeline redraws their rows as the blocked placeholder from it.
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
  onNotAMember: (userId: string) => void;
}) {
  const block = useBlockMember();
  const name = target?.name ?? "";
  return (
    <Dialog
      track="moderation-dialogs: block confirm title"
      open={target !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={blockConfirmTitle(name)}
      line={blockConfirmBody(target?.inDirectory ?? true, "from your profile")}
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant="danger"
            pending={block.isPending}
            onClick={() => {
              if (!target) return;
              block.mutate(target.userId, {
                onSuccess: () => {
                  onClose();
                  toast({
                    line: blockedLine(name),
                    track: "moderation-dialogs: blocked line",
                  });
                },
                onError: (error) => {
                  onClose();
                  const gone = isMemberNotFound(error);
                  if (gone) onNotAMember(target.userId);
                  toast({
                    line: toastLine(
                      blockFailedTitle(name),
                      gone ? BLOCK_NOT_A_MEMBER_BODY : BLOCK_FAILURE_BODY,
                    ),
                    track: "moderation-dialogs: toast line",
                  });
                },
              });
            }}
          >
            {BLOCK_CONFIRM_LABEL}
          </Button>
        </>
      }
    />
  );
}

/**
 * Asks before one quick undo from a member's page (#7529), with the words
 * and write `@repo/hooks/ask-first` gives it (`useLiftTimeoutAsk`,
 * `useUnmuteAsk`, `useUnblockAsk`), as today's
 * profile asks with its confirm: Lift timeout, Unmute in a channel, and
 * Unblock. `run` does the write; the dialog closes, then a toast says what
 * happened or why it didn't.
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
        track: "moderation-dialogs: toast line",
      }),
  });
  return (
    <Dialog
      track="moderation-dialogs: title"
      open={open}
      onOpenChange={(next) => (next ? undefined : ask.cancel())}
      title={title}
      line={line}
      actions={
        <>
          <Button variant="quiet" onClick={ask.cancel} disabled={ask.pending}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            track="moderation-dialogs: commit"
            variant="main"
            pending={ask.pending}
            onClick={ask.confirm}
          >
            {commit}
          </Button>
        </>
      }
    />
  );
}
