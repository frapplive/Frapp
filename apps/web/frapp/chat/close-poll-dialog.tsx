"use client";

import {
  canClosePoll,
  CLOSE_POLL_CONFIRM_BODY,
  CLOSE_POLL_CONFIRM_LABEL,
  CLOSE_POLL_CONFIRM_TITLE,
  readPollPayload,
  type PollsGate,
} from "@repo/chat-core/polls";
import type { ClosableCardKind } from "@repo/chat-core/chat-client";
import { closeCardQuestion } from "@repo/chat-core/message-menu";
import type { ChatMessage } from "@repo/chat-core/types";
import { CONTROL_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";

/**
 * Asks before a poll is closed early (#6804): it can't be undone, and it
 * stops everyone's voting at once. The same words as today's dialog and the
 * phone's alert (`@repo/chat-core/polls`). The conversation and a thread ask
 * the same question.
 */
export function ClosePollDialog({
  message,
  onClose,
  onConfirm,
}: {
  /** The poll being asked about; `null` keeps the dialog shut. */
  message: ChatMessage | null;
  onClose: () => void;
  onConfirm: (message: ChatMessage) => void;
}) {
  return (
    <CloseDialog
      message={message}
      question={{
        title: CLOSE_POLL_CONFIRM_TITLE,
        body: CLOSE_POLL_CONFIRM_BODY,
        confirm: CLOSE_POLL_CONFIRM_LABEL,
      }}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}

/** A card Close was picked on: a sign-up, a form or a Find a time. */
export type ClosingCard = { message: ChatMessage; kind: ClosableCardKind };

/**
 * Asks before a sign-up, a form or a Find a time is closed early (#7590),
 * in today's words for each (`closeCardQuestion`, which the phone's
 * dialog reads too): it stops every claim or answer and can't be undone.
 * The conversation and a thread ask the same question.
 */
export function CloseCardDialog({
  closing,
  onClose,
  onConfirm,
}: {
  /** The card being asked about; `null` keeps the dialog shut. */
  closing: ClosingCard | null;
  onClose: () => void;
  onConfirm: (closing: ClosingCard) => void;
}) {
  return (
    <CloseDialog
      message={closing?.message ?? null}
      question={
        closing &&
        closeCardQuestion(closing.message, closing.kind, new Date().getTime())
      }
      onClose={onClose}
      onConfirm={() => {
        if (closing) onConfirm(closing);
      }}
    />
  );
}

function CloseDialog({
  message,
  question,
  onClose,
  onConfirm,
}: {
  message: ChatMessage | null;
  question: { title: string; body: string; confirm: string } | null;
  onClose: () => void;
  onConfirm: (message: ChatMessage) => void;
}) {
  return (
    <Dialog
      track="close-poll-dialog: question title"
      open={message !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={question?.title ?? ""}
      line={question?.body ?? ""}
      actions={
        <>
          <Button
            label={CONTROL_WORDS.cancel}
            variant="quiet"
            onClick={onClose}
          />
          <Button
            label={question?.confirm ?? ""}
            track="close-poll-dialog: confirm"
            variant="main"
            onClick={() => {
              onClose();
              if (message) onConfirm(message);
            }}
          />
        </>
      }
    />
  );
}

/**
 * Whether the viewer may close `message`'s poll now: an open poll that is
 * theirs, or any open poll for a `channels:manage` holder, while Polls is on
 * for the chapter (`canClosePoll`). Never a message that isn't a poll.
 */
export function closablePoll(
  message: ChatMessage,
  viewerId: string | null,
  gates: { pollsGate: PollsGate; canManageChannels: boolean },
): boolean {
  if (message.kind !== "poll") return false;
  const payload = readPollPayload(message);
  return (
    payload !== null &&
    canClosePoll(message, payload, viewerId, Date.now(), gates)
  );
}
