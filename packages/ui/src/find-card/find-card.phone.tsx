import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { colorsOf, phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { Symbol } from "../symbol/symbol.phone";
import { findCardLook } from "./find-card.look";
import {
  type FindAddProps,
  type FindCardProps,
  type FindLineProps,
  type FindRowProps,
  type FindWordsProps,
  ruledLine,
} from "./find-card.model";

const ui = phoneLook(findCardLook);
const mark = ui("symbol");
const MARK_TINT = colorsOf(mark).color;

/**
 * A card standing on the panel, over the house. What is in it scrolls when
 * there is more than the space above the keyboard has room for; `foot` stays.
 */
export const FindCard = ({ children, foot }: FindCardProps) => (
  <View {...ui("card", { over: "house" })}>
    <ScrollView
      style={styles.scroll}
      keyboardShouldPersistTaps="handled"
      alwaysBounceVertical={false}
      overScrollMode="never"
    >
      {children}
    </ScrollView>
    {foot}
  </View>
);

/** A line of a card, and what it opens. */
export function FindRow({
  low = false,
  track,
  label,
  ruled,
  onPress,
  children,
}: FindRowProps & {
  /** One line of words, which needs less room. */
  low?: boolean;
  onPress: () => void;
}) {
  const at = (pressed: boolean) =>
    ui("row", {
      by: low ? undefined : "touch",
      line: ruledLine(ruled),
      press: pressed ? "touch" : undefined,
    });
  return (
    <Pressable
      {...pressTag(track)}
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => at(pressed).style}
    >
      {children}
    </Pressable>
  );
}

/** Adding what was typed, under what was found. */
export const FindAdd = (row: FindAddProps & { onPress: () => void }) => (
  <FindRow {...row} low>
    <View {...mark}>
      <Symbol name="plus" tint={MARK_TINT} />
    </View>
    <Text {...ui("add")} numberOfLines={1}>
      {row.label}
    </Text>
  </FindRow>
);

/** A line that is no press itself, with a button at its end. */
export const FindLine = ({ ruled, children }: FindLineProps) => (
  <View {...ui("row", { line: ruledLine(ruled), end: "button" })}>
    {children}
  </View>
);

export const FindWords = ({ title, detail, status }: FindWordsProps) => (
  <View {...ui("words")}>
    <Text {...ui("title")} numberOfLines={2}>
      {title}
    </Text>
    {detail ? (
      <Text {...ui("detail")} numberOfLines={2}>
        {detail}
      </Text>
    ) : null}
    {status ? <Text {...ui("status")}>{status}</Text> : null}
  </View>
);

/** The mark at the end of a row that opens something. */
export const Opens = () => (
  <View {...mark}>
    <Symbol name="open" tint={MARK_TINT} />
  </View>
);

/** What a press does, at the end of a row that sets something up. */
export const FindPill = ({ label }: { label: string }) => (
  <View {...ui("pill")}>
    <Text {...ui("pillWords")}>{label}</Text>
  </View>
);

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 1 },
});
