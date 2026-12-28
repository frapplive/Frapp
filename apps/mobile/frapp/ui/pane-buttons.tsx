import { Pressable, StyleSheet, Text, View } from "react-native";
import { color, radius, size, space, text } from "@repo/theme/phone";
import type { MenuAction } from "@repo/ui/phone/menu";
import { pressTag } from "@repo/ui/phone/press-name";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * A few things to do with one thing, side by side in equal shares: Call, Text
 * and Email on a member's page, as Contacts sets them under a name. Each is a
 * symbol and its word on a surface of its own, so the row reads as part of the
 * page and the bar keeps the one main button.
 */
export function PaneButtons({
  buttons,
}: {
  /** As a menu lists them, so the same few can stand in either. */
  buttons: readonly (Pick<MenuAction, "label" | "onSelect"> &
    Required<Pick<MenuAction, "icon">>)[];
}) {
  if (buttons.length === 0) return null;
  return (
    <View style={styles.row}>
      {buttons.map(({ label, icon, onSelect }) => (
        <Pressable
          key={label}
          {...pressTag(label)}
          accessibilityRole="button"
          accessibilityLabel={label}
          onPress={onSelect}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Symbol name={icon} tint={color.text} />
          <Text style={styles.word} numberOfLines={1}>
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  button: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2],
    minHeight: size.row,
    paddingHorizontal: space[2],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
  },
  pressed: { backgroundColor: color.raised },
  word: { ...text("body", "medium"), flexShrink: 1, color: color.text },
});
