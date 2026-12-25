import { StyleSheet, Text } from "react-native";
import { aroundAskName, ASK_COPY, ASK_NAME_PARTS } from "@repo/validation";
import { color, text } from "@repo/theme/phone";

/**
 * Frapp Intelligence's name as its own mark (#8548): "Frapp" in the text's
 * colour, "Intelligence" light and in the house gold. It is type, not a
 * picture, so it sits in a line of words on their baseline: put it inside
 * the `Text` it reads with, or in a row aligned by baseline. `size` is the
 * role the words beside it are set in.
 */
export function FrappIntelligenceMark({
  size,
}: {
  /** `title` is a row's title, `body` a header's pill, `label` a menu's row. */
  size: keyof typeof MARK;
}) {
  const role = MARK[size];
  return (
    <Text
      accessibilityLabel={ASK_COPY.name}
      numberOfLines={1}
      style={role.first}
    >
      {`${ASK_NAME_PARTS.first} `}
      <Text style={role.second}>{ASK_NAME_PARTS.second}</Text>
    </Text>
  );
}

/**
 * Words that say Frapp Intelligence, with the name drawn as its mark: "Ask
 * Frapp Intelligence about …". Inline, for inside a row's own title.
 */
export function WithMark({
  words,
  size,
}: {
  words: string;
  size: keyof typeof MARK;
}) {
  const around = aroundAskName(words);
  if (!around) return <>{words}</>;
  return (
    <>
      {around.before}
      <FrappIntelligenceMark size={size} />
      {around.after}
    </>
  );
}

const marks = StyleSheet.create({
  title: {
    ...text("bodyLarge", "semibold"),
    color: color.text,
    flexShrink: 1,
  },
  titleSecond: { ...text("bodyLarge", "light"), color: color.houseGold },
  body: { ...text("body", "semibold"), color: color.text, flexShrink: 1 },
  bodySecond: { ...text("body", "light"), color: color.houseGold },
  label: { ...text("label", "semibold"), color: color.text, flexShrink: 1 },
  labelSecond: { ...text("label", "light"), color: color.houseGold },
});

const MARK = {
  title: { first: marks.title, second: marks.titleSecond },
  body: { first: marks.body, second: marks.bodySecond },
  label: { first: marks.label, second: marks.labelSecond },
} as const;
