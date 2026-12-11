"use client";

import { useState } from "react";
import {
  BLOCK_CONFIRM_LABEL,
  BLOCK_FAILURE_BODY,
  BLOCK_NOT_A_MEMBER_BODY,
  blockConfirmBody,
  blockConfirmTitle,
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
import { errorCopy } from "@repo/hooks/error-copy";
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
  const run = (work: Promise<unknown>, fallback: string) =>
    work.then(onClose, (error: unknown) =>
      setFailure(errorCopy(error, fallback, { serverWritesForMembers: true })),
    );

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => (open ? undefined : close())}
      title={CHAT_TIMEOUT_COPY.title(target?.name ?? "")}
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
            unmet={allowed ? null : CHAT_TIMEOUT_COPY.outOfReach}
            pending={timeOut.isPending}
            onClick={() => {
              if (!memberId || !allowed) return;
              setFailure(null);
              void run(
                timeOut.mutateAsync({ memberId, duration, reason }),
                CHAT_TIMEOUT_COPY.failed,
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

/** Mute's target: the member, and the channel the message was in. */
export type MuteTarget = ModerationTarget & {
  channel: { id: string; name: string };
};

type MuteScope = "channel" | "everywhere";

/**
 * Mute a member from a message's menu (#6334, `spec/behavior/chat/README.md`
 * § Mutes), as today's dialog does: this channel or all channels, an
 * optional reason they see, and Unmute where they already are. It reads the
 * profile first, so a member ranked too high is told so (`viewer_can_mute`).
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

  const openedKey = target ? `${target.userId}:${target.channel.id}` : null;
  const [openedFor, setOpenedFor] = useState(openedKey);
  if (openedKey !== openedFor) {
    setOpenedFor(openedKey);
    setScope("channel");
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
  const run = (work: Promise<unknown>, fallback: string) =>
    work.then(onClose, (error: unknown) =>
      setFailure(errorCopy(error, fallback, { serverWritesForMembers: true })),
    );
  const scopes = [
    { value: "channel" as const, label: `#${target?.channel.name ?? ""}` },
    { value: "everywhere" as const, label: CHAT_MUTE_COPY.everywhere },
  ];

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => (open ? undefined : close())}
      title={CHAT_MUTE_COPY.title(target?.name ?? "", whereName)}
      line={CHAT_MUTE_COPY.effect(whereName)}
      actions={
        <>
          {current && allowed ? (
            <Button
              variant="quiet"
              pending={unmute.isPending}
              onClick={() => {
                if (!memberId) return;
                setFailure(null);
                void run(
                  unmute.mutateAsync({ memberId, channelId: where?.id ?? null }),
                  CHAT_MUTE_COPY.unmuteFailed,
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
            unmet={allowed ? null : CHAT_MUTE_COPY.outOfReach}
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
            <Field label={CHAT_MUTE_COPY.where}>
              <Choice
                options={scopes}
                value={scope}
                onChange={setScope}
                label={CHAT_MUTE_COPY.where}
              />
            </Field>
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
                onSuccess: onClose,
                onError: (error) => {
                  onClose();
                  const gone = isMemberNotFound(error);
                  if (gone) onNotAMember(target.userId);
                  toast({
                    line: toastLine(
                      blockFailedTitle(name),
                      gone ? BLOCK_NOT_A_MEMBER_BODY : BLOCK_FAILURE_BODY,
                    ),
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
