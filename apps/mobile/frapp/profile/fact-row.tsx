import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { color, size, space, text } from "@repo/theme/phone";
import { AboutMark } from "../ui/about-mark";

/**
 * One fact on your own Profile's card (Paul, 2026-12-14: "facts vs
 * editables", one card instead of twelve surfaces): its label, then its
 * value, read as a fact. Nothing on it says "edit": no pencil, no lock. A
 * fact you can change still opens its editor on a press, a shortcut into
 * Edit profile, which the gear's menu also opens; a fact you can't (your
 * class, your email) is plain, selectable text. A small symbol after the
 * value carries a word on a tap: the closed eye on a birthday only you see.
 * Web's `FactLine` in `profile-pane.tsx`, with `EditableFact`, draws the same.
 *
 * `value` is `null` only for one of your chapter's own fields you haven't
 * filled in (T-shirt size): this card is where you fill those, so it reads
 * Add in muted words. Your other facts are left out when empty; Edit
 * profile lists them.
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
  mark?: { symbol: "lock" | "hidden"; word: string };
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
        {mark ? <AboutMark word={mark.word} mark={mark.symbol} /> : null}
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
      accessibilityHint={WORDS.editProfile}
      onPress={onEdit}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      {words}
    </Pressable>
  );
}

/**
 * A labeled line that is more than a word (your bio, your roles): its label
 * small above, the words under it, a `trailing` symbol where a press opens
 * more (Roles' full list). Telegram's and Luma's profile cards set theirs
 * the same way.
 */
export function StackedRow({
  label,
  children,
  trailing,
  onPress,
  spoken,
}: {
  label: string;
  children: ReactNode;
  trailing?: ReactNode;
  onPress?: () => void;
  /** What a screen reader hears for the whole row. */
  spoken?: string;
}) {
  const body = (
    <>
      <View style={styles.stack}>
        <Text style={styles.stackLabel}>{label}</Text>
        {children}
      </View>
      {trailing}
    </>
  );
  if (!onPress) {
    return (
      <View style={styles.stackRow} accessible accessibilityLabel={spoken}>
        {body}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      onPress={onPress}
      style={({ pressed }) => [styles.stackRow, pressed && styles.pressed]}
    >
      {body}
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
  stackRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingVertical: space[2.5],
    paddingHorizontal: size.controlInset,
  },
  stack: { flex: 1, gap: space[0.5] },
  stackLabel: { ...text("meta"), color: color.textMuted },
});
