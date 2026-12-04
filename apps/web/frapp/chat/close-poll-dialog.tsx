"use client";

import {
  canClosePoll,
  CLOSE_POLL_CONFIRM_BODY,
  CLOSE_POLL_CONFIRM_LABEL,
  CLOSE_POLL_CONFIRM_TITLE,
  readPollPayload,
  type PollsGate,
} from "@repo/chat-core/polls";
import type { ChatMessage } from "@repo/chat-core/types";
import { CONTROL_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";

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
    <Dialog
      open={message !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={CLOSE_POLL_CONFIRM_TITLE}
      line={CLOSE_POLL_CONFIRM_BODY}
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant="main"
            onClick={() => {
              onClose();
              if (message) onConfirm(message);
            }}
          >
            {CLOSE_POLL_CONFIRM_LABEL}
          </Button>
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
