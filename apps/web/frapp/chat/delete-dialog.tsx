"use client";

import {
  DELETE_MESSAGE_CONFIRM_BODY,
  DELETE_MESSAGE_CONFIRM_TITLE,
} from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { CONTROL_WORDS, MESSAGE_MENU_WORDS } from "@repo/validation";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";

/**
 * Asks before a message is deleted (R15Messages, "Deleting it"), because it
 * can't be undone. The conversation and a thread ask the same question.
 */
export function DeleteMessageDialog({
  message,
  onClose,
  onDelete,
}: {
  /** The message being asked about; `null` keeps the dialog shut. */
  message: ChatMessage | null;
  onClose: () => void;
  onDelete: (message: ChatMessage) => void;
}) {
  return (
    <Dialog
      open={message !== null}
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={DELETE_MESSAGE_CONFIRM_TITLE}
      line={DELETE_MESSAGE_CONFIRM_BODY}
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              onClose();
              if (message) onDelete(message);
            }}
          >
            {MESSAGE_MENU_WORDS.delete}
          </Button>
        </>
      }
    />
  );
}
