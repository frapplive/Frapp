import { NEW_MESSAGES_DIVIDER_LABEL } from "@repo/hooks/new-messages";
import { size, space, text } from "@repo/theme/phone";
import { MESSAGE_WORDS } from "@repo/validation";
import { StyleSheet, Text, View, type ViewProps } from "react-native";
import { phoneLook } from "../look/phone";
import { dayLineLook } from "./day-line.look";

const ui = phoneLook(dayLineLook);

/** How tall the day floating over the messages is: a line and its padding. */
export const DAY_FLOAT_HEIGHT = (text("small").lineHeight ?? 0) + space[1] * 2;

function Between({
  says,
  words,
  ...rest
}: ViewProps & { says?: "new"; words: string }) {
  const row = ui("row");
  const rule = <View {...ui("rule", { says })} />;
  return (
    <View {...rest} {...row} style={[row.style, styles.inset]}>
      {rule}
      <Text {...ui("words", { says })}>{words}</Text>
      {rule}
    </View>
  );
}

/** The day the messages under it were sent. */
export function DayLine({ label }: { label: string }) {
  return <Between accessibilityRole="header" words={label} />;
}

/** Over the first message the reader hasn't read (R6Chat). */
export function NewLine() {
  return (
    <Between
      accessible
      accessibilityLabel={NEW_MESSAGES_DIVIDER_LABEL}
      says="new"
      words={MESSAGE_WORDS.newDivider}
    />
  );
}

/** The day of the messages going by. A label: its list says and places it. */
export function DayFloat({ label }: { label: string }) {
  return (
    <View {...ui("float")}>
      <Text {...ui("words")} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** The messages' own edge: their list has none. */
const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
});
