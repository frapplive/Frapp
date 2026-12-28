import {
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  Text,
  type TextStyle,
  View,
} from "react-native";
import { size as sizes, useNarrowPhone } from "@repo/theme/phone";
import { Group } from "../group/group.phone";
import { HoverWord } from "../hover-word/hover-word.phone";
import { phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { RowArrow } from "../row/row.phone";
import { SkeletonWords } from "../skeleton/skeleton.phone";
import { AboutMark } from "../word-mark/word-mark.phone";
import { factLook } from "./fact.look";
import {
  factSaid,
  splitAtSign,
  type FactProps,
  type FactRowProps,
} from "./fact.model";

const ui = phoneLook(factLook);

/** One fact about a person. What a press does is the caller's. */
export function Fact({
  label,
  value = "",
  is = "known",
  place = "box",
  mark,
  end,
  control,
  around = (drawn) => drawn,
  selectable = false,
}: FactProps & {
  /** Words a hold can copy. */
  selectable?: boolean;
}) {
  const size = useNarrowPhone() ? "small" : undefined;
  const drawn = ui("value", { value: is });
  // The break is a character of its own here, which a copy would take along.
  const split = selectable ? null : splitAtSign(value);
  return (
    <View {...ui("frame", { place })}>
      <Text {...ui("label", { size })}>{label}</Text>
      <View {...ui("beside")}>
        {control ??
          around(
            <Text
              {...drawn}
              style={[drawn.style, FIGURES]}
              numberOfLines={2}
              selectable={selectable}
            >
              {split ? split.join("\u200b") : value}
            </Text>,
          )}
        {mark}
      </View>
      {end}
    </View>
  );
}

/** Long words give way to what is after them, and numbers line up. */
const FIGURES: TextStyle = { flexShrink: 1, fontVariant: ["tabular-nums"] };

/**
 * A fact and what its press does, on your Profile or a
 * member's page. A press, where there is one, opens what the
 * fact is about: a number's Call and Text, your own birthday's field, the
 * points behind a total. Nothing on it says "edit", and only a page of more
 * draws a chevron (`opens`).
 */
export function FactRow({
  label,
  value,
  mark,
  word,
  opens = false,
  link = false,
  hint,
  track,
  onPress,
}: FactRowProps & {
  /** Underlined, as a number or an email is. */
  link?: boolean;
  /** What a press does, for a screen reader. */
  hint?: string;
  onPress?: (event: GestureResponderEvent) => void;
}) {
  const said = factSaid(value);
  const fact = (
    <Fact
      label={label}
      value={said}
      is={value === null ? "missing" : link ? "link" : "known"}
      selectable={!onPress && !word}
      mark={mark ? <AboutMark word={mark.word} mark={mark.symbol} /> : null}
      end={opens ? <RowArrow /> : null}
      around={
        word && !onPress
          ? (drawn) => <HoverWord word={word}>{drawn}</HoverWord>
          : undefined
      }
    />
  );
  if (!onPress) return fact;
  const at = (pressed: boolean) =>
    ui("press", { press: pressed ? "fill" : undefined });
  return (
    <Pressable
      {...pressTag(track ?? "Fact")}
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={[label, said, word].filter(Boolean).join(", ")}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => at(pressed).style}
    >
      {fact}
    </Pressable>
  );
}

/** Facts on their way: a label beside its value. */
export function FactBars({ rows = 3 }: { rows?: number }) {
  const label = useNarrowPhone() ? styles.labelSmall : styles.label;
  return (
    <Group>
      {Array.from({ length: rows }, (_, row) => (
        <View key={row} {...ui("frame", { place: "box" })}>
          <View style={label}>
            <SkeletonWords size="label" width="long" />
          </View>
          <View style={styles.value}>
            <SkeletonWords width="medium" />
          </View>
        </View>
      ))}
    </Group>
  );
}

const styles = StyleSheet.create({
  label: { width: sizes.factLabel },
  labelSmall: { width: sizes.factLabelSmall },
  value: { flex: 1 },
});
