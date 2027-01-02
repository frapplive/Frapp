"use client";

import { opensThread } from "@repo/chat-core/message-actions";
import type { ChatMessage } from "@repo/chat-core/types";
import { MESSAGE_MENU_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { IconButton } from "@repo/ui/web/icon-button";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { EmojiPicker } from "./emoji-picker";
import type { RowKit } from "./row-kit";
import { QuickReactions, reactWith } from "./row-reactions";

/**
 * The hover toolbar sits over the row's top corner on the open side: the
 * right, or the left over the viewer's own bubbles, which take the right in
 * Bubbles (Messenger and WhatsApp's web apps put a bubble's actions on its
 * open side too).
 */
const TOOLBAR_CLASS =
  "fr:absolute fr:-top-4 fr:z-sticky fr:flex fr:items-center fr:gap-0.5 fr:rounded-button fr:border fr:border-line fr:bg-float fr:p-0.5 fr:shadow-bar";
const TOOLBAR_SHOWN_CLASS = "fr:flex";
/** On hover, and while the keyboard is on something in the row. */
export const TOOLBAR_HIDDEN_CLASS =
  "fr:hidden fr:group-hover:flex fr:group-focus-visible-within:flex";

/**
 * The short toolbar over a message on hover: quick reactions, React, Reply,
 * Reply in thread, and the "..." with the row's whole menu. One whose files
 * are still going up has only the "...".
 */
export function RowToolbar({
  message,
  kit,
  own,
  held,
  picking,
  onPickingChange,
  menuEntries,
  onMenuOpenChange,
}: {
  message: ChatMessage;
  kit: RowKit;
  /** Over the viewer's own bubble, so on the left. */
  own: boolean;
  /** Something it opened is still open, so it stays without the pointer. */
  held: boolean;
  /** Its emoji picker. */
  picking: boolean;
  onPickingChange: (open: boolean) => void;
  /** The "..." menu's rows; `null` where the message has no menu. */
  menuEntries: (() => readonly MenuEntry[]) | null;
  onMenuOpenChange: (open: boolean) => void;
}) {
  const sent = message._status === "confirmed";
  const canReact = sent && kit.canReact;
  return (
    <div
      className={cn(
        TOOLBAR_CLASS,
        own ? "fr:left-2" : "fr:right-2",
        held ? TOOLBAR_SHOWN_CLASS : TOOLBAR_HIDDEN_CLASS,
      )}
    >
      {canReact ? <QuickReactions message={message} kit={kit} /> : null}
      {canReact ? (
        <EmojiPicker
          open={picking}
          onOpenChange={onPickingChange}
          side="bottom"
          countsPick={false}
          onPick={(emoji) => reactWith(kit, message, emoji)}
          trigger={
            <IconButton
              symbol="react"
              label={MESSAGE_MENU_WORDS.react}
              size="small"
            />
          }
        />
      ) : null}
      {sent && kit.canReply ? (
        <IconButton
          symbol="reply"
          label={MESSAGE_MENU_WORDS.reply}
          size="small"
          onClick={() => kit.startReply(message)}
        />
      ) : null}
      {kit.openThread && opensThread(message) ? (
        <IconButton
          symbol="thread"
          label={MESSAGE_MENU_WORDS.replyInThread}
          size="small"
          onClick={() => kit.openThread?.(message)}
        />
      ) : null}
      {menuEntries ? (
        <MoreMenu
          label={MESSAGE_MENU_WORDS.menuLabel}
          entries={menuEntries}
          size="small"
          onOpenChange={onMenuOpenChange}
        />
      ) : null}
    </div>
  );
}
