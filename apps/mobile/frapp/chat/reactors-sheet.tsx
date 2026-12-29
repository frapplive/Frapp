import { type ReactNode, useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { visibleReactions, type BlockState } from "@repo/chat-core/blocks";
import {
  ALL_REACTORS_TAB,
  reactorTabs,
  type ReactorTab,
} from "@repo/chat-core/reactors";
import type { ChatMessage } from "@repo/chat-core/types";
import { usePageOf } from "@repo/hooks/use-page-of";
import { REACTORS_WORDS } from "@repo/validation";
import { selectionHaptic } from "@repo/ui/phone/haptics";
import { color, scrollbar, size, text } from "@repo/theme/phone";
import { emojiText } from "@repo/ui/phone/emoji";
import { Face } from "@repo/ui/phone/face";
import { Row } from "@repo/ui/phone/row";
import { Sheet } from "@repo/ui/phone/sheet";
import { ViewWord } from "@repo/ui/phone/view-word";
import { useOpenMember } from "../directory/use-open-member";
import type { PersonFace } from "./row-people";

/**
 * Who reacted to a message, on the new phone chat (#6627; legacy's
 * `components/chat/reactors-sheet.tsx`, #6635, whose rules it keeps): a
 * long-press on a reaction chip opens it on that emoji's people, the only way
 * in (Winston dropped a message-menu row for it, 2026-12-02), "You" first.
 * The word over them says which emoji they are for and opens the rest, All
 * first, each with its count (`ViewWord`, #9141).
 *
 * **The list is the chips' set.** Its views are made from the message's
 * reactions after the viewer's block list, so a blocked member is never
 * named and every view's count is its chip's (`reactorTabs`). One that isn't there
 * any more shows All.
 *
 * A row names a person and, on All, what they reacted with, and opens
 * their page (`useReactorsSheet`).
 */
function ReactorsSheet({
  open,
  onClose,
  tabs,
  tab: tabKey,
  onSelectTab,
  viewerId,
  faceOf,
  onOpen,
  hasPage,
}: {
  open: boolean;
  onClose: () => void;
  /** `reactorTabs` of the message's reactions after the block list. */
  tabs: readonly ReactorTab[];
  /** The tab shown: the chip that opened it, All, or the one picked since. */
  tab: string;
  onSelectTab: (key: string) => void;
  viewerId: string | null;
  faceOf: (userId: string) => PersonFace;
  /** Opens a person's page. */
  onOpen?: (userId: string) => void;
  /** Whether they have one (`usePageOf`). */
  hasPage: (userId: string) => boolean;
}) {
  const tab = tabs.find((each) => each.key === tabKey) ?? tabs[0] ?? null;
  return (
    <Sheet
      scrolls={false}
      open={open && tab !== null}
      onClose={onClose}
      title={REACTORS_WORDS.title}
      edge="flush"
    >
      <View style={styles.word}>
        <ViewWord
          label={REACTORS_WORDS.title}
          views={tabs.map((each) => ({
            value: each.key,
            label: each.emoji ?? REACTORS_WORDS.all,
            count: each.rows.length,
          }))}
          value={tab?.key}
          onChange={onSelectTab}
        />
      </View>
      <ScrollView
        style={styles.list}
        indicatorStyle={scrollbar.indicatorOnPhone}
      >
        {tab ? (
          <Reactors
            tab={tab}
            viewerId={viewerId}
            faceOf={faceOf}
            onOpen={onOpen}
            hasPage={hasPage}
          />
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

function Reactors({
  tab,
  viewerId,
  faceOf,
  onOpen,
  hasPage,
}: {
  tab: ReactorTab;
  viewerId: string | null;
  faceOf: (userId: string) => PersonFace;
  onOpen?: (userId: string) => void;
  hasPage: (userId: string) => boolean;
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
              onOpen={
                onOpen && hasPage(row.userId)
                  ? () => onOpen(row.userId)
                  : undefined
              }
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
 * (or deleted) closes it. It closes when `scope` changes, so it never sits
 * over another conversation.
 *
 * A row opens that person's page (`useOpenMember`; yours, your Profile).
 * The sheet stays with the conversation it is over (`Layer`), so coming
 * back shows it where it was, as Slack's reaction list does after a profile.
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
  const openMember = useOpenMember(viewerId);
  // Read here: the sheet is drawn over the app, outside the conversation.
  const pageOf = usePageOf();
  const close = useCallback(() => setTarget(null), []);
  const selectTab = useCallback(
    (tab: string) => setTarget((prev) => (prev ? { ...prev, tab } : prev)),
    [],
  );

  const message =
    target && target.scope === scope
      ? messages.find((each) => each.id === target.messageId)
      : undefined;
  const tabs = reactorTabs(
    message && !message.is_deleted
      ? visibleReactions(message.reactions ?? {}, blockState, viewerId)
      : null,
    viewerId,
  );
  const empty = tabs.length === 0;
  // Nothing left to list, or another conversation: closed, so it doesn't
  // come back on its own when a reaction returns.
  if (target && empty) setTarget(null);

  const sheet = (
    <ReactorsSheet
      open={target !== null && !empty}
      onClose={close}
      tabs={tabs}
      tab={target?.tab ?? ALL_REACTORS_TAB}
      onSelectTab={selectTab}
      viewerId={viewerId}
      faceOf={faceOf}
      onOpen={openMember}
      hasPage={(userId) => pageOf(userId)?.kind === "member"}
    />
  );
  return { open, sheet };
}

const styles = StyleSheet.create({
  // No taller than who is in it.
  list: { flexGrow: 0 },
  word: { paddingHorizontal: size.screenInset },
  emojis: { ...text("bodyLarge"), color: color.text },
});
