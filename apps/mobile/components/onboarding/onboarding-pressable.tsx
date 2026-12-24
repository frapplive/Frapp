import {
  Platform,
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { tint, useFrappTheme } from "@/lib/theme";

/**
 * How the update-required gate's gold button answers a press.
 *
 * Android draws a ripple in `rippleColor` (by default the neutral ripple
 * `ListRow` draws), kept inside the control's rounded corners by `overflow:
 * "hidden"`. iOS has no ripple, so the control takes `heldStyle` while it is
 * held: by default the fill dims to the sheet primary's held 0.85
 * (`components/sheet-scaffold.tsx`), and a control on a surface ladder lifts a
 * rung instead. Disabled, it shows no press at all and takes `disabledStyle`,
 * by default a 0.55 dim, so a member waiting on a slow request doesn't take it
 * for a frozen screen.
 *
 * Only the press is owned here. The caller keeps its own fill, ink, layout and
 * accessibility props, which pass through to the `Pressable`.
 */
export function OnboardingPressable({
  rippleColor,
  heldStyle,
  disabledStyle,
  disabled = false,
  style,
  ...props
}: Omit<PressableProps, "style" | "android_ripple" | "disabled"> & {
  rippleColor?: string;
  heldStyle?: StyleProp<ViewStyle>;
  disabledStyle?: StyleProp<ViewStyle>;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { tokens } = useFrappTheme();
  const ripple = rippleColor ?? tint(tokens.color.text.foreground, 0.12);
  return (
    <Pressable
      {...props}
      disabled={disabled}
      android_ripple={disabled ? undefined : { color: ripple }}
      style={({ pressed }) => [
        styles.clip,
        style,
        disabled ? (disabledStyle ?? styles.disabled) : null,
        pressed && !disabled && Platform.OS !== "android"
          ? (heldStyle ?? styles.held)
          : null,
      ]}
    />
  );
}

// No token holds these: the sheet primary uses the same values.
const styles = StyleSheet.create({
  clip: {
    overflow: "hidden",
  },
  disabled: {
    opacity: 0.55,
  },
  held: {
    opacity: 0.85,
  },
});
