"use client";

import { useState } from "react";
import {
  importedReactionGlyph,
  selectImportedReactions,
} from "@repo/chat-core/imported-reactions";
import { reactionPick } from "@repo/chat-core/reaction-spelling";
import { reactedByLabel, reactionEntries } from "@repo/chat-core/reactors";
import type { ChatMessage } from "@repo/chat-core/types";
import {
  CHAT_PICKER_WORDS,
  MESSAGE_MENU_WORDS,
  MESSAGE_WORDS,
} from "@repo/validation";
import { Emoji } from "@repo/ui/web/emoji";
import { IconButton } from "@repo/ui/web/icon-button";
import {
  ReactionAdd,
  ReactionChip,
  ReactionRow,
  ReactionTotal,
} from "@repo/ui/web/reaction-chip";
import { SkeletonControl } from "@repo/ui/web/skeleton";
import { recordEmojiUse, useQuickReactions } from "./emoji-choices";
import { EmojiPicker } from "./emoji-picker";
import type { RowKit } from "./row-kit";

/**
 * Reacts with `emoji`, or takes the member's own back (`reactionPick`). Only
 * an add counts toward the member's frequent emoji.
 */
export function reactWith(kit: RowKit, message: ChatMessage, emoji: string) {
  const pick = reactionPick(message, emoji, kit.viewerId);
  if (pick.adds) recordEmojiUse(pick.emoji);
  kit.toggleReaction(message, pick.emoji);
}

/**
 * The toolbar's quick reactions (#6735, direction A): the member's four most
 * used emoji, or the four defaults until they have their own, one press
 * each, as Slack's hover bar offers. Named by the emoji
 * itself, which a screen reader reads by its name: the catalogue of names
 * stays in the picker's chunk.
 */
export function QuickReactions({
  message,
  kit,
}: {
  message: ChatMessage;
  kit: RowKit;
}) {
  const ranked = useQuickReactions();
  // A press re-ranks the row; the buttons hold still until the pointer or
  // the focus leaves them, so a quick second click lands where the first
  // did rather than on the emoji that slid under it.
  const [held, setHeld] = useState<readonly string[] | null>(null);
  const quick = held ?? ranked;
  return (
    <span
      // Under a finger each 32 button reaches 44 (`REACH_CLASS`): the gaps
      // open so no reach covers the emoji beside it (#6940).
      className="fr:flex fr:items-center fr:gap-0.5 fr:pointer-coarse:gap-3"
      onPointerLeave={() => setHeld(null)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHeld(null);
      }}
    >
      {quick.map((emoji) => (
        <IconButton
          track="message-row: react with"
          key={emoji}
          size="small"
          label={CHAT_PICKER_WORDS.reactWith(emoji)}
          onClick={() => {
            setHeld(quick);
            reactWith(kit, message, emoji);
          }}
        >
          <span className="fr:text-body">
            <Emoji emoji={emoji} />
          </span>
        </IconButton>
      ))}
    </span>
  );
}

/**
 * The reaction chips a row draws. Keyed by the stored action (`reaction:` and
 * the emoji), as today's chips read them, after the viewer's block list: a
 * blocked member's reaction is neither counted nor named (#2632). An imported
 * message's reactions (Discord, #7870) are totals only, as today's chat draws
 * them, since who reacted came over as a count.
 */
function drawnReactions(message: ChatMessage, kit: RowKit) {
  const entries = reactionEntries(kit.reactionsOf(message));
  const imported = selectImportedReactions(message.kind, message.payload);
  return { entries, imported, coming: kit.reactionsComing?.(message) ?? 0 };
}

/** Whether a row draws any reaction chip. */
export function hasReactions(message: ChatMessage, kit: RowKit): boolean {
  const { entries, imported, coming } = drawnReactions(message, kit);
  return entries.length + imported.length + coming > 0;
}

/** The reactions under a message (R6Chat): tap one to add yours or take it back. */
export function Reactions({
  message,
  kit,
  own,
  picking,
  onPickingChange,
  overlap = false,
}: {
  message: ChatMessage;
  kit: RowKit;
  own: boolean;
  picking: boolean;
  onPickingChange: (open: boolean) => void;
  overlap?: boolean;
}) {
  const { entries, imported, coming } = drawnReactions(message, kit);
  if (entries.length + imported.length + coming === 0) return null;
  return (
    <ReactionRow own={own} overlap={overlap}>
      {imported.map((reaction) => {
        const glyph = importedReactionGlyph(reaction);
        return (
          <ReactionTotal
            key={`imported:${reaction.emoji}:${reaction.name ?? ""}`}
            emoji={glyph}
            count={reaction.count}
            label={MESSAGE_WORDS.importedReaction(reaction.count, glyph)}
          />
        );
      })}
      {entries.map(({ emoji, users }) => (
        <ReactionChip
          key={emoji}
          emoji={emoji}
          count={users.length}
          mine={!!kit.viewerId && users.includes(kit.viewerId)}
          label={MESSAGE_WORDS.reactedWith(users.length, emoji)}
          // "Reacted with 👍 by You, Alex Brandt and 3 others" (#6627).
          who={reactedByLabel(emoji, users, kit.viewerId, kit.nameOf)}
          enabled={kit.canReact}
          onClick={() => kit.toggleReaction(message, emoji)}
        />
      ))}
      {Array.from({ length: coming }, (_, chip) => (
        <SkeletonControl key={`coming:${chip}`} size="chip" width="mark" />
      ))}
      {kit.canReact ? (
        <EmojiPicker
          open={picking}
          onOpenChange={onPickingChange}
          side="bottom"
          align="start"
          countsPick={false}
          onPick={(emoji) => reactWith(kit, message, emoji)}
          trigger={<ReactionAdd label={MESSAGE_MENU_WORDS.react} />}
        />
      ) : null}
    </ReactionRow>
  );
}
