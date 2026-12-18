"use client";

import { stageCard } from "@repo/chat-core/staged-card";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import { useViewerUserId } from "@repo/hooks";
import { COMPOSER_CARD_WORDS } from "@repo/validation";
import { chatAddress, useGoToConversation } from "../shell/open-channel";
import { ForwardPicker } from "./forward-picker";

/**
 * Send in chat on a task, event or document (#8187,
 * `spec/behavior/chat/README.md` § A card waits in the box until Send):
 * Forward's picker under "Send to" asks only where, and the conversation
 * picked opens with the item's card waiting in its box (`staged-card`),
 * where the note is written and Send posts it. Nothing is sent from here,
 * and sending a document changes nobody's access to it.
 *
 * Mounted only while it asks, so a page reads nobody's chat until then.
 */
export function SendInChatPicker({
  card,
  onClose,
}: {
  /** The item's card, built as it is picked so its facts are current. */
  card: () => ComposerCard;
  onClose: () => void;
}) {
  const viewerId = useViewerUserId();
  const go = useGoToConversation();
  return (
    <ForwardPicker
      open
      title={COMPOSER_CARD_WORDS.pickerTitle}
      viewerId={viewerId}
      onClose={onClose}
      onPick={(destination) => {
        stageCard(destination.id, card());
        go(
          chatAddress(
            destination.id,
            destination.direct ? "direct" : "channels",
          ),
        );
      }}
    />
  );
}
