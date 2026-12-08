import { StyleSheet, View } from "react-native";
import { CHANNEL_VIEW_WORDS } from "@repo/validation";
import { color, radius, size, space } from "../theme";
import { Skeleton, SkeletonLine } from "../ui/states";

/**
 * The message shapes the skeleton draws, newest last: a face, the name line
 * and one or two lines of words, as a run of messages starts (`message-row`).
 * More than any screen shows, so the area is full at every height; the
 * oldest are clipped at the top, where a real conversation's would be. The
 * same shapes as web's (`apps/web/frapp/chat/conversation-skeleton.tsx`).
 */
const SHAPES = [
  { name: "short", words: ["long", "medium"] },
  { name: "medium", words: ["full"] },
  { name: "short", words: ["medium"] },
  { name: "medium", words: ["long", "short"] },
  { name: "short", words: ["long"] },
  { name: "medium", words: ["medium", "long"] },
  { name: "short", words: ["full", "medium"] },
  { name: "medium", words: ["short"] },
  { name: "short", words: ["long", "medium"] },
  { name: "medium", words: ["medium"] },
  { name: "short", words: ["full"] },
  { name: "medium", words: ["long", "short"] },
] as const;

/**
 * A conversation while its messages load: the whole message area, filled
 * from the bottom up as messages are (Paul, 2026-12-08). Three list rows at
 * the top read as a list that loads downward, which no conversation does.
 */
export function ConversationSkeleton() {
  return (
    <View style={styles.area}>
      <Skeleton label={CHANNEL_VIEW_WORDS.loading}>
        {SHAPES.map((shape, index) => (
          <View key={index} style={styles.message}>
            <View style={styles.face} />
            <View style={styles.words}>
              <SkeletonLine width={shape.name} size="meta" />
              {shape.words.map((width, line) => (
                <SkeletonLine key={line} width={width} />
              ))}
            </View>
          </View>
        ))}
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
});
