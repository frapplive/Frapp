import { useMemo, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { reactionChipsComing, visibleReactions } from "@repo/chat-core/blocks";
import { reactionEntries, type ReactionEntry } from "@repo/chat-core/reactors";
import type { ChatMessage } from "@repo/chat-core/types";
import { MESSAGE_MENU_WORDS, MESSAGE_WORDS } from "@repo/validation";
import { usePickReaction, type PickReaction } from "@/lib/chat/pick-reaction";
import { useSeeReactions, type SeeReactions } from "@/lib/chat/see-reactions";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Emoji } from "@repo/ui/phone/emoji";
import { useAccent } from "@repo/ui/phone/around";
import { Symbol } from "@repo/ui/phone/symbol";
import { touchReach } from "@repo/ui/phone/touch";
import { accessibilityActionProps, seeReactionsAction } from "./row-actions";
import type { RowKit } from "./row-kit";
import { rowStyles } from "./row-styles";

/** A message's reactions as its row draws and reads them. */
export type RowReactions = {
  entries: readonly ReactionEntry[];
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
  const enabled = kit.canReact && message._status === "confirmed";
  return {
    entries,
    coming: quiet
      ? 0
      : reactionChipsComing(message.reactions ?? {}, blockState, viewerId),
    enabled,
    see,
    pick: enabled && entries.length > 0 ? pick : null,
  };
}

/** Whether a message has any chips to draw. */
export const hasReactions = ({ entries, coming }: RowReactions) =>
  entries.length + coming > 0;

/**
 * A chip is drawn 26 tall; a touch answers across 44, and a little to each
 * side so neighbours don't steal each other's taps.
 */
const CHIP_REACH = touchReach(size.chip, { sideways: space[0.5] });

/**
 * The reactions under a message (R6Chat, web's `Reactions`): a round chip
 * per emoji with its count, in the chapter's colour where the member's own
 * is among them. A tap adds theirs or takes it back; a long-press shows who
 * reacted where the screen hosts that sheet.
 */
export function ReactionChips({
  message,
  reactions: { entries, coming, enabled, see, pick },
  kit,
  own,
  overlap = false,
}: {
  message: ChatMessage;
  reactions: RowReactions;
  kit: RowKit;
  /** The viewer's own bubble: a wrapped line of chips sits right too. */
  own: boolean;
  /**
   * Bubbles, straight under the bubble: the chips ride its lower corner on
   * the speaker's side, overlapping it by 8 (#8029), each on an opaque base so
   * the bubble doesn't show through its tint.
   */
  overlap?: boolean;
}) {
  const accent = useAccent();
  // Over the bubble a chip's tint sits on an opaque base of its own.
  const onBase = (key: string, chip: ReactNode) =>
    overlap ? (
      <View key={key} style={styles.chipBase}>
        {chip}
      </View>
    ) : (
      chip
    );
  return (
    <View
      testID="reaction-chips"
      style={[
        styles.reactions,
        own && styles.reactionsOwn,
        overlap && styles.reactionsOverlap,
      ]}
    >
      {entries.map(({ emoji, action, users }) => {
        const mine = !!kit.viewerId && users.includes(kit.viewerId);
        const who = see ? () => see(message.id, action) : undefined;
        return onBase(
          action,
          <Pressable
            key={action}
            testID="reaction-chip"
            accessibilityRole="button"
            accessibilityLabel={MESSAGE_WORDS.reactedWith(users.length, emoji)}
            accessibilityState={{ selected: mine, disabled: !enabled }}
            // Who reacted is open to anyone who can see the chip, so a chip
            // that can't be toggled (a read-only channel, #6627) still takes
            // its long-press; only the tap is held still.
            disabled={!enabled && !who}
            {...accessibilityActionProps(who ? [seeReactionsAction(who)] : [])}
            hitSlop={CHIP_REACH}
            onPress={
              enabled ? () => kit.toggleReaction(message, emoji) : undefined
            }
            onLongPress={who}
            style={({ pressed }) => [
              styles.chip,
              mine
                ? {
                    borderColor: accent.border,
                    backgroundColor: accent.subtleBg,
                  }
                : styles.chipOff,
              pressed && enabled && !mine && rowStyles.down,
            ]}
          >
            <Text
              style={[styles.chipLabel, mine && { color: accent.text }]}
              numberOfLines={1}
            >
              <Emoji emoji={emoji} role="meta" />
              {` ${users.length}`}
            </Text>
          </Pressable>,
        );
      })}
      {Array.from({ length: coming }, (_, chip) =>
        onBase(
          `coming:${chip}`,
          <View
            key={`coming:${chip}`}
            testID="reaction-coming"
            style={[styles.chip, styles.chipComing]}
          />,
        ),
      )}
      {pick
        ? // Web's + after the chips (`SmilePlus`); Slack and WhatsApp on the
          // phone end the chips the same way. Left out, not held still, where
          // the member can't react, as web's is.
          onBase(
            "reaction-add",
            <Pressable
              testID="reaction-add"
              accessibilityRole="button"
              accessibilityLabel={MESSAGE_MENU_WORDS.react}
              hitSlop={CHIP_REACH}
              onPress={() => pick(message.id)}
              style={({ pressed }) => [
                styles.chip,
                styles.chipOff,
                pressed && rowStyles.down,
              ]}
            >
              <Symbol name="react" size="small" tint={color.textMuted} />
            </Pressable>,
          )
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  reactions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[1.5],
    marginTop: space[1.5],
  },
  reactionsOwn: { justifyContent: "flex-end" },
  // On the bubble's lower corner, overlapping it by 8, set in from the corner's
  // curve on the speaker's side.
  reactionsOverlap: {
    marginTop: -space[2],
    paddingHorizontal: space[2],
    maxWidth: "80%",
  },
  chipBase: { borderRadius: radius.full, backgroundColor: color.raised },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    height: size.chip,
    paddingHorizontal: space[2],
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipOff: { borderColor: color.line, backgroundColor: color.fillHover },
  chipComing: {
    width: size.control,
    borderWidth: 0,
    backgroundColor: color.fillHover,
  },
  chipLabel: {
    ...text("meta", "semibold"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
});
