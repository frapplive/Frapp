import { StyleSheet, View } from "react-native";
import { CONVERSATION_SKELETON_SHAPES } from "@repo/chat-core/conversation-skeleton";
import type { ChatDensity } from "@repo/chat-core/density";
import { CHANNEL_VIEW_WORDS } from "@repo/validation";
import { color, radius, size, space } from "@repo/theme/phone";
import { Skeleton, SkeletonLine } from "@repo/ui/phone/skeleton";

/**
 * A conversation while its messages load: the whole message area, filled
 * from the bottom up as a full conversation is (Paul, 2026-12-08), so a short
 * one's first message lands inside it too. Three list rows at
 * the top read as a list that loads downward, which no conversation does.
 *
 * Each shape is a run's first row in the channel's density, from the shapes web
 * draws too (`CONVERSATION_SKELETON_SHAPES`): a face, the name line and its
 * words; in compact, which draws no face, a time bar and a name bar leading one
 * line of words.
 */
export function ConversationSkeleton({
  density,
}: {
  /** The channel's density, once the channel is known. */
  density?: ChatDensity;
}) {
  const compact = density === "compact";
  return (
    <View style={styles.area}>
      <Skeleton label={CHANNEL_VIEW_WORDS.loading}>
        {CONVERSATION_SKELETON_SHAPES.map((shape, index) =>
          compact ? (
            <View key={index} style={styles.compact}>
              <View style={styles.time} />
              <View style={styles.compactName}>
                <SkeletonLine width="full" size="meta" />
              </View>
              <View style={styles.compactWords}>
                <SkeletonLine
                  width={shape.words[0] === "short" ? "medium" : "full"}
                />
              </View>
            </View>
          ) : (
            <View key={index} style={styles.message}>
              <View style={styles.face} />
              <View style={styles.words}>
                <SkeletonLine width={shape.name} size="meta" />
                {shape.words.map((width, line) => (
                  <SkeletonLine key={line} width={width} />
                ))}
              </View>
            </View>
          ),
        )}
      </Skeleton>
    </View>
  );
}

const styles = StyleSheet.create({
  area: {
    flex: 1,
    justifyContent: "flex-end",
    overflow: "hidden",
    paddingBottom: space[3],
  },
  message: {
    flexDirection: "row",
    gap: space[2.5],
    paddingHorizontal: size.screenInset,
    paddingVertical: space[2],
  },
  face: {
    width: size.face,
    height: size.face,
    borderRadius: radius.full,
    backgroundColor: color.fillActive,
  },
  words: { flex: 1, gap: space[2], paddingTop: space[1] },
  compact: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: size.screenInset,
    paddingVertical: space[1.5],
  },
  time: {
    width: space[8],
    height: space[2],
    borderRadius: radius.bar,
    backgroundColor: color.fillActive,
  },
  compactName: { width: "22%" },
  compactWords: { flex: 1 },
});
