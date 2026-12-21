"use client";

import { stageCard } from "@repo/chat-core/staged-card";
import { stageWords } from "@repo/chat-core/staged-words";
import type { ComposerCard } from "@repo/chat-core/composer-card";
import { useViewerUserId } from "@repo/hooks";
import { COMPOSER_CARD_WORDS } from "@repo/validation";
import { chatAddress, useGoToConversation } from "../shell/open-channel";
import { ForwardPicker } from "./forward-picker";

/**
 * Send in chat on a task, event, document or answer's link (#8187, #8555,
 * `spec/behavior/chat/README.md` § A card waits in the box until Send):
 * Forward's picker under "Send to" asks only where, and the conversation
 * picked opens with the item's card waiting in its box (`staged-card`),
 * where the note is written and Send posts it. Nothing is sent from here,
 * and sending a document changes nobody's access to it.
 *
 * Mounted only while it asks, so a page reads nobody's chat until then.
 */
export function SendInChatPicker({
  onClose,
  ...sent
}: {
  onClose: () => void;
} & (
  | {
      /** The item's card, built as it is picked so its facts are current. */
      card: () => ComposerCard;
    }
  /** A link's address: it has no card, and waits in the box as words. */
  | { words: string }
)) {
  const viewerId = useViewerUserId();
  const go = useGoToConversation();
  return (
    <ForwardPicker
      open
      title={COMPOSER_CARD_WORDS.pickerTitle}
      viewerId={viewerId}
      onClose={onClose}
      onPick={(destination) => {
        if ("words" in sent) stageWords(destination.id, sent.words);
        else stageCard(destination.id, sent.card());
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
