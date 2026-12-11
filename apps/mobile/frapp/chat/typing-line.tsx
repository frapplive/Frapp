import { StyleSheet, Text } from "react-native";
import { visibleTypingUsers, type BlockState } from "@repo/chat-core/blocks";
import { typingLabel } from "@repo/chat-core/typing-label";
import { color, size, space, text } from "../theme";

/**
 * Who is typing, less anyone the viewer blocked, over a conversation's
 * composer: the channel's and a thread's (#7590). Its room is kept while
 * empty, so the list doesn't jump as someone starts and stops.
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
    <Text
      accessibilityLiveRegion="polite"
      numberOfLines={1}
      style={styles.typing}
      testID="typing-line"
    >
      {typing ?? ""}
    </Text>
  );
}

const styles = StyleSheet.create({
  typing: {
    ...text("small"),
    color: color.textFaint,
    paddingHorizontal: size.screenInset,
    minHeight: space[5],
  },
});
