import { useMemo, useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import { useChannels, useMemberDisplayNames } from "@repo/hooks";
import {
  FORWARD_NO_DESTINATIONS,
  FORWARD_NO_MATCHES,
  FORWARD_SEARCH_PLACEHOLDER,
  FORWARD_SHEET_TITLE,
  filterForwardDestinations,
  forwardDestinations,
  type ForwardDestination,
  type ForwardPeopleRead,
  type ForwardPerson,
  type ForwardableChannel,
} from "@repo/hooks/forward-destinations";
import { selectionHaptic } from "@/lib/haptics";
import { color, scrollbar, size, space, text } from "../theme";
import { emojiText } from "../ui/emoji";
import { SearchField } from "../ui/field";
import { Sheet } from "../ui/sheet";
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
 * Send to a channel on posted minutes (#7285) asks where the same way, with
 * its own title.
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
    <Sheet open={open} onClose={onClose} title={title}>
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
  const channels = useChannels();
  const { byId: names } = useMemberDisplayNames();
  const [query, setQuery] = useState("");
  const destinations = useMemo(
    () =>
      forwardDestinations(
        Array.isArray(channels.data)
          ? (channels.data as ForwardableChannel[])
          : [],
        viewerId,
        names,
        people,
      ),
    [channels.data, viewerId, names, people],
  );
  const shown = useMemo(
    () => filterForwardDestinations(destinations, query),
    [destinations, query],
  );
  // A list that couldn't be read is said as that, with a way to read it
  // again, never as nowhere to post.
  const channelsFailed = channels.isError && !Array.isArray(channels.data);
  const peopleFailed = !channelsFailed && !!peopleRead?.failed;
  const failed = channelsFailed || peopleFailed;
  const empty =
    channels.isPending || peopleRead?.loading || failed
      ? null
      : destinations.length === 0
        ? FORWARD_NO_DESTINATIONS
        : shown.length === 0
          ? FORWARD_NO_MATCHES
          : null;
  return (
    <>
      <View style={styles.search}>
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={FORWARD_SEARCH_PLACEHOLDER}
          size="base"
        />
      </View>
      {/* The list keeps its height as the search narrows it, so the sheet
          holds still under the thumb (P4.4). */}
      <View style={styles.list}>
        {failed ? (
          <View style={styles.inset}>
            <ErrorCard
              {...(peopleFailed
                ? {
                    error: peopleRead?.error,
                    retrying: peopleRead?.retrying,
                    onRetry: peopleRead?.retry,
                  }
                : {
                    error: channels.error,
                    retrying: channels.isFetching,
                    onRetry: () => void channels.refetch(),
                  })}
            />
          </View>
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
                  <Symbol
                    name={item.direct ? "person" : "channel"}
                    size="small"
                    tint={color.textMuted}
                  />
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
  inset: { paddingHorizontal: size.screenInset },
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
  rowHeld: { backgroundColor: color.fillHover },
  name: { flex: 1, ...text("bodyLarge", "medium"), color: color.text },
});
