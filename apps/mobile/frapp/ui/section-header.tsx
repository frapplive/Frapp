import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { color, opacity, size, space, text } from "../theme";
import { useAccent } from "./provider";
import { Symbol } from "./symbol";
import { touchReach } from "./touch";

type SectionHeaderProps = {
  /** Sentence case, never bold capitals. */
  title: string;
  /** "4 people · 1 done", or a number, in the fainter grey after the title. */
  count?: string | number;
  /** One quiet action at the trailing edge: a `LinkButton` ("Add people"). */
  action?: ReactNode;
  /** With `onFoldedChange`: whether the section is folded away. */
  folded?: boolean;
  /** Makes the title a button that folds the section, chevron after the name. */
  onFoldedChange?: (folded: boolean) => void;
};

/**
 * A section's title over its group: small, muted, in sentence case, with a
 * count after it and at most one quiet action at the trailing edge (the
 * boards' `.sec`; R3Phones, "People 4 people · 1 done").
 */
export function SectionHeader({
  title,
  count,
  action,
  folded = false,
  onFoldedChange,
}: SectionHeaderProps) {
  const name = (
    <Text style={styles.title} numberOfLines={1}>
      {title}
    </Text>
  );
  return (
    <View style={styles.header}>
      {onFoldedChange ? (
        // A fold is a button that says whether it is open; the section's
        // name is still its label, so it is read as the heading's words.
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityState={{ expanded: !folded }}
          hitSlop={touchReach(FOLD_LINE)}
          onPress={() => onFoldedChange(!folded)}
          style={styles.fold}
        >
          {name}
          <Symbol
            name={folded ? "open" : "expand"}
            size="small"
            tint={color.textMuted}
          />
        </Pressable>
      ) : (
        <View accessibilityRole="header" style={styles.fold}>
          {name}
        </View>
      )}
      {count === undefined ? null : (
        <Text style={styles.count} numberOfLines={1}>
          {count}
        </Text>
      )}
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

type LinkButtonProps = {
  label: string;
  onPress: () => void;
  /** The type role of the line it sits in. */
  size?: "label" | "meta";
  /**
   * There is nothing for it to do right now ("Mark all read" with nothing
   * unread): it stays where it is, greyed, and a press does nothing.
   */
  disabled?: boolean;
};

/**
 * The quiet worded action a section header, a sheet or an empty line
 * carries: a link in the chapter's colour, which is what the colour is for
 * (principle 25).
 */
export function LinkButton({
  label,
  onPress,
  size: role = "label",
  disabled = false,
}: LinkButtonProps) {
  const accent = useAccent();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      hitSlop={touchReach(
        (role === "label" ? styles.link : styles.linkMeta).lineHeight ?? 0,
      )}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.linkPressed}
    >
      <Text
        style={[
          role === "label" ? styles.link : styles.linkMeta,
          { color: disabled ? color.textOff : accent.text },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** The fold's drawn height: its title's one line. */
const FOLD_LINE = text("label").lineHeight ?? 0;

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    minHeight: space[7],
    paddingHorizontal: size.screenInset,
  },
  fold: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    flexShrink: 1,
  },
  title: { ...text("label", "semibold"), color: color.textMuted },
  count: { ...text("label"), color: color.textFaint, flexShrink: 1 },
  action: { marginLeft: "auto" },
  link: { ...text("label", "semibold") },
  linkMeta: { ...text("meta", "semibold") },
  linkPressed: { opacity: opacity.pressed },
});
