"use client";

import {
  DELETE_MESSAGE_CONFIRM_BODY,
  DELETE_MESSAGE_CONFIRM_TITLE,
} from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { CONTROL_WORDS, MESSAGE_MENU_WORDS } from "@repo/validation";
import { Button } from "@repo/ui/web/button";
import { Dialog } from "@repo/ui/web/dialog";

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
          <Button
            label={CONTROL_WORDS.cancel}
            variant="quiet"
            onClick={onClose}
          />
          <Button
            label={MESSAGE_MENU_WORDS.delete}
            variant="danger"
            onClick={() => {
              onClose();
              if (message) onDelete(message);
            }}
          />
        </>
      }
    />
  );
}
