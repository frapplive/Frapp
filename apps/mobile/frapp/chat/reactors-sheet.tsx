import { type ReactNode, useCallback, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useIsFocused } from "expo-router";
import { visibleReactions, type BlockState } from "@repo/chat-core/blocks";
import {
  ALL_REACTORS_TAB,
  reactorTabs,
  type ReactorTab,
} from "@repo/chat-core/reactors";
import type { ChatMessage, ReactionState } from "@repo/chat-core/types";
import { REACTORS_WORDS } from "@repo/validation";
import { selectionHaptic } from "@/lib/haptics";
import { color, scrollbar, size, space, text } from "../theme";
import { Chip } from "../ui/chip";
import { emojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { Row } from "../ui/row";
import { Sheet } from "../ui/sheet";
import type { PersonFace } from "./row-people";

/**
 * Who reacted to a message, on the new phone chat (#6627; legacy's
 * `components/chat/reactors-sheet.tsx`, #6635, whose rules it keeps): a
 * long-press on a reaction chip opens it on that emoji's tab, the only way
 * in (Winston dropped a message-menu row for it, 2026-12-02). Slack's,
 * Discord's and WhatsApp's reaction lists are laid out this way: a row of
 * tabs, All first and then one per emoji with its count, over the people
 * who reacted, "You" first.
 *
 * **The list is the chips' set.** It is handed the message's reactions
 * after the viewer's block list, so a blocked member is never named and
 * every tab's count is its chip's (`reactorTabs`). A tab that isn't there
 * any more shows All.
 *
 * A row names a person and, on All, what they reacted with. It opens
 * nothing: the new phone tree has no member profile to open yet (legacy's
 * rows open one).
 */
export function ReactorsSheet({
  open,
  onClose,
  reactions,
  tab: tabKey,
  onSelectTab,
  viewerId,
  faceOf,
}: {
  open: boolean;
  onClose: () => void;
  /** The message's reactions after the block list, or `null` for none. */
  reactions: ReactionState | null;
  /** The tab shown: the chip that opened it, All, or the one picked since. */
  tab: string;
  onSelectTab: (key: string) => void;
  viewerId: string | null;
  faceOf: (userId: string) => PersonFace;
}) {
  const tabs = useMemo(
    () => reactorTabs(reactions, viewerId),
    [reactions, viewerId],
  );
  const tab = tabs.find((each) => each.key === tabKey) ?? tabs[0] ?? null;
  return (
    <Sheet
      open={open && tab !== null}
      onClose={onClose}
      title={REACTORS_WORDS.title}
      height="tall"
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityLabel={REACTORS_WORDS.title}
        style={styles.tabsScroll}
        contentContainerStyle={styles.tabs}
      >
        {tabs.map((each) => (
          <Chip
            key={each.key}
            label={REACTORS_WORDS.tab(
              each.emoji ?? REACTORS_WORDS.all,
              each.rows.length,
            )}
            pressed={each.key === tab?.key}
            onPress={() => {
              selectionHaptic();
              onSelectTab(each.key);
            }}
          />
        ))}
      </ScrollView>
      <ScrollView indicatorStyle={scrollbar.indicatorOnPhone}>
        {tab ? (
          <Reactors tab={tab} viewerId={viewerId} faceOf={faceOf} />
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

function Reactors({
  tab,
  viewerId,
  faceOf,
}: {
  tab: ReactorTab;
  viewerId: string | null;
  faceOf: (userId: string) => PersonFace;
}) {
  // All lists what each member reacted with; an emoji's own tab needn't.
  const showEmojis = tab.key === ALL_REACTORS_TAB;
  return (
    <View accessibilityRole="list">
      {tab.rows.map((row) => {
        const face = faceOf(row.userId);
        const name = row.userId === viewerId ? REACTORS_WORDS.you : face.name;
        const emojis = row.emojis.join(" ");
        return (
          <View key={row.userId} testID={`reactor-row-${row.userId}`}>
            <Row
              size="compact"
              lead={
                <Face
                  name={face.name}
                  src={face.src}
                  tint={face.tint}
                  size="medium"
                />
              }
              title={name}
              label={showEmojis ? REACTORS_WORDS.row(name, emojis) : name}
              trailing={
                showEmojis ? (
                  <Text style={styles.emojis} importantForAccessibility="no">
                    {emojiText(emojis, "bodyLarge")}
                  </Text>
                ) : undefined
              }
            />
          </View>
        );
      })}
    </View>
  );
}

/**
 * The screen's half: the sheet, and `open` for the chips' long-press
 * (`SeeReactionsContext`). It reads the message from the screen's own
 * messages on every render, so the list follows the chips: a reaction added
 * or taken back while it is up shows at once, and a message with none left
 * (or deleted) closes it. It closes when the screen goes out of view or
 * `scope` changes, so it never sits over another conversation.
 */
export function useReactorsSheet({
  scope,
  messages,
  blockState,
  viewerId,
  faceOf,
}: {
  /** What the sheet belongs to (the channel, or the thread). */
  scope: string;
  /** The messages whose chips can open it. */
  messages: readonly ChatMessage[];
  blockState: BlockState;
  viewerId: string | null;
  faceOf: (userId: string) => PersonFace;
}): {
  open: (messageId: string, actionType: string) => void;
  sheet: ReactNode;
} {
  const focused = useIsFocused();
  const [target, setTarget] = useState<{
    scope: string;
    messageId: string;
    tab: string;
  } | null>(null);

  const open = useCallback(
    (messageId: string, actionType: string) => {
      selectionHaptic();
      setTarget({ scope, messageId, tab: actionType });
    },
    [scope],
  );
  const close = useCallback(() => setTarget(null), []);
  const selectTab = useCallback(
    (tab: string) => setTarget((prev) => (prev ? { ...prev, tab } : prev)),
    [],
  );

  const message =
    target && target.scope === scope
      ? messages.find((each) => each.id === target.messageId)
      : undefined;
  const reactions =
    message && !message.is_deleted
      ? visibleReactions(message.reactions ?? {}, blockState, viewerId)
      : null;
  const empty = reactorTabs(reactions, viewerId).length === 0;
  // Nothing left to list, another conversation, or out of view: closed, so
  // it doesn't come back on its own when a reaction returns.
  if (target && (empty || !focused)) setTarget(null);

  const sheet = (
    <ReactorsSheet
      open={target !== null && focused && !empty}
      onClose={close}
      reactions={reactions}
      tab={target?.tab ?? ALL_REACTORS_TAB}
      onSelectTab={selectTab}
      viewerId={viewerId}
      faceOf={faceOf}
    />
  );
  return { open, sheet };
}

const styles = StyleSheet.create({
  tabsScroll: { flexGrow: 0 },
  tabs: {
    gap: space[2],
    paddingHorizontal: size.screenInset,
    paddingBottom: space[3],
  },
  emojis: { ...text("bodyLarge"), color: color.text },
});
