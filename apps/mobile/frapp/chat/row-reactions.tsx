import { useMemo } from "react";
import { reactionChipsComing, visibleReactions } from "@repo/chat-core/blocks";
import {
  type ImportedReaction,
  importedReactionGlyph,
  selectImportedReactions,
} from "@repo/chat-core/imported-reactions";
import { reactionEntries, type ReactionEntry } from "@repo/chat-core/reactors";
import type { ChatMessage } from "@repo/chat-core/types";
import { MESSAGE_MENU_WORDS, MESSAGE_WORDS } from "@repo/validation";
import { usePickReaction, type PickReaction } from "@/lib/chat/pick-reaction";
import { useSeeReactions, type SeeReactions } from "@/lib/chat/see-reactions";
import {
  ReactionAdd,
  ReactionChip,
  ReactionRow,
  ReactionTotal,
} from "@repo/ui/phone/reaction-chip";
import { SkeletonControl } from "@repo/ui/phone/skeleton";
import { accessibilityActionProps, seeReactionsAction } from "./row-actions";
import type { RowKit } from "./row-kit";

/** A message's reactions as its row draws and reads them. */
export type RowReactions = {
  entries: readonly ReactionEntry[];
  /** An imported message's (Discord), as totals: who reacted didn't come over. */
  imported: readonly ImportedReaction[];
  /** Chips that wait for the block list, drawn as bars. */
  coming: number;
  /** Whether a tap on a chip adds the member's or takes it back. */
  enabled: boolean;
  /** Shows who reacted, where the screen hosts that sheet. */
  see: SeeReactions | null;
  /**
   * The + the chips end in, where the member can react and the screen hosts
   * the picker (#6967). A message with no reactions has no chips; its
   * press-and-hold menu adds the first, in a thread too (#7590).
   */
  pick: PickReaction | null;
};

export function useRowReactions(
  message: ChatMessage,
  kit: RowKit,
  quiet: boolean,
): RowReactions {
  const { blockState, viewerId } = kit;
  const see = useSeeReactions();
  const pick = usePickReaction();
  const entries = useMemo(
    () =>
      quiet
        ? []
        : reactionEntries(
            visibleReactions(message.reactions ?? {}, blockState, viewerId),
          ),
    [quiet, message.reactions, blockState, viewerId],
  );
  const imported = useMemo(
    () => (quiet ? [] : selectImportedReactions(message.kind, message.payload)),
    [quiet, message.kind, message.payload],
  );
  const enabled = kit.canReact && message._status === "confirmed";
  return {
    entries,
    imported,
    coming: quiet
      ? 0
      : reactionChipsComing(message.reactions ?? {}, blockState, viewerId),
    enabled,
    see,
    pick: enabled && entries.length + imported.length > 0 ? pick : null,
  };
}

/** Whether a message has any chips to draw. */
export const hasReactions = ({ entries, imported, coming }: RowReactions) =>
  entries.length + imported.length + coming > 0;

/** The reactions under a message, drawn as web draws them (`Reactions`). */
export function ReactionChips({
  message,
  reactions: { entries, imported, coming, enabled, see, pick },
  kit,
  own,
  overlap = false,
}: {
  message: ChatMessage;
  reactions: RowReactions;
  kit: RowKit;
  own: boolean;
  overlap?: boolean;
}) {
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
      {entries.map(({ emoji, action, users }) => {
        const who = see ? () => see(message.id, action) : undefined;
        return (
          <ReactionChip
            key={action}
            emoji={emoji}
            count={users.length}
            mine={!!kit.viewerId && users.includes(kit.viewerId)}
            label={MESSAGE_WORDS.reactedWith(users.length, emoji)}
            enabled={enabled}
            {...accessibilityActionProps(who ? [seeReactionsAction(who)] : [])}
            onPress={() => kit.toggleReaction(message, emoji)}
            onLongPress={who}
          />
        );
      })}
      {Array.from({ length: coming }, (_, chip) => (
        <SkeletonControl key={`coming:${chip}`} size="chip" width="mark" />
      ))}
      {
        // Slack and WhatsApp on the phone end the chips the same way. Left
        // out, not held still, where the member can't react.
        pick ? (
          <ReactionAdd
            label={MESSAGE_MENU_WORDS.react}
            onPress={() => pick(message.id)}
          />
        ) : null
      }
    </ReactionRow>
  );
}
