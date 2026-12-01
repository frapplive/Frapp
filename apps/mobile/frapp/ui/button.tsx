import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { commitHaptic } from "@/lib/haptics";
import { color, elevation, opacity, radius, size, space, text } from "../theme";
import { Glass } from "./glass";
import { Symbol, type SymbolName } from "./symbol";

/** How long a greyed button's reason stays up after a press. */
const REASON_MILLISECONDS = 2400;

type ButtonProps = {
  /** The words: a verb and its thing ("Mark done", "New event"). */
  label: string;
  onPress: () => void;
  /**
   * `main` is the screen's one main action, white. `quiet` is everything
   * beside it. `danger` is a destructive commit, filled. `quietDanger` is a
   * destructive answer beside a safe one, outlined like `quiet` with its
   * words in the destructive tone (Discard, R9bPhones).
   */
  kind?: "main" | "quiet" | "danger" | "quietDanger";
  size?: "regular" | "small";
  symbol?: SymbolName;
  /**
   * Why the action can't be done yet ("Add the link first"). The button is
   * greyed and stays pressable: a press says the reason instead of acting
   * (principle 13). `null` or absent: it can be done.
   */
  unmet?: string | null;
  /** A request is in flight: dimmed in place, and a press does nothing. */
  pending?: boolean;
};

/**
 * A button, sized to its words, never stretched (principle 12). A press on
 * the main action is a commit, and is felt.
 */
export function Button({
  label,
  onPress,
  kind = "quiet",
  size: step = "regular",
  symbol,
  unmet = null,
  pending = false,
}: ButtonProps) {
  const [saying, setSaying] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const greyed = unmet !== null;
  const ink =
    kind === "quiet"
      ? color.text
      : kind === "quietDanger"
        ? color.bad
        : color.onMainButton;

  const press = () => {
    if (pending) return;
    if (unmet !== null) {
      setSaying(true);
      AccessibilityInfo.announceForAccessibility(unmet);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setSaying(false), REASON_MILLISECONDS);
      return;
    }
    if (kind === "main") commitHaptic();
    onPress();
  };

  return (
    <View style={styles.wrap}>
      {saying && unmet !== null ? (
        <View style={styles.reason} accessibilityLiveRegion="polite">
          <Text style={styles.reasonText} numberOfLines={2}>
            {unmet}
          </Text>
        </View>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={unmet ?? undefined}
        accessibilityState={{ disabled: greyed || pending, busy: pending }}
        onPress={press}
        style={({ pressed }) => [
          styles.button,
          step === "small" && styles.small,
          kind === "main" && styles.main,
          kind === "danger" && styles.danger,
          (kind === "quiet" || kind === "quietDanger") && styles.quiet,
          pressed && !greyed && !pending && styles.pressed,
          (greyed || pending) && styles.greyed,
        ]}
      >
        {symbol ? <Symbol name={symbol} size="small" tint={ink} /> : null}
        <Text
          style={[
            step === "small" ? styles.labelSmall : styles.label,
            { color: ink },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
      </Pressable>
    </View>
  );
}

type IconButtonProps = {
  symbol: SymbolName;
  /** What it does, for a screen reader: "Back to Calendar", "More for this event". */
  label: string;
  /** Takes the press, so a More button can open its menu where it was pressed. */
  onPress: (event: GestureResponderEvent) => void;
  /**
   * `glass` floats over content: a header's back, close and More, the tab
   * bar's plus. `plain` sits on a pane or inside a bar.
   */
  surface?: "glass" | "plain";
  /** Its menu or panel is open. */
  held?: boolean;
  /** The tab bar's plus is the size of the bar it sits beside. */
  size?: "regular" | "bar";
};

/** A round button that is only a symbol everyone reads the same (principle 18). */
export function IconButton({
  symbol,
  label,
  onPress,
  surface = "plain",
  held = false,
  size: step = "regular",
}: IconButtonProps) {
  const shape = step === "bar" ? styles.iconBar : styles.icon;
  const face = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: held || undefined }}
      onPress={onPress}
      style={({ pressed }) => [
        shape,
        styles.iconCentre,
        (pressed || held) && styles.iconHeld,
      ]}
    >
      <Symbol name={symbol} size={step === "bar" ? "large" : "regular"} />
    </Pressable>
  );
  return surface === "glass" ? <Glass style={shape}>{face}</Glass> : face;
}

const styles = StyleSheet.create({
  wrap: { flexShrink: 0 },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[1.5],
    height: size.controlLarge,
    paddingHorizontal: space[5],
    borderRadius: radius.full,
  },
  small: { height: size.control, paddingHorizontal: space[3.5] },
  main: { backgroundColor: color.mainButton },
  danger: { backgroundColor: color.bad },
  quiet: { borderWidth: 1, borderColor: color.controlEdge },
  pressed: { opacity: opacity.pressed },
  greyed: { opacity: opacity.disabled },
  label: { ...text("body", "bold") },
  labelSmall: { ...text("label", "bold") },
  reason: {
    position: "absolute",
    right: 0,
    bottom: "100%",
    marginBottom: space[2],
    maxWidth: size.menu,
    paddingVertical: space[2],
    paddingHorizontal: space[3],
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.float,
    ...elevation("bar"),
  },
  reasonText: { ...text("label", "semibold"), color: color.text },
  icon: { width: size.touch, height: size.touch, borderRadius: radius.full },
  iconBar: {
    width: size.floatingBar,
    height: size.floatingBar,
    borderRadius: radius.full,
  },
  iconCentre: { alignItems: "center", justifyContent: "center" },
  iconHeld: { backgroundColor: color.fillActive },
});
