import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { selectionHaptic } from "@/lib/haptics";
import { color, opacity, radius, size, space, text } from "../theme";
import { Symbol } from "./symbol";

/**
 * A checkbox: one thing agreed to or picked, with its words beside it (the
 * boards' `.ck.sq`; web's `ui/checkbox.tsx`). Empty is a ring; ticked is the
 * main button's white with a dark tick, never the chapter's colour, because
 * a tick here is an answer given, not a thing that is on. First needed by
 * Calendar's "Shown on Calendar" sheet (R2Phones, #7002).
 *
 * The whole row takes the press, words and all, as web's label does.
 */
export function Checkbox({
  checked,
  onCheckedChange,
  disabled = false,
  lead,
  children,
  wordless = false,
  struck = false,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  /** Before the words: an event type's dot. */
  lead?: ReactNode;
  /** The words it answers. */
  children: string;
  /**
   * The words are its name only, not drawn: a box at the head of a row that
   * names it already (the Directory's give-a-role mode, R8Bulk).
   */
  wordless?: boolean;
  /**
   * The words are struck through and muted: a step that is done (a task's
   * steps, #7914), as web's `line-through` span draws it.
   */
  struck?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={children}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={() => {
        selectionHaptic();
        onCheckedChange(!checked);
      }}
      style={({ pressed }) => [
        styles.row,
        disabled && styles.off,
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.box, checked ? styles.ticked : styles.empty]}>
        {checked ? (
          <Symbol name="check" size="small" tint={color.onMainButton} />
        ) : null}
      </View>
      {lead}
      {wordless ? null : (
        <Text style={[styles.words, struck && styles.struck]}>{children}</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.touch,
  },
  off: { opacity: opacity.disabled },
  pressed: { opacity: opacity.pressed },
  box: {
    width: size.icon,
    height: size.icon,
    borderRadius: radius.mark,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { borderColor: color.controlMark },
  ticked: { borderColor: color.mainButton, backgroundColor: color.mainButton },
  words: { ...text("body"), color: color.text, flexShrink: 1 },
  struck: { color: color.textMuted, textDecorationLine: "line-through" },
});
