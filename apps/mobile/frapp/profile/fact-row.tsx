import { StyleSheet, Text, View, Pressable } from "react-native";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { color, size, space, text } from "../theme";
import { HoverWord } from "../ui/hover-word";
import { Symbol, type SymbolName } from "../ui/symbol";

/**
 * One fact on your own Profile (#7898 rows 9 and 14): what you can change
 * looks it, a row that opens its editor, with a pencil at its end and Add in
 * muted words in a value's place; what you can't (your class, your email)
 * is plain text. A small symbol after the value carries a word on a tap:
 * the lock on a fact your chapter set, the closed eye on a birthday only
 * you see. Web's `FactLine` in `profile-pane.tsx` draws the same.
 */
export function OwnFactRow({
  label,
  value,
  mark,
  onEdit,
}: {
  label: string;
  /** `null` reads Add. */
  value: string | null;
  /** A symbol after the value and the word its tap shows. */
  mark?: { symbol: SymbolName; word: string };
  /** Opens its editor; none draws the fact as plain text. */
  onEdit?: () => void;
}) {
  const words = (
    <>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
      <View style={styles.valueBox}>
        {value === null ? (
          <Text style={styles.add}>{WORDS.add}</Text>
        ) : (
          <Text style={styles.value} numberOfLines={2} selectable={!onEdit}>
            {value}
          </Text>
        )}
        {mark ? (
          <HoverWord word={mark.word}>
            <Symbol name={mark.symbol} size="small" tint={color.textMuted} />
          </HoverWord>
        ) : null}
      </View>
    </>
  );
  if (!onEdit) {
    return <View style={styles.row}>{words}</View>;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value ?? WORDS.add}`}
      onPress={onEdit}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {words}
      <Symbol name="edit" size="small" tint={color.textFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.row,
    paddingHorizontal: size.controlInset,
  },
  pressed: { backgroundColor: color.fillActive },
  label: { ...text("label"), width: "33%", color: color.textMuted },
  valueBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space[1.5],
  },
  value: { ...text("label"), flexShrink: 1, color: color.text },
  add: { ...text("label"), color: color.textMuted },
});
