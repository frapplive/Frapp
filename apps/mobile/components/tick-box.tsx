import { StyleSheet, View } from "react-native";
import { SignetTokens } from "@repo/theme/signet";
import { CheckGlyph } from "@/components/tasks/task-glyphs";
import { useChapterBranding } from "@/lib/chapter-branding";
import { useFrappTheme } from "@/lib/theme";

/** The tick box's side, which a row indents its nested lines by. */
export const TICK_BOX_SIZE = 20;

/**
 * The drawn tick of a checkbox row, the phone's one look for it: a 20pt box
 * in the chapter's accent when on, a dash when partly on (a role some of
 * whose members are in). Decoration only: the row around it carries the
 * `checkbox` role and its state. Used by the "Who" picker and the event
 * roster's roll call.
 */
export function TickBox({
  tick,
  disabled = false,
}: {
  tick: "all" | "some" | "none";
  disabled?: boolean;
}) {
  const { tokens } = useFrappTheme();
  const brand = useChapterBranding();
  const styles = createStyles(tokens);
  return (
    <View
      style={[
        styles.box,
        tick !== "none"
          ? { backgroundColor: brand.accent, borderColor: brand.accent }
          : null,
        disabled ? styles.disabled : null,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {tick === "all" ? (
        <CheckGlyph color={brand.accentOnPrimary} size={13} />
      ) : tick === "some" ? (
        <View
          style={[styles.dash, { backgroundColor: brand.accentOnPrimary }]}
        />
      ) : null}
    </View>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    box: {
      width: TICK_BOX_SIZE,
      height: TICK_BOX_SIZE,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: tokens.color.border.input,
      alignItems: "center",
      justifyContent: "center",
    },
    disabled: {
      opacity: 0.4,
    },
    dash: {
      width: 10,
      height: 2,
      borderRadius: 1,
    },
  });
}
