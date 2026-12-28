import { space } from "@repo/theme/phone";
import { CHANNEL_VIEW_WORDS } from "@repo/validation";
import { StyleSheet, View } from "react-native";
import { phoneLook } from "../look/phone";
import {
  MessageLead,
  MessageShape,
} from "../message-frame/message-frame.phone";
import {
  Skeleton,
  SkeletonFace,
  SkeletonLine,
} from "../skeleton/skeleton.phone";
import { conversationSkeletonLook } from "./conversation-skeleton.look";
import {
  type ConversationSkeletonProps,
  shapesOf,
} from "./conversation-skeleton.model";

const ui = phoneLook(conversationSkeletonLook);

/**
 * A conversation while its messages load: the whole message area, filled from
 * the bottom up as a full conversation is (Paul, 2026-12-08), so a short one's
 * first message lands inside it too. Three list rows at the top read as a list
 * that loads downward, which no conversation does. Each shape is a run's first
 * row, at the row's own measures.
 */
export function ConversationSkeleton(props: ConversationSkeletonProps) {
  const { density, compact, shapes } = shapesOf(props);
  return (
    <View style={styles.area}>
      <Skeleton label={CHANNEL_VIEW_WORDS.loading}>
        {shapes.map((shape, index) => (
          <MessageShape key={index} density={density}>
            <MessageLead density={density}>
              <SkeletonFace size="base" />
            </MessageLead>
            {compact ? (
              <View {...ui("leads")}>
                <View {...ui("time")} />
                <View {...ui("name")}>
                  <SkeletonLine width="full" size="meta" />
                </View>
                <View {...ui("line")}>
                  <SkeletonLine width={shape.words[0]} />
                </View>
              </View>
            ) : (
              <View {...ui("words")}>
                <SkeletonLine width={shape.name} size="meta" />
                {shape.words.map((width, line) => (
                  <SkeletonLine key={line} width={width} />
                ))}
              </View>
            )}
          </MessageShape>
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
});
