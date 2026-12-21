"use client";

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
import { CONTROL_WORDS } from "@repo/validation";
import { toastLine } from "../root/toast-bridge";
import { Button } from "../ui/button";
import { Dialog, DialogCancel } from "../ui/dialog";
import { Field } from "../ui/field";
import { Choice } from "../ui/segments";
import { toast } from "../ui/toast";

const TOASTS: ModerationToasts = {
  say: (line) => toast({ line, track: "moderation-dialogs: line" }),
  sayFailed: (title, reason) =>
    toast({
      line: toastLine(title, reason),
      track: "moderation-dialogs: toast line",
    }),
};

const BLOCK_TOASTS: ModerationToasts = {
  say: (line) => toast({ line, track: "moderation-dialogs: blocked line" }),
  sayFailed: TOASTS.sayFailed,
};

/**
 * Time a member out of the chapter's channels from a message's menu (#6006,
 * `spec/behavior/chat/README.md` § Timeouts): how long, and Lift timeout
 * while one runs. No reason since #8299. It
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
    <Dialog
      track="moderation-dialogs: title"
      open={form.open}
      onOpenChange={(open) => (open ? undefined : form.close())}
      changed={form.changed}
      busy={form.timeOutPending || form.liftPending}
      title={form.title}
      line={CHAT_TIMEOUT_COPY.effect}
      actions={
        <>
          {form.canLift ? (
            <Button
              variant="quiet"
              pending={form.liftPending}
              onClick={form.liftTimeout}
            >
              {CHAT_TIMEOUT_COPY.lift}
            </Button>
          ) : null}
          <DialogCancel />
          <Button
            variant="main"
            unmet={form.allowed ? null : CHAT_TIMEOUT_COPY.outOfReachWord}
            pending={form.timeOutPending}
            onClick={form.submit}
          >
            {CHAT_TIMEOUT_COPY.commit}
          </Button>
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        {form.running ? (
          <p className="fr:m-0 fr:text-body">{form.running}</p>
        ) : null}
        {form.outOfReach ? (
          <p role="alert" className="fr:m-0 fr:text-body fr:text-text-muted">
            {CHAT_TIMEOUT_COPY.outOfReach}
          </p>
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
        {form.failure ? (
          <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
            {form.failure}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

/**
 * Mute a member from a message's menu (#6334, `spec/behavior/chat/README.md`
 * § Mutes): this channel or all channels, and Unmute where they already
 * are. No reason since #8299. From a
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
  const form = useMuteForm({
    target,
    onClose,
    profile,
    mute,
    unmute,
    toasts: TOASTS,
  });

  return (
    <Dialog
      track="moderation-dialogs: title"
      open={form.open}
      onOpenChange={(open) => (open ? undefined : form.close())}
      changed={form.changed}
      busy={form.mutePending || form.unmutePending}
      title={form.title}
      line={form.effect}
      actions={
        <>
          {form.canUnmute ? (
            <Button
              track="moderation-dialogs: unmute"
              variant="quiet"
              pending={form.unmutePending}
              onClick={form.unmuteMember}
            >
              {form.unmuteLabel}
            </Button>
          ) : null}
          <DialogCancel />
          <Button
            variant="main"
            unmet={form.allowed ? null : CHAT_MUTE_COPY.outOfReachWord}
            pending={form.mutePending}
            onClick={form.submit}
          >
            {CHAT_MUTE_COPY.commit}
          </Button>
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-4">
        {form.currentLine ? (
          <p className="fr:m-0 fr:text-body">{form.currentLine}</p>
        ) : null}
        {form.outOfReach ? (
          <p role="alert" className="fr:m-0 fr:text-body fr:text-text-muted">
            {CHAT_MUTE_COPY.outOfReach}
          </p>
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
        {form.failure ? (
          <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
            {form.failure}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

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
  const form = useBlockForm({
    target,
    onClose,
    onNotAMember,
    settingsPlace: "from your profile",
    block,
    toasts: BLOCK_TOASTS,
  });

  return (
    <Dialog
      track="moderation-dialogs: block confirm title"
      open={form.open}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={form.title}
      line={form.line}
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant="danger"
            pending={form.pending}
            onClick={form.confirm}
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
