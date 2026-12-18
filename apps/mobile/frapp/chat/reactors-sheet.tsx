import { type ReactNode, useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useIsFocused } from "expo-router";
import { visibleReactions, type BlockState } from "@repo/chat-core/blocks";
import {
  ALL_REACTORS_TAB,
  reactorTabs,
  type ReactorTab,
} from "@repo/chat-core/reactors";
import type { ChatMessage } from "@repo/chat-core/types";
import { REACTORS_WORDS } from "@repo/validation";
import { selectionHaptic } from "@/lib/haptics";
import { color, scrollbar, size, space, text } from "../theme";
import { Chip } from "../ui/chip";
import { emojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { Row } from "../ui/row";
import { Sheet } from "../ui/sheet";
import { useOpenMember } from "../directory/member-sheet";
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
 * **The list is the chips' set.** Its tabs are made from the message's
 * reactions after the viewer's block list, so a blocked member is never
 * named and every tab's count is its chip's (`reactorTabs`). A tab that isn't there
 * any more shows All.
 *
 * A row names a person and, on All, what they reacted with, and opens
 * their page (3D3, #7435), as legacy's rows do: the sheet steps aside while
 * the page is pushed, and comes back on the same tab when the member comes
 * back (`useReactorsSheet`).
 */
export function ReactorsSheet({
  open,
  onClose,
  tabs,
  tab: tabKey,
  onSelectTab,
  viewerId,
  faceOf,
  onOpen,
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
}) {
  const tab = tabs.find((each) => each.key === tabKey) ?? tabs[0] ?? null;
  return (
    <Sheet
      scrolls={false}
      open={open && tab !== null}
      onClose={onClose}
      title={REACTORS_WORDS.title}
      height="tall"
      edge="flush"
      info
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
          <Reactors
            tab={tab}
            viewerId={viewerId}
            faceOf={faceOf}
            onOpen={onOpen}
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
}: {
  tab: ReactorTab;
  viewerId: string | null;
  faceOf: (userId: string) => PersonFace;
  onOpen?: (userId: string) => void;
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
              onOpen={onOpen ? () => onOpen(row.userId) : undefined}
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
 *
 * A row opens that person's profile sheet in its place (`useOpenMember`;
 * yours, your Profile). Putting the profile away opens this one again, on
 * the same message and tab, and so does coming back from their page opened
 * from the profile's Full profile, as Slack's reaction list does after a
 * profile is closed. Anything else that leaves the screen still closes it
 * for good.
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
  // While a person opened from it is in front, as their profile sheet or,
  // from its Full profile, their page: the sheet to bring back, and whether
  // the screen has gone out of view yet (the push is not instant, so coming
  // back is only a return once it has left).
  const [away, setAway] = useState<{
    target: { scope: string; messageId: string; tab: string };
    outOfView: boolean;
  } | null>(null);
  const openProfile = useOpenMember(viewerId);
  const close = useCallback(() => setTarget(null), []);
  const openMember = useCallback(
    (userId: string) => {
      const back = target;
      if (back) setAway({ target: back, outOfView: false });
      setTarget(null);
      // Their profile sheet takes this one's place, and putting it away
      // brings this one back; yours opens your Profile tab (#7546).
      openProfile(userId, {
        onClosed: () => {
          setAway(null);
          if (back) setTarget(back);
        },
      });
    },
    [target, openProfile],
  );
  if (away && !focused && !away.outOfView)
    setAway({ ...away, outOfView: true });
  if (away && focused && away.outOfView) {
    setAway(null);
    if (away.target.scope === scope) setTarget(away.target);
  }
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
  // Nothing left to list, another conversation, or out of view: closed, so
  // it doesn't come back on its own when a reaction returns.
  if (target && (empty || !focused)) setTarget(null);

  const sheet = (
    <ReactorsSheet
      open={target !== null && focused && !empty}
      onClose={close}
      tabs={tabs}
      tab={target?.tab ?? ALL_REACTORS_TAB}
      onSelectTab={selectTab}
      viewerId={viewerId}
      faceOf={faceOf}
      onOpen={openMember}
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
