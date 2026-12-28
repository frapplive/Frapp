import { formatDay } from "@repo/formatting";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { emojiText } from "../emoji/emoji.phone";
import { Face } from "../face/face.phone";
import { LitWords } from "../lit/lit.phone";
import { phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { foundMessageLook } from "./found-message.look";
import {
  FOUND_MESSAGE_TRACK,
  type FoundMessageProps,
} from "./found-message.model";

const ui = phoneLook(foundMessageLook);
const at = (pressed: boolean) =>
  ui("frame", { press: pressed ? "fill" : undefined });
const head = ui("head");

/** A message a search found. */
export function FoundMessage({
  hit,
  words,
  onPress,
}: FoundMessageProps & { onPress: () => void }) {
  return (
    <Pressable
      {...pressTag(FOUND_MESSAGE_TRACK)}
      testID={at(false).testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => at(pressed).style}
    >
      <Face name={hit.author} src={hit.avatar} tint={hit.tint} size="medium" />
      <View {...ui("main")}>
        <View {...head} style={[head.style, styles.head]}>
          <Text {...ui("author")} numberOfLines={1}>
            {emojiText(hit.author, "label")}
          </Text>
          <Text {...ui("day")}>{formatDay(hit.createdAt)}</Text>
        </View>
        {hit.place ? (
          <Text {...ui("place")} numberOfLines={1}>
            {emojiText(hit.place, "small")}
          </Text>
        ) : null}
        <Text {...ui("words")} numberOfLines={3}>
          <LitWords text={hit.text} words={words} />
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({ head: { alignItems: "baseline" } });
