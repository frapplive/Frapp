import { memo } from "react";
import { isOwnMessage } from "@repo/chat-core/message-actions";
import { mentionsViewer } from "@repo/chat-core/mentions-viewer";
import type { ChatMessage } from "@repo/chat-core/types";
import type { ConversationReadStatus } from "@repo/chat-core/channel-preview";
import { useChatHint } from "@repo/hooks/chat-hints";
import { threadReplies } from "@repo/hooks/thread-replies";
import { MessageFrame } from "@repo/ui/phone/message-frame";
import type { AlbumOfferKit } from "./album-offer";
import { linkActions } from "./message-body";
import {
  accessibilityActionProps,
  goToOriginalAction,
  messageActionsAction,
  openProfileAction,
  openThreadAction,
  pickReactionAction,
  reactionActions,
  seeReactionsAction,
  type RowAction,
} from "./row-actions";
import { bubbleLayout, chipsRideBubble } from "./row-bubbles";
import { RowSpoken } from "./row-card";
import { RowPhotoViewer, useRowFiles } from "./row-files";
import type { RowKit } from "./row-kit";
import { lineLayout } from "./row-lines";
import { dismissKeyboard } from "./row-press";
import { hasReactions, useRowReactions } from "./row-reactions";
import { spokenRow } from "./row-spoken";
import { UnderWords } from "./row-under";
import { useRowParts } from "./use-row-parts";

export type { RowKit } from "./row-kit";

type MessageRowProps = {
  message: ChatMessage;
  /** The first of a run of one sender's messages: face and name. */
  startsRun: boolean;
  /** The last of its run: Bubbles draws the face beside it. */
  endsRun: boolean;
  /** A blocked member's message, held to one line. */
  tombstone: boolean;
  kit: RowKit;
  /** A jump just landed here (#6993): lit for a moment, so the eye finds it. */
  lit?: boolean;
  /**
   * Draws the hint Frapp found in the viewer's own message (#6299, #7870):
   * the channel's timeline does, a thread's replies don't, as today.
   */
  hints?: boolean;
  /**
   * The album offer under a burst of the viewer's own photos (#6892): only
   * the burst's last row with photos gets it, from the channel's timeline.
   */
  albumOffer?: AlbumOfferKit | null;
  /** The viewer's last message in a one-to-one: sent, or read. */
  receipt?: ConversationReadStatus | null;
};

/**
 * One message in a conversation on the phone (#6851, the phone's half of
 * R6Chat), in the member's density (the rules in `@repo/chat-core/density` and
 * `grouping`):
 *
 * - **Cozy**: the sender's face, then their name, role mark and time on one
 *   line where a run of their messages starts, then the words. As tight as
 *   today's phone chat (Paul, 2026-12-03): no space the boards' bigger type
 *   would add.
 * - **Compact**: no face and no name line. The time and name lead the
 *   words' first line, and runs sit closer.
 * - **Bubbles**: others' messages on the left in a raised bubble with its
 *   edge, the viewer's on the right in the chapter's colour. A run stacks
 *   with its corners tucked on the speaker's side, the name and time once
 *   above it, the face once beside its last bubble.
 *
 * The role mark is today's: the name takes the colour of the sender's
 * highest-ranked coloured role. During the Holiday season a hat sits on the
 * face and a mark follows the name. A message the outbox
 * couldn't send stays, with Retry and Delete (realtime-resilience rule 6);
 * one still on its way is dimmed until the server has it. The words are
 * drawn by `MessageBody`, and each link in them is also an action on the
 * row, which is one element to a screen reader.
 *
 * Its reactions sit under the words (Bubbles: under the bubble, on the
 * speaker's side) as chips, each emoji drawn in Noto with its count; a tap
 * adds the member's or takes it back (#6735, step e1). The row is one
 * element to a screen reader, so the reactions are read in its label and
 * each chip is also an action on it.
 *
 * Press and hold opens the message's menu (#6978), with a tap you can feel
 * and the rest of the screen dark. A screen reader finds the same menu as the
 * row's "Message actions".
 *
 * A message others replied to carries its thread's summary under it (web's
 * `ThreadSummary`, R6Chat): who answered, how many, and when last. A tap
 * pushes the thread (#6979); to a screen reader it is read in the row's
 * label and is one of the row's actions.
 *
 * A message `readDrawnCard` reads draws its card in place of its words
 * (an event, a poll, a task, posted minutes, and today's other cards,
 * #7590), minutes under the note their sender typed (`drawnCardNote`), as
 * on web (`MessageCard`, R6Cards; in Bubbles on the speaker's side, not in
 * a bubble). A card's options are each their own control, as are Retry and
 * an offer's answers, so a row with one isn't one element to a screen
 * reader: one point before it says what the row would (who sent it and when,
 * Edited, Pinned, that it mentions you, its replies) and carries the row's
 * actions, its menu among them (#7036), then the rest is read in turn.
 * Edited and Pinned are drawn on their own line under the card. An
 * announcement's `@` chips open the profile as the words' chips do.
 *
 * A message's photos and files sit under its words, and a GIF in their
 * place (#7570, `./message-files`; in Bubbles bare on the speaker's side,
 * not in a bubble, as web and today's phone chat draw them). A photo opens
 * the photo viewer, which the row hosts. To a screen reader they are read
 * in the row's label, and each is one of its actions.
 */
export const MessageRow = memo(function MessageRow({
  message,
  startsRun,
  endsRun,
  tombstone,
  kit,
  lit = false,
  hints = false,
  albumOffer = null,
  receipt = null,
}: MessageRowProps) {
  // Gone once the message is deleted or edited: what it read is no longer there.
  const found = useChatHint(message.id);
  const hint =
    hints &&
    !tombstone &&
    !message.is_deleted &&
    !message.edited_at &&
    isOwnMessage(message, kit.viewerId)
      ? found
      : null;
  const parts = useRowParts(message, kit, {
    tombstone,
    asks: message._status === "failed" || !!albumOffer || !!hint,
  });
  const files = useRowFiles(parts);
  const reactions = useRowReactions(message, kit, parts.quiet);
  const { inTurn, menu, openQuote, openAuthor } = parts;
  const { entries, see, pick } = reactions;
  const { density } = kit;
  const bubbles = density === "bubbles";
  // A row that pings the viewer wears the chapter's tint and a bar, ahead of
  // the lit fill, as web's does (R6Chat, #7581).
  const pinged = !tombstone && mentionsViewer(message, kit.viewerId);
  // A blocked member's row is one line: no way into their thread from it,
  // as web's row draws none.
  const replies = tombstone || !kit.openThread ? null : threadReplies(message);
  const [first] = entries;
  const actions: RowAction[] = [
    ...(menu.open ? [messageActionsAction(menu.open)] : []),
    ...(openQuote ? [goToOriginalAction(openQuote)] : []),
    ...(openAuthor ? [openProfileAction(openAuthor)] : []),
    ...(kit.links === false ? [] : linkActions(parts.parsed?.links ?? [])),
    ...files.actions,
    ...(replies
      ? [openThreadAction(replies.count, () => kit.openThread?.(message))]
      : []),
    ...(reactions.enabled
      ? reactionActions(entries, (emoji) => kit.toggleReaction(message, emoji))
      : []),
    ...(pick ? [pickReactionAction(() => pick(message.id))] : []),
    // The sheet opens on the first emoji's tab, with the rest a swipe away,
    // as a long-press on that chip would.
    ...(see && first
      ? [seeReactionsAction(() => see(message.id, first.action))]
      : []),
  ];
  const label = spokenRow(parts, {
    files,
    reactions,
    replies,
    pinged,
    receipt,
  });
  const spoken = inTurn ? <RowSpoken spoken={label} actions={actions} /> : null;
  const chipsOnBubble =
    bubbles &&
    hasReactions(reactions) &&
    chipsRideBubble(parts, files, !!albumOffer);
  const under = (
    <UnderWords
      parts={parts}
      files={files}
      reactions={reactions}
      chipsOnBubble={chipsOnBubble}
      replies={replies}
      hint={hint}
      albumOffer={albumOffer}
      receipt={receipt}
    />
  );
  return (
    <MessageFrame
      boxRef={menu.box}
      density={density}
      startsRun={startsRun}
      pinged={pinged}
      lit={lit}
      // A row with controls of its own isn't one element and carries no label
      // or actions: `RowSpoken` does. Press and hold still opens its menu.
      accessible={!inTurn}
      onPress={dismissKeyboard}
      onLongPress={menu.hold}
      collapsable={false}
      accessibilityLabel={inTurn ? undefined : label}
      {...accessibilityActionProps(inTurn ? [] : actions)}
    >
      {density === "bubbles"
        ? bubbleLayout({
            parts,
            startsRun,
            endsRun,
            spoken,
            chipsOnBubble,
            under,
          })
        : lineLayout({
            parts,
            layout: density,
            startsRun,
            spoken,
            under,
          })}
      <RowPhotoViewer parts={parts} files={files} />
    </MessageFrame>
  );
});
