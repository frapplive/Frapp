import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { SignetTokens } from "@repo/theme/signet";
import { tint, typeRole, useFrappTheme } from "@/lib/theme";
import { OnboardingPressable } from "./onboarding-pressable";

/** The widest the button grows on a tablet. */
export const ONBOARDING_COLUMN_WIDTH = 400;

/**
 * The one button of the update-required gate
 * (`components/client-policy-gate.tsx`), drawn over the whole app, chapter or
 * none. It is house gold because the gate is the product speaking, not a
 * chapter (`spec/behavior/branding.md` § Brand Boundaries): it is asked before
 * sign-in and drawn outside every chapter's context, so no one chapter's color
 * is the gate's.
 *
 * `icon` draws a glyph before the label, in the label's ink, for a button
 * whose verb has a mark people know: setup's `Share invite` draws the
 * platform's share mark. It is a render function so the glyph takes the
 * button's own ink rather than restating it.
 *
 * `busy` swaps the label for a spinner. A disabled button dims, so a member
 * waiting on a slow request doesn't take it for a frozen screen.
 *
 * A press shows through `OnboardingPressable`: on Android a ripple darkened
 * toward gold's own ink (pressed is the fill plus a dark overlay), and on iOS
 * the fill dims while it is held.
 */
export function OnboardingPrimaryButton({
  label,
  onPress,
  disabled = false,
  busy = false,
  icon,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  icon?: (color: string) => ReactNode;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  return (
    <OnboardingPressable
      accessibilityRole="button"
      accessibilityLabel={busy ? label : undefined}
      accessibilityState={{ disabled, busy }}
      disabled={disabled}
      onPress={onPress}
      rippleColor={styles.ripple.color}
      style={styles.button}
    >
      {busy ? (
        <ActivityIndicator color={tokens.color.gold.onHouse} />
      ) : icon ? (
        <View style={styles.row}>
          {icon(tokens.color.gold.onHouse)}
          <Text style={styles.label} numberOfLines={1}>
            {label}
          </Text>
        </View>
      ) : (
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
      )}
    </OnboardingPressable>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    button: {
      width: "100%",
      maxWidth: ONBOARDING_COLUMN_WIDTH,
      alignSelf: "center",
      borderRadius: tokens.radius.control,
      backgroundColor: tokens.color.gold.house,
      // The Primary step (foundations.md §9): a full-width button that ends
      // a flow step, the same 48 as the sheet CTAs.
      minHeight: tokens.touch.buttonLarge,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: tokens.spacing.md,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
    },
    label: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.gold.onHouse,
    },
    // Not a style a view takes: the ripple's color, kept in the factory so
    // it derives from a token like everything else here.
    ripple: {
      color: tint(tokens.color.gold.onHouse, 0.16),
    },
  });
}
