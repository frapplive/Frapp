import { StyleSheet, Text, View } from "react-native";
import { visibleTypingUsers, type BlockState } from "@repo/chat-core/blocks";
import { typingLabel } from "@repo/chat-core/typing-label";
import { color, radius, size, space, text } from "../theme";

/**
 * Who is typing, less anyone the viewer blocked, over a conversation's
 * composer: the channel's and a thread's (#7590). Its room is kept while
 * empty, so the list doesn't jump as someone starts and stops.
 *
 * Over the channel's composer it floats over the messages (#7834), so the
 * words sit on a small solid backing that lets them read over whatever
 * passes under, and the strip takes no touches: they reach the messages.
 */
export function TypingLine({
  typingUsers,
  blockState,
  viewerId,
  nameOf,
}: {
  typingUsers: readonly string[];
  blockState: BlockState;
  viewerId: string | null;
  nameOf: (userId: string) => string;
}) {
  const typing = typingLabel(
    visibleTypingUsers(typingUsers, blockState, viewerId),
    nameOf,
  );
  return (
    <View pointerEvents="none" style={styles.strip}>
      <Text
        accessibilityLiveRegion="polite"
        numberOfLines={1}
        style={[styles.typing, typing ? styles.backed : null]}
        testID="typing-line"
      >
        {typing ?? ""}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    alignItems: "flex-start",
    paddingHorizontal: size.screenInset,
    minHeight: space[5],
  },
  typing: { ...text("small"), color: color.textFaint },
  // The words' own backing, the ground they used to sit on.
  backed: {
    paddingHorizontal: space[2],
    borderRadius: radius.full,
    overflow: "hidden",
    backgroundColor: color.ground,
  },
});
