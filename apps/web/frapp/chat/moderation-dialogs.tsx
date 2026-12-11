"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { refreshMaskedCopies } from "@repo/chat-core/blocks";
import {
  BLOCK_CONFIRM_LABEL,
  BLOCK_FAILURE_BODY,
  BLOCK_NOT_A_MEMBER_BODY,
  UNBLOCK_CONFIRM_BODY,
  UNBLOCK_LABEL,
  UNNAMED_MEMBER,
  blockConfirmBody,
  blockConfirmTitle,
  blockedLine,
  blockFailedTitle,
  isMemberNotFound,
  unblockConfirmTitle,
  unblockedLine,
  unblockFailedTitle,
} from "@repo/chat-core/block-copy";
import { CHAT_MUTE_COPY, muteIn } from "@repo/chat-core/chat-mute";
import {
  CHAT_TIMEOUT_COPY,
  runningTimeoutLine,
} from "@repo/chat-core/chat-timeout";
import {
  useBlockMember,
  useFrappClient,
  useLiftChatTimeout,
  useMemberByUserId,
  useMuteMember,
  useNowDate,
  useTimeOutMember,
  useUnblockMember,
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
  const run = (work: Promise<unknown>, fallback: string, done: string) =>
    work.then(
      () => {
        onClose();
        toast({ line: done });
      },
      (error: unknown) =>
        setFailure(
          errorCopy(error, fallback, { serverWritesForMembers: true }),
        ),
    );
  const name = target?.name ?? "";

  return (
    <Dialog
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
            unmet={allowed ? null : CHAT_TIMEOUT_COPY.outOfReach}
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
  const run = (work: Promise<unknown>, fallback: string, done: string) =>
    work.then(
      () => {
        onClose();
        toast({ line: done });
      },
      (error: unknown) =>
        setFailure(
          errorCopy(error, fallback, { serverWritesForMembers: true }),
        ),
    );
  const scopes = target?.channel
    ? [
        { value: "channel" as const, label: `#${target.channel.name}` },
        { value: "everywhere" as const, label: CHAT_MUTE_COPY.everywhere },
      ]
    : null;

  return (
    <Dialog
      open={target !== null}
      onOpenChange={(open) => (open ? undefined : close())}
      title={CHAT_MUTE_COPY.title(name, whereName)}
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
                  toast({ line: blockedLine(name) });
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
 * The last target a dialog was opened on, kept while it closes, so its
 * title doesn't change as it fades out.
 */
function useHeld<T>(target: T | null): T | null {
  const [held, setHeld] = useState(target);
  if (target !== null && target !== held) setHeld(target);
  return target ?? held;
}

/**
 * Asks before one quick undo from a member's page (#7529), as today's
 * profile asks with its confirm: Lift timeout, Unmute in a channel, and
 * Unblock. `run` does the write; the dialog closes, then a toast says what
 * happened or why it didn't.
 */
function AskFirst({
  open,
  onClose,
  title,
  line,
  commit,
  done,
  failed,
  failedBody,
  run,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  line: string;
  commit: string;
  done: string;
  failed: string;
  /** Why it failed, where the words don't come from the error. */
  failedBody?: string;
  run: () => Promise<unknown>;
}) {
  const [pending, setPending] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next || pending ? undefined : onClose())}
      title={title}
      line={line}
      actions={
        <>
          <Button variant="quiet" onClick={onClose} disabled={pending}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant="main"
            pending={pending}
            onClick={() => {
              setPending(true);
              run().then(
                () => {
                  setPending(false);
                  onClose();
                  toast({ line: done });
                },
                (error: unknown) => {
                  setPending(false);
                  onClose();
                  toast({
                    line: toastLine(
                      failed,
                      failedBody ??
                        errorCopy(error, failed, {
                          serverWritesForMembers: true,
                        }),
                    ),
                  });
                },
              );
            }}
          >
            {commit}
          </Button>
        </>
      }
    />
  );
}

/** Lift a member's running timeout, asked first (#7529). */
export function LiftTimeoutDialog({
  target,
  memberId,
  onClose,
}: {
  target: ModerationTarget | null;
  /** Their `members.id`, which the lift is written against. */
  memberId: string | null;
  onClose: () => void;
}) {
  const lift = useLiftChatTimeout();
  const name = useHeld(target)?.name ?? "";
  return (
    <AskFirst
      open={target !== null}
      onClose={onClose}
      title={CHAT_TIMEOUT_COPY.liftConfirmTitle(name)}
      line={CHAT_TIMEOUT_COPY.liftConfirmBody}
      commit={CHAT_TIMEOUT_COPY.lift}
      done={CHAT_TIMEOUT_COPY.lifted(name)}
      failed={CHAT_TIMEOUT_COPY.liftFailed}
      run={() =>
        memberId ? lift.mutateAsync({ memberId }) : Promise.resolve()
      }
    />
  );
}

/** Unmute a member in one channel, or all (`null`), asked first (#7529). */
export function UnmuteDialog({
  target,
  memberId,
  onClose,
}: {
  target: (ModerationTarget & { channel: { id: string | null; name: string | null } }) | null;
  memberId: string | null;
  onClose: () => void;
}) {
  const unmute = useUnmuteMember();
  const shown = useHeld(target);
  const name = shown?.name ?? "";
  const channelName = shown?.channel.name ?? null;
  return (
    <AskFirst
      open={target !== null}
      onClose={onClose}
      title={CHAT_MUTE_COPY.unmuteConfirmTitle(name, channelName)}
      line={CHAT_MUTE_COPY.unmuteConfirmBody}
      commit={CHAT_MUTE_COPY.unmute(channelName)}
      done={CHAT_MUTE_COPY.undone(name, channelName)}
      failed={CHAT_MUTE_COPY.unmuteFailed}
      run={() =>
        memberId
          ? unmute.mutateAsync({
              memberId,
              channelId: target?.channel.id ?? null,
            })
          : Promise.resolve()
      }
    />
  );
}

/**
 * Unblock a member, asked first in today's words (`use-unblock-flow`); the
 * messages a block hid come back (`refreshMaskedCopies`), as Settings'
 * Blocked members does.
 */
export function UnblockDialog({
  target,
  onClose,
}: {
  target: ModerationTarget | null;
  onClose: () => void;
}) {
  const unblock = useUnblockMember();
  const client = useFrappClient();
  const queryClient = useQueryClient();
  const name = useHeld(target)?.name || UNNAMED_MEMBER;
  return (
    <AskFirst
      open={target !== null}
      onClose={onClose}
      title={unblockConfirmTitle(name)}
      line={UNBLOCK_CONFIRM_BODY}
      commit={UNBLOCK_LABEL}
      done={unblockedLine(name)}
      failed={unblockFailedTitle(name)}
      failedBody={BLOCK_FAILURE_BODY}
      run={async () => {
        if (!target) return;
        await unblock.mutateAsync(target.userId);
        void refreshMaskedCopies(queryClient, client, target.userId);
      }}
    />
  );
}
