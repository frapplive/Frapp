import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import {
  FIRST_SCREEN_SCENE,
  firstScreenArrival,
  type FirstScreenPerson,
  type FirstScreenPost,
} from "@repo/validation";
import { TypingDots } from "../../chat/typing-row";
import {
  color,
  faceTint,
  motion,
  radius,
  size,
  space,
  text,
} from "../../theme";
import { Chip } from "../../ui/chip";
import { ChoiceMark } from "../../ui/choice-mark";
import { Face, FaceStack } from "../../ui/face";
import {
  CardLine,
  CardShell,
  CardTitle,
  CardType,
} from "../../ui/message-card";
import { useUi } from "../../ui/provider";

const tintOf = (who: FirstScreenPerson) =>
  faceTint[FIRST_SCREEN_SCENE.tint[who]];

/**
 * The first screen's picture on the phone (#8311): a made-up chapter using
 * Frapp, its channel's posts arriving one after another, then someone
 * typing. Web's `chapter-in-use.tsx`, from the same scene
 * (`FIRST_SCREEN_SCENE`), drawn with the pieces a real channel is drawn
 * with: `Face`, the message card's shell, the typing dots.
 *
 * It is a picture: it takes no touches, and a screen reader hears one line
 * for all of it. Each part fades up into the place it keeps, so nothing that
 * has arrived moves; Reduce Motion draws it whole from the start.
 *
 * It fills the height it is given, and what gives way on a short phone is
 * the newest part: a part that doesn't fit whole isn't drawn, so nothing is
 * ever cut through (Paul, 2026-12-19, of the house: "hardly fits in the
 * plot").
 */
export function ChapterInUse() {
  const { chapter, channel, posts, typing, label } = FIRST_SCREEN_SCENE;
  // The scene's height, and where each part ends in it, once laid out.
  const [room, setRoom] = useState<number | null>(null);
  const [ends, setEnds] = useState<readonly number[]>([]);
  const part = (index: number) => ({
    fits: room === null || ends[index] === undefined || ends[index] <= room,
    onEnd: (end: number) =>
      setEnds((known) => {
        if (known[index] === end) return known;
        const next = [...known];
        next[index] = end;
        return next;
      }),
  });
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      pointerEvents="none"
      style={styles.scene}
      testID="chapter-in-use"
      onLayout={(event) => setRoom(event.nativeEvent.layout.height)}
    >
      <View style={styles.channel}>
        <Face name={chapter} shape="thing" size="small" />
        <Text numberOfLines={1} style={styles.chapter}>
          {chapter}
        </Text>
        <Text style={styles.quiet}># {channel}</Text>
      </View>
      {posts.map((post, index) => (
        <Arriving key={post.from} index={index} {...part(index)}>
          <Post post={post} />
        </Arriving>
      ))}
      <Arriving index={posts.length} {...part(posts.length)}>
        <View style={styles.typing}>
          <View style={styles.lead}>
            <Face name={typing} tint={tintOf(typing)} size="small" />
          </View>
          <TypingDots />
        </View>
      </Arriving>
    </View>
  );
}

/**
 * One part of the picture, fading up into its place when its turn comes,
 * and left out when the scene has no room for all of it.
 */
function Arriving({
  index,
  fits,
  onEnd,
  children,
}: {
  index: number;
  fits: boolean;
  /** Where the part ends, from the scene's top. */
  onEnd: (end: number) => void;
  children: ReactNode;
}) {
  const { reduceMotion } = useUi();
  return (
    <View
      testID={fits ? "scene-part" : "scene-part-left-out"}
      style={fits ? null : styles.leftOut}
      onLayout={(event: LayoutChangeEvent) => {
        const { y, height } = event.nativeEvent.layout;
        onEnd(y + height);
      }}
    >
      <Animated.View
        entering={
          reduceMotion
            ? undefined
            : FadeInDown.delay(firstScreenArrival(index)).duration(
                motion.context.duration,
              )
        }
      >
        {children}
      </Animated.View>
    </View>
  );
}

function Post({ post }: { post: FirstScreenPost }) {
  const { card } = post;
  return (
    <View style={styles.post}>
      <View style={styles.lead}>
        <Face name={post.from} tint={tintOf(post.from)} />
      </View>
      <View style={styles.said}>
        <Text numberOfLines={1}>
          <Text style={styles.name}>{post.from}</Text>
          <Text style={styles.time}> {post.at}</Text>
        </Text>
        <Text style={styles.words}>{post.words}</Text>
        {card?.kind === "event" ? (
          <CardShell stripe="sky">
            <CardType>{card.type}</CardType>
            <CardTitle text={card.title} />
            <CardLine>{card.line}</CardLine>
            <View style={styles.going}>
              <FaceStack>
                {card.going.map((who) => (
                  <Face key={who} name={who} tint={tintOf(who)} size="small" />
                ))}
              </FaceStack>
              <CardLine style={styles.fill}>{card.count}</CardLine>
              <Chip label={card.answer} tone="on" />
            </View>
          </CardShell>
        ) : card?.kind === "task" ? (
          <CardShell>
            <View style={styles.task}>
              <ChoiceMark shape="round" checked />
              <View style={styles.fill}>
                <CardTitle text={card.title} />
                <CardLine>{card.line}</CardLine>
              </View>
            </View>
          </CardShell>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scene: {
    flex: 1,
    overflow: "hidden",
    gap: space[4],
    paddingHorizontal: size.screenInset,
  },
  channel: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    minHeight: size.control,
    paddingHorizontal: space[2.5],
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.pane,
  },
  chapter: { ...text("body", "semibold"), flex: 1, color: color.text },
  quiet: { ...text("meta"), color: color.textMuted },
  post: { flexDirection: "row", gap: space[2.5] },
  lead: { width: size.face, alignItems: "center" },
  said: { flex: 1, minWidth: 0 },
  name: { ...text("body", "semibold"), color: color.text },
  time: { ...text("small"), color: color.textFaint },
  words: { ...text("body"), color: color.text },
  going: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    marginTop: space[2.5],
  },
  task: { flexDirection: "row", alignItems: "center", gap: space[3] },
  fill: { flex: 1 },
  leftOut: { opacity: 0 },
  typing: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    minHeight: size.faceMedium,
  },
});
