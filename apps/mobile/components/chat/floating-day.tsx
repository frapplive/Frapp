import { useMemo, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { SignetTokens } from "@repo/theme/signet";
import { typeRole, useFrappTheme } from "@/lib/theme";

const HEIGHT = 26;

/**
 * The day of the messages at the top of the screen, floating centred over the
 * thread once that day's divider has scrolled away (#6325), as iMessage's and
 * WhatsApp's date pill and Slack's pinned day do. The label is the divider's
 * own (`dayDividerLabel`, through `floatingDayLabel`). Web's is
 * `components/chat/floating-day.tsx`.
 *
 * The floating control's neutral recipe, as the New messages pill's: elevated
 * `--popover` with a hairline, the divider's caption in `--muted-foreground`.
 * A label, not a control: touches pass through it, and a screen reader skips
 * it, reading the day divider instead.
 */
export function FloatingDay({ label }: { label: string }) {
  const { tokens } = useFrappTheme();
  const styles = useMemo(() => createStyles(tokens), [tokens]);
  return (
    <View
      testID="floating-day"
      style={styles.chip}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/**
 * What floats over the top of the thread, stacked: the day, then the New
 * messages pill under it, so the two never sit on each other. It reserves no
 * height, and touches reach the thread everywhere but on the pill.
 */
export function ThreadTopFloat({ children }: { children: ReactNode }) {
  const { tokens } = useFrappTheme();
  const styles = useMemo(() => createStyles(tokens), [tokens]);
  return (
    <View style={styles.float} pointerEvents="box-none">
      {children}
    </View>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    float: {
      position: "absolute",
      top: tokens.spacing.sm,
      left: 0,
      right: 0,
      alignItems: "center",
      gap: tokens.spacing.sm,
    },
    chip: {
      height: HEIGHT,
      justifyContent: "center",
      paddingHorizontal: tokens.spacing.md,
      borderRadius: HEIGHT / 2,
      borderWidth: 1,
      borderColor: tokens.color.border.hairline,
      backgroundColor: tokens.color.surface.popover,
    },
    label: {
      ...typeRole({
        ...tokens.typography.role.caption,
        weight: tokens.typography.weight.semibold,
      }),
      color: tokens.color.text.mutedForeground,
    },
  });
}
