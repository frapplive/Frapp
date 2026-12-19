import { useState } from "react";
import {
  BLOCK_FAILURE_BODY,
  BLOCK_NOT_A_MEMBER_BODY,
  blockConfirmBody,
  blockConfirmTitle,
  blockedLine,
  blockFailedTitle,
  isMemberNotFound,
} from "@repo/chat-core/block-copy";
import {
  CHAT_MUTE_COPY,
  muteIn,
  type ChatMuteEntry,
} from "@repo/chat-core/chat-mute";
import {
  CHAT_TIMEOUT_COPY,
  runningTimeoutLine,
} from "@repo/chat-core/chat-timeout";
import {
  CHAT_TIMEOUT_DURATIONS,
  type ChatTimeoutDurationKey,
} from "@repo/validation";
import { formWrite } from "./ask-first";
import type {
  useLiftChatTimeout,
  useMuteMember,
  useTimeOutMember,
  useUnmuteMember,
} from "./use-chat-timeout";

/**
 * What Chat's moderation forms do, worked out once for web and the phone:
 * Time out, Mute and Block. Each app draws its own dialog or sheet around
 * these and keeps only the drawing. Each app reads the queries and writes
 * from `@repo/hooks` and hands them in, following `use-resource-dialogs.ts`.
 */

/** Who a moderation form is about: a member by `users.id`, and their name. */
export type ModerationTarget = { userId: string; name: string };

/**
 * Mute's target: the member, and the channel the message was in, or `null`
 * from a member's page, which mutes in all channels (#7529).
 */
export type MuteTarget = ModerationTarget & {
  channel: { id: string; name: string } | null;
};

export type MuteScope = "channel" | "everywhere";

/** Block's target: also whether the roster lists them (`blockConfirmBody`). */
export type BlockTarget = ModerationTarget & { inDirectory: boolean };

/**
 * How each app shows a toast. `sayFailed` joins a title and the reason in
 * the app's own way (its `toastLine`).
 */
export type ModerationToasts = {
  say: (line: string) => void;
  sayFailed: (title: string, reason: string) => void;
};

export const TIMEOUT_DEFAULT_DURATION: ChatTimeoutDurationKey = "1h";

export const TIMEOUT_DURATION_CHOICES = CHAT_TIMEOUT_DURATIONS.map(
  (duration) => ({
    value: duration.key,
    label: duration.label,
  }),
);

type TimeOutMemberProfile = {
  id?: string | null;
  viewer_can_timeout?: boolean | null;
  chat_timeout_until?: string | null;
  chat_timeout_reason?: string | null;
};

type MuteMemberProfile = {
  id?: string | null;
  viewer_can_mute?: boolean | null;
  chat_mutes?: readonly ChatMuteEntry[] | null;
};

type AsyncMutation<TVariables> = {
  isPending: boolean;
  mutateAsync: (variables: TVariables) => Promise<unknown>;
};

type BlockMutation = {
  isPending: boolean;
  mutate: (
    userId: string,
    options?: {
      onSuccess?: () => void;
      onError?: (error: unknown) => void;
    },
  ) => void;
};

/**
 * Time a member out of the chapter's channels (#6006,
 * `spec/behavior/chat/README.md` § Timeouts): how long, an optional reason
 * they see, and Lift timeout while one runs. Reads the member's profile first
 * so a member ranked too high is told before anything is sent
 * (`viewer_can_timeout`); the server checks again.
 */
export function useTimeOutForm({
  target,
  onClose,
  profile,
  now,
  timeOut,
  lift,
  toasts,
}: {
  target: ModerationTarget | null;
  onClose: () => void;
  /** `useMemberByUserId(target?.userId ?? "")`. */
  profile: { data?: TimeOutMemberProfile | null };
  /** `useNowDate()`. */
  now: Date;
  /** `useTimeOutMember()`. */
  timeOut: AsyncMutation<
    Parameters<ReturnType<typeof useTimeOutMember>["mutateAsync"]>[0]
  >;
  /** `useLiftChatTimeout()`. */
  lift: AsyncMutation<
    Parameters<ReturnType<typeof useLiftChatTimeout>["mutateAsync"]>[0]
  >;
  toasts: Pick<ModerationToasts, "say">;
}) {
  const [duration, setDuration] = useState<ChatTimeoutDurationKey>(
    TIMEOUT_DEFAULT_DURATION,
  );
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const pending = timeOut.isPending || lift.isPending;

  // Each opening starts fresh (it passes through `null` on every close).
  const openedKey = target?.userId ?? null;
  const [openedFor, setOpenedFor] = useState(openedKey);
  if (openedKey !== openedFor) {
    setOpenedFor(openedKey);
    setDuration(TIMEOUT_DEFAULT_DURATION);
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
  const run = formWrite(onClose, setFailure, toasts.say);
  const name = target?.name ?? "";

  return {
    open: target !== null,
    name,
    title: CHAT_TIMEOUT_COPY.title(name),
    duration,
    setDuration,
    reason,
    setReason,
    failure,
    pending,
    timeOutPending: timeOut.isPending,
    liftPending: lift.isPending,
    allowed,
    outOfReach: Boolean(member && !allowed),
    running,
    canLift: Boolean(running && allowed),
    changed: duration !== TIMEOUT_DEFAULT_DURATION || reason !== "",
    close,
    submit: () => {
      if (!memberId || !allowed) return;
      setFailure(null);
      void run(
        timeOut.mutateAsync({ memberId, duration, reason }),
        CHAT_TIMEOUT_COPY.failed,
        CHAT_TIMEOUT_COPY.done(name),
      );
    },
    liftTimeout: () => {
      if (!memberId || !allowed) return;
      setFailure(null);
      void run(
        lift.mutateAsync({ memberId }),
        CHAT_TIMEOUT_COPY.liftFailed,
        CHAT_TIMEOUT_COPY.lifted(name),
      );
    },
  };
}

/**
 * Mute a member in one channel or all channels (#6334,
 * `spec/behavior/chat/README.md` § Mutes): scope selection when opened from a
 * message, an optional reason they see, and Unmute where they already are.
 * From a member's page there is no channel, so it defaults to all channels
 * with no picker.
 */
export function useMuteForm({
  target,
  onClose,
  profile,
  mute,
  unmute,
  toasts,
}: {
  target: MuteTarget | null;
  onClose: () => void;
  /** `useMemberByUserId(target?.userId ?? "")`. */
  profile: { data?: MuteMemberProfile | null };
  /** `useMuteMember()`. */
  mute: AsyncMutation<
    Parameters<ReturnType<typeof useMuteMember>["mutateAsync"]>[0]
  >;
  /** `useUnmuteMember()`. */
  unmute: AsyncMutation<
    Parameters<ReturnType<typeof useUnmuteMember>["mutateAsync"]>[0]
  >;
  toasts: Pick<ModerationToasts, "say">;
}) {
  const openingScope: MuteScope = target?.channel ? "channel" : "everywhere";
  const [scope, setScope] = useState<MuteScope>(openingScope);
  const [reason, setReason] = useState("");
  const [failure, setFailure] = useState<string | null>(null);
  const pending = mute.isPending || unmute.isPending;

  const openedKey = target
    ? `${target.userId}:${target.channel?.id ?? ""}`
    : null;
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
  // Where it points: the message's channel, or every channel (`null`).
  const where = scope === "channel" ? (target?.channel ?? null) : null;
  const whereName = where?.name ?? null;
  const current = muteIn(member?.chat_mutes, where?.id ?? null);
  const close = () => {
    if (!pending) onClose();
  };
  const name = target?.name ?? "";
  const run = formWrite(onClose, setFailure, toasts.say);
  const scopes = target?.channel
    ? [
        { value: "channel" as const, label: `#${target.channel.name}` },
        { value: "everywhere" as const, label: CHAT_MUTE_COPY.everywhere },
      ]
    : null;

  return {
    open: target !== null,
    name,
    title: CHAT_MUTE_COPY.title(name, whereName),
    effect: CHAT_MUTE_COPY.effect(whereName),
    unmuteLabel: CHAT_MUTE_COPY.unmute(whereName),
    current,
    currentLine: current
      ? CHAT_MUTE_COPY.mutedIn(whereName, current.reason)
      : null,
    canUnmute: Boolean(current && allowed),
    scopes,
    scope,
    setScope,
    reason,
    setReason,
    failure,
    pending,
    mutePending: mute.isPending,
    unmutePending: unmute.isPending,
    allowed,
    outOfReach: Boolean(member && !allowed),
    changed: reason !== "" || scope !== openingScope,
    close,
    submit: () => {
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
    unmuteMember: () => {
      if (!memberId || !allowed) return;
      setFailure(null);
      void run(
        unmute.mutateAsync({ memberId, channelId: where?.id ?? null }),
        CHAT_MUTE_COPY.unmuteFailed,
        CHAT_MUTE_COPY.undone(name, whereName),
      );
    },
  };
}

/**
 * Asks, then blocks a member (#2687), in today's words
 * (`@repo/chat-core/block-copy`). `settingsPlace` tells the member where they
 * can unblock later (`"from your profile"` on web, `"in Settings"` on mobile).
 */
export function useBlockForm({
  target,
  onClose,
  onNotAMember,
  settingsPlace,
  block,
  toasts,
}: {
  target: BlockTarget | null;
  onClose: () => void;
  /**
   * The API answered "not a member" (`isMemberNotFound`), the one sure sign
   * they left: the caller stops offering Block for them.
   */
  onNotAMember?: (userId: string) => void;
  /** Where the platform keeps the Blocked members list. */
  settingsPlace: Parameters<typeof blockConfirmBody>[1];
  /** `useBlockMember()`. */
  block: BlockMutation;
  toasts: ModerationToasts;
}) {
  const name = target?.name ?? "";

  return {
    open: target !== null,
    title: blockConfirmTitle(name),
    line: blockConfirmBody(target?.inDirectory ?? true, settingsPlace),
    pending: block.isPending,
    confirm: () => {
      if (!target) return;
      block.mutate(target.userId, {
        onSuccess: () => {
          onClose();
          toasts.say(blockedLine(name));
        },
        onError: (error) => {
          onClose();
          const gone = isMemberNotFound(error);
          if (gone) onNotAMember?.(target.userId);
          toasts.sayFailed(
            blockFailedTitle(name),
            gone ? BLOCK_NOT_A_MEMBER_BODY : BLOCK_FAILURE_BODY,
          );
        },
      });
    },
  };
}
