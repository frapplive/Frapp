import { useRef, useState } from "react";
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
  REPORT_ALREADY_BODY,
  REPORT_ALREADY_TITLE,
  REPORT_CONVERSATION_ALREADY_BODY,
  REPORT_FAILED_TITLE,
  REPORT_FORM_TITLE,
  REPORT_REASON_NEEDED,
  REPORT_REASON_OPTIONS,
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
import { formWrite, useHeld } from "./ask-first";
import { errorCopy, failureLine } from "./error-copy";
import type { MetIn } from "./shared-conversations-cache";
import type { ActionFailure, SaysToasts } from "./use-failure-line";
import type { useReportMessage, useReportOutside } from "./use-chat-safety";
import type {
  useLiftChatTimeout,
  useMuteMember,
  useTimeOutMember,
  useUnmuteMember,
} from "./use-chat-timeout";

/**
 * What Chat's moderation forms do, worked out once for web and the phone:
 * Time out, Mute, Block and Report. Each app draws its own dialog or sheet around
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
function messageReportProblem(error: unknown): string {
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

export type ReportReason = (typeof REPORT_REASON_OPTIONS)[number]["reason"];

/** The reasons, as a picker takes them. */
export const REPORT_REASON_CHOICES = REPORT_REASON_OPTIONS.map(
  ({ reason, label }) => ({ value: reason, label }),
);

/**
 * What a report form is given, whatever is being reported and whoever reads
 * it: a message, someone at another chapter, or a suggestion
 * (`useSuggestionActions`).
 */
export type ReportFormProps = {
  open: boolean;
  title: string;
  /** What goes with it, where the form should say. */
  line?: string;
  /** What it is recorded under when it opens and closes. */
  track: string;
  /** It is being sent, and can't be left until that finishes. */
  pending: boolean;
  /** `settle` says whether it went, which closes the form: a failure keeps what was written. */
  onSend: (
    reason: ReportReason,
    details: string,
    settle: (went: boolean) => void,
  ) => void;
  onClose: () => void;
};

/**
 * A report form's reason and few words more, empty again once it closes. A
 * second press before the next draw sends nothing (a mutation's own
 * `isPending` is a draw late).
 */
export function useReportForm({
  onSend,
  onClose,
}: Pick<ReportFormProps, "onSend" | "onClose">) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const sending = useRef(false);
  const close = () => {
    setReason(null);
    setDetails("");
    onClose();
  };
  return {
    reason,
    setReason,
    details,
    setDetails,
    changed: reason !== null || details !== "",
    /** Why Send waits. */
    unmet: reason ? null : REPORT_REASON_NEEDED,
    close,
    send: () => {
      if (!reason || sending.current) return;
      sending.current = true;
      onSend(reason, details, (went) => {
        sending.current = false;
        if (went) close();
      });
    },
  };
}

type ReportToasts = Pick<SaysToasts, "toast" | "errorToast">;

/**
 * Report a message (#2257). The chapter's officers read it, or Frapp for a
 * message between chapters, and the member reported is never told.
 */
export function useMessageReport({
  messageId,
  onClose,
  report,
  toasts: { toast, errorToast },
}: {
  /** The message being reported, or `null` while the form is shut. */
  messageId: string | null;
  onClose: () => void;
  /** `useReportMessage()`. */
  report: Pick<ReturnType<typeof useReportMessage>, "mutate" | "isPending">;
  toasts: ReportToasts;
}): Omit<ReportFormProps, "track"> {
  return {
    open: messageId !== null,
    title: REPORT_FORM_TITLE,
    pending: report.isPending,
    onClose,
    onSend: (reason, details, settle) => {
      if (!messageId) return settle(false);
      report.mutate(
        { messageId, reason, details },
        {
          onSuccess: ({ alreadyReported, report: sent }) => {
            toast({
              line: alreadyReported
                ? toastLine(REPORT_ALREADY_TITLE, REPORT_ALREADY_BODY)
                : toastLine(REPORT_SENT_TITLE, reportSentBody(sent.to)),
              track: alreadyReported
                ? "report: already reported"
                : "report: sent",
            });
            settle(true);
          },
          onError: (error) => {
            errorToast({
              line: messageReportProblem(error),
              track: "report: not sent",
            });
            settle(false);
          },
        },
      );
    },
  };
}

/**
 * Report someone at another chapter to Frapp's team: a conversation with them
 * whole, or the request they sent. The form says what goes with it before it
 * is sent.
 */
export function useOutsideReport({
  of,
  onClose,
  onSent,
  report,
  toasts: { toast, errorToast },
}: {
  /** What is being reported, or `null` while the form is shut. */
  of: MetIn | null;
  onClose: () => void;
  /** It went, which answers a request. */
  onSent?: () => void;
  /** `useReportOutside()`. */
  report: Pick<ReturnType<typeof useReportOutside>, "mutate" | "isPending">;
  toasts: ReportToasts;
}): Omit<ReportFormProps, "track"> {
  const words = outsideReportWords(useHeld(of));
  return {
    open: of !== null,
    title: words.title,
    line: words.line,
    pending: report.isPending,
    onClose,
    onSend: (reason, details, settle) => {
      if (!of) return settle(false);
      report.mutate(
        { of, reason, details },
        {
          onSuccess: ({ alreadyReported }) => {
            toast({
              line: words.sent(alreadyReported),
              track: alreadyReported
                ? "report: outside already reported"
                : "report: outside sent",
            });
            settle(true);
            onSent?.();
          },
          onError: (error) => {
            errorToast({
              line: words.problem(error),
              track: "report: outside not sent",
            });
            settle(false);
          },
        },
      );
    },
  };
}
