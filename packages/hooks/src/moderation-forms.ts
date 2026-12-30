import { useState } from "react";
import { statusOf } from "@repo/api-sdk";
import {
  BLOCK_FAILURE_BODY,
  BLOCK_NOT_A_MEMBER_BODY,
  BLOCK_CONFIRM_BODY,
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
  outsideReportFailureBody,
  REPORT_ALREADY_TITLE,
  REPORT_CONVERSATION_ALREADY_BODY,
  REPORT_FAILED_TITLE,
  REPORT_REQUEST_ALREADY_BODY,
  REPORT_SENT_TITLE,
  reportFailureBody,
  reportSentBody,
} from "@repo/chat-core/report-copy";
import {
  BETWEEN_WORDS,
  CHAT_TIMEOUT_DURATIONS,
  toastLine,
  type ChatTimeoutDurationKey,
} from "@repo/validation";
import { formWrite } from "./ask-first";
import { errorCopy, failureLine } from "./error-copy";
import type { MetIn } from "./shared-conversations-cache";
import type { ActionFailure } from "./use-failure-line";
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

/** What failed in a form with an undo beside its main press, and which. */
export type ModerationFailure = ActionFailure & { of: "do" | "undo" };

/**
 * How each app shows a toast. `sayFailed` joins a title and the reason in
 * the app's own way (its `toastLine`).
 */
export type ModerationToasts = {
  say: (line: string) => void;
  sayFailed: (title: string, reason: string) => void;
};

/**
 * A message report that didn't go, for the error toast: a refusal that trying
 * again can't change in its own words, else why it didn't go.
 */
export function messageReportProblem(error: unknown): string {
  return reportProblem(error, reportFailureBody(error));
}

/**
 * What the form says that reports someone at another chapter to Frapp: a
 * conversation with them whole, or the request they sent.
 */
export function outsideReportWords(of: MetIn | null) {
  const request = of !== null && "requestId" in of;
  const already = request
    ? REPORT_REQUEST_ALREADY_BODY
    : REPORT_CONVERSATION_ALREADY_BODY;
  return {
    /** The form's title, and what it is recorded under. */
    title: request
      ? BETWEEN_WORDS.reportRequest
      : BETWEEN_WORDS.reportConversation,
    line: request ? BETWEEN_WORDS.reportRequestLine : BETWEEN_WORDS.reportLine,
    sent: (alreadyReported: boolean) =>
      alreadyReported
        ? toastLine(REPORT_ALREADY_TITLE, already)
        : toastLine(REPORT_SENT_TITLE, reportSentBody("frapp")),
    problem: (error: unknown) =>
      reportProblem(
        error,
        outsideReportFailureBody(error, request ? "request" : "conversation"),
      ),
  };
}

function reportProblem(error: unknown, refused: string | null): string {
  return refused
    ? toastLine(REPORT_FAILED_TITLE, refused)
    : failureLine(error, REPORT_FAILED_TITLE);
}

const TIMEOUT_DEFAULT_DURATION: ChatTimeoutDurationKey = "1h";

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
  mutateAsync: (
    userId: string,
    options?: { onSuccess?: () => void; onError?: () => void },
  ) => Promise<unknown>;
};

/**
 * Time a member out of the chapter's channels (#6006,
 * `spec/behavior/chat/README.md` § Timeouts): how long, and Lift timeout
 * while one runs. No reason since #8299. Reads the member's profile first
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
  const [failure, setFailure] = useState<ModerationFailure | null>(null);
  const pending = timeOut.isPending || lift.isPending;

  // Each opening starts fresh (it passes through `null` on every close).
  const openedKey = target?.userId ?? null;
  const [openedFor, setOpenedFor] = useState(openedKey);
  if (openedKey !== openedFor) {
    setOpenedFor(openedKey);
    setDuration(TIMEOUT_DEFAULT_DURATION);
    setFailure(null);
  }

  const member = profile.data;
  const memberId = member?.id ?? null;
  const allowed = member?.viewer_can_timeout === true;
  const running = runningTimeoutLine(member?.chat_timeout_until, now);
  const close = () => {
    if (!pending) onClose();
  };
  const name = target?.name ?? "";

  return {
    open: target !== null,
    name,
    title: CHAT_TIMEOUT_COPY.title(name),
    duration,
    setDuration,
    failure,
    pending,
    timeOutPending: timeOut.isPending,
    liftPending: lift.isPending,
    allowed,
    outOfReach: Boolean(member && !allowed),
    running,
    canLift: Boolean(running && allowed),
    changed: duration !== TIMEOUT_DEFAULT_DURATION,
    close,
    submit: () => {
      if (!memberId || !allowed) return;
      setFailure(null);
      void formWrite(
        onClose,
        (failed) => setFailure({ ...failed, of: "do" }),
        toasts.say,
      )(
        timeOut.mutateAsync({ memberId, duration }),
        CHAT_TIMEOUT_COPY.failed,
        CHAT_TIMEOUT_COPY.done(name),
      );
    },
    liftTimeout: () => {
      if (!memberId || !allowed) return;
      setFailure(null);
      void formWrite(
        onClose,
        (failed) => setFailure({ ...failed, of: "undo" }),
        toasts.say,
      )(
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
 * message, and Unmute where they already are. No reason since #8299.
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
  const [failure, setFailure] = useState<ModerationFailure | null>(null);
  const pending = mute.isPending || unmute.isPending;

  const openedKey = target
    ? `${target.userId}:${target.channel?.id ?? ""}`
    : null;
  const [openedFor, setOpenedFor] = useState(openedKey);
  if (openedKey !== openedFor) {
    setOpenedFor(openedKey);
    setScope(openingScope);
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
    currentLine: current ? CHAT_MUTE_COPY.mutedIn(whereName) : null,
    canUnmute: Boolean(current && allowed),
    scopes,
    scope,
    setScope,
    failure,
    pending,
    mutePending: mute.isPending,
    unmutePending: unmute.isPending,
    allowed,
    outOfReach: Boolean(member && !allowed),
    changed: scope !== openingScope,
    close,
    submit: () => {
      if (!memberId || !allowed) return;
      setFailure(null);
      void formWrite(
        onClose,
        (failed) => setFailure({ ...failed, of: "do" }),
        toasts.say,
      )(
        mute.mutateAsync({ memberId, channelId: where?.id ?? null }),
        CHAT_MUTE_COPY.failed,
        CHAT_MUTE_COPY.done(name, whereName),
      );
    },
    unmuteMember: () => {
      if (!memberId || !allowed) return;
      setFailure(null);
      void formWrite(
        onClose,
        (failed) => setFailure({ ...failed, of: "undo" }),
        toasts.say,
      )(
        unmute.mutateAsync({ memberId, channelId: where?.id ?? null }),
        CHAT_MUTE_COPY.unmuteFailed,
        CHAT_MUTE_COPY.undone(name, whereName),
      );
    },
  };
}

/**
 * Asks, then blocks a member (#2687), in today's words
 * (`@repo/chat-core/block-copy`).
 */
export function useBlockForm({
  target,
  onClose,
  onNotAMember,
  onBlocked,
  block,
  met = null,
  toasts,
}: {
  target: ModerationTarget | null;
  onClose: () => void;
  /**
   * The API answered "not a member" (`isMemberNotFound`), the one sure sign
   * they left: the caller stops offering Block for them.
   */
  onNotAMember?: (userId: string) => void;
  /** They are blocked: whatever they wrote is hidden from now on. */
  onBlocked?: () => void;
  /** `useBlockMember`, told where someone at another chapter was met. */
  block: BlockMutation;
  /** Where that was. */
  met?: MetIn | null;
  toasts: ModerationToasts;
}) {
  const name = target?.name ?? "";

  return {
    open: target !== null,
    title: blockConfirmTitle(name),
    line: BLOCK_CONFIRM_BODY,
    pending: block.isPending,
    confirm: () => {
      if (!target) return;
      // The card this is asked from can close while it is sent, which drops the
      // two callbacks: there is nothing to close or leave then. What came of it
      // is said all the same, so that goes by the promise.
      block
        .mutateAsync(target.userId, {
          onSuccess: () => {
            onClose();
            onBlocked?.();
          },
          onError: onClose,
        })
        .then(
          () => toasts.say(blockedLine(name)),
          (error: unknown) => {
            const gone =
              isMemberNotFound(error) ||
              (met !== null && "requestId" in met && statusOf(error) === 404);
            if (gone) onNotAMember?.(target.userId);
            toasts.sayFailed(
              blockFailedTitle(name),
              gone ? notThere(met) : errorCopy(error, BLOCK_FAILURE_BODY),
            );
          },
        );
    },
  };
}

/** Why someone can't be blocked who isn't where they were met anymore. */
const notThere = (met: MetIn | null) =>
  met === null
    ? BLOCK_NOT_A_MEMBER_BODY
    : "requestId" in met
      ? BETWEEN_WORDS.requestGone
      : BETWEEN_WORDS.notHere;
