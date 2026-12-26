import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import {
  FORWARD_SEARCH_PLACEHOLDER,
  FORWARD_SHEET_TITLE,
  type ForwardDestination,
  type ForwardPeopleRead,
  type ForwardPerson,
} from "@repo/hooks/forward-destinations";
import { useForwardDestinations } from "@repo/hooks/use-forward-destinations";
import { useMemberDisplayNames } from "@repo/hooks/use-members";
import { selectionHaptic } from "@/lib/haptics";
import { color, scrollbar, size, space, text } from "@repo/theme/phone";
import { emojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { Sheet, SheetSearch } from "../ui/sheet";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";

/**
 * Forward to, on the phone (#7028; web's `forward-picker.tsx`, #6524;
 * `spec/behavior/chat/README.md` § Forward): asks only where. A search over
 * the conversations the member can post in, and picking one is the commit:
 * the conversation opens with the message waiting above its composer, where
 * the note is written with every composer rule and Send forwards it.
 * Telegram and WhatsApp forward this way; there is no comment box and no
 * Send here.
 *
 * The conversations, the search and the words are
 * `@repo/hooks/forward-destinations`', the ones web's picker offers:
 * postable only, no hidden direct conversations, no audit log, the
 * conversation the message is in included. The match is that shared rule's,
 * not the picker primitive's word-starts, so the same letters leave the
 * same conversations here and on web, in the same order.
 *
 * Send in chat on a task, event, document or posted minutes (#8187) asks
 * where the same way, with its own title.
 */
export function ForwardPicker({
  open,
  viewerId,
  onPick,
  onClose,
  title = FORWARD_SHEET_TITLE,
  people,
  peopleRead,
}: {
  open: boolean;
  viewerId: string | null;
  /**
   * The sheet's title: "Forward to", or "Send minutes to" where posted
   * minutes are sent the same way (#7285).
   */
  title?: string;
  /** The conversation picked. The picker closes itself. */
  onPick: (destination: ForwardDestination) => void;
  onClose: () => void;
  /**
   * Members to offer in place of the one-to-one conversations, so one with
   * no conversation yet can be picked: a draft's To tell (#7531). The pick
   * is then that member (`destination.userId`).
   */
  people?: readonly ForwardPerson[];
  /**
   * Where `people` stand: while they load or fail to, the picker says so,
   * as it does for the conversations.
   */
  peopleRead?: ForwardPeopleRead;
}) {
  return (
    // The sheet draws nothing while closed, so each opening starts with an
    // empty search.
    <Sheet
      track="forward-picker: title"
      scrolls={false}
      edge="flush"
      open={open}
      onClose={onClose}
      title={title}
    >
      <Destinations
        viewerId={viewerId}
        people={people}
        peopleRead={peopleRead}
        onPick={(destination) => {
          onClose();
          onPick(destination);
        }}
      />
    </Sheet>
  );
}

function Destinations({
  viewerId,
  people,
  peopleRead,
  onPick,
}: {
  viewerId: string | null;
  people?: readonly ForwardPerson[];
  peopleRead?: ForwardPeopleRead;
  onPick: (destination: ForwardDestination) => void;
}) {
  const [query, setQuery] = useState("");
  const { avatarFor, avatarTintFor } = useMemberDisplayNames();
  // The rows, and whether they are pending, failed or empty, are the
  // shared hook's, web's too (#7062); this only draws them.
  const { shown, failed, empty } = useForwardDestinations({
    viewerId,
    query,
    people,
    peopleRead,
  });
  return (
    <>
      <View style={styles.search}>
        <SheetSearch
          value={query}
          onChange={setQuery}
          placeholder={FORWARD_SEARCH_PLACEHOLDER}
        />
      </View>
      {/* The list keeps its height as the search narrows it, so the sheet
          holds still under the thumb. */}
      <View style={styles.list}>
        {failed ? (
          // In a flush sheet the card adds the screen's inset itself.
          <ErrorCard
            error={failed.error}
            retrying={failed.retrying}
            onRetry={failed.retry}
          />
        ) : empty ? (
          <View style={styles.none}>
            <EmptyLine line={empty} />
          </View>
        ) : (
          <FlatList
            data={shown}
            keyExtractor={(row) => row.id}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            indicatorStyle={scrollbar.indicatorOnPhone}
            initialNumToRender={12}
            renderItem={({ item }) => {
              // A channel's hash is its symbol, as in the list and Search.
              const name = item.direct
                ? item.label
                : item.label.replace(/^#/, "");
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={item.label}
                  onPress={() => {
                    selectionHaptic();
                    onPick(item);
                  }}
                  style={({ pressed }) => [
                    styles.row,
                    pressed && styles.rowHeld,
                  ]}
                >
                  {item.direct ? (
                    <Face
                      name={item.label}
                      src={item.faceId ? avatarFor(item.faceId) : null}
                      tint={item.faceId ? avatarTintFor(item.faceId) : null}
                    />
                  ) : (
                    // As wide as a face, so every name starts on one line.
                    <View style={styles.channel}>
                      <Symbol
                        name="channel"
                        size="small"
                        tint={color.textMuted}
                      />
                    </View>
                  )}
                  <Text numberOfLines={1} style={styles.name}>
                    {emojiText(name, "bodyLarge")}
                  </Text>
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </>
  );
}

// The picker primitive's own measures (`ui/picker.tsx`), so this list sits
// in its sheet as every other pick does.
const styles = StyleSheet.create({
  search: {
    paddingHorizontal: size.screenInset,
    paddingTop: space[1],
    paddingBottom: space[2],
  },
  list: { height: size.pickerList },
  // The empty line carries a group's inset; in a sheet it starts at the
  // sheet's edge, as the rows do.
  none: { marginLeft: -size.controlInset, paddingLeft: size.screenInset },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3.5],
    minHeight: size.row,
    paddingHorizontal: size.screenInset,
    paddingVertical: space[1.5],
  },
  channel: { width: size.face, alignItems: "center" },
  rowHeld: { backgroundColor: color.fillHover },
  name: { flex: 1, ...text("bodyLarge", "medium"), color: color.text },
});
