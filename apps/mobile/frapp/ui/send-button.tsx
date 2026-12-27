import { Pressable, StyleSheet, View } from "react-native";
import { useSettledPress } from "@/lib/use-settled-press";
import { color, composerAnatomy, radius, size } from "@repo/theme/phone";
import { pressTag } from "@repo/ui/phone/press-name";
import { useAccent } from "@repo/ui/phone/around";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * Send, one shape wherever the phone draws it: the bar's own button, round
 * and in the chapter's colour, grey while it can't send (#9140). Its glyphs
 * are the composer's anatomy (`composerAnatomy` in `@repo/theme/tokens`),
 * web's too: an up arrow, a check while it saves an edit, and a square while
 * what was sent can be stopped.
 *
 * A grey Send still takes a press, so its owner can say why;
 * `inert` is for one with nothing to say, because the reason is
 * already showing or something is on its way.
 *
 * What it sends is what the box holds once the keyboard has finished with
 * it, the correction an iPhone makes at the tap included (`useSettledPress`).
 */
export function SendButton({
  label,
  track,
  ready,
  why,
  glyph,
  inert = false,
  onPress,
  onLongPress,
  longPressLabel,
  testID = "send-button",
}: {
  label: string;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
  ready: boolean;
  /** Why it is grey, read with it; null when it isn't. */
  why: string | null;
  /** `stop` ends what the last one started, in Send's place. */
  glyph: "send" | "save" | "stop";
  /** Grey with nothing to say: a press does nothing. */
  inert?: boolean;
  onPress: () => void;
  /**
   * A press and hold, where Send holds more (the composer's Send later,
   * R15Messages: "Press and hold the arrow"), named `longPressLabel` for a
   * screen reader, which offers it as an action.
   */
  onLongPress?: () => void;
  longPressLabel?: string;
  testID?: string;
}) {
  const accent = useAccent();
  const press = useSettledPress(onPress);
  return (
    <Pressable
      {...pressTag(track ?? label, ready ? undefined : "greyed")}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={why ?? undefined}
      accessibilityState={{ disabled: !ready }}
      // Only an inert Send sets `disabled`: React Native's Pressable writes
      // it over `accessibilityState.disabled`, so a grey Send that still
      // takes a press would otherwise be read as enabled.
      disabled={inert || undefined}
      onPress={press}
      onLongPress={onLongPress}
      accessibilityActions={
        onLongPress && longPressLabel
          ? [{ name: "longpress", label: longPressLabel }]
          : undefined
      }
      onAccessibilityAction={
        onLongPress
          ? (event) => {
              if (event.nativeEvent.actionName === "longpress") onLongPress();
            }
          : undefined
      }
      testID={testID}
      style={({ pressed }) => [
        styles.send,
        ready
          ? { backgroundColor: pressed ? accent.hover : accent.primary }
          : styles.grey,
      ]}
    >
      {glyph === "stop" ? (
        <View style={[styles.stop, { backgroundColor: accent.onPrimary }]} />
      ) : (
        <Symbol
          name={composerAnatomy.glyph[glyph]}
          tint={ready ? accent.onPrimary : color.textFaint}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  send: {
    width: size.barControl,
    height: size.barControl,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  stop: {
    width: composerAnatomy.stopMark,
    height: composerAnatomy.stopMark,
    borderRadius: radius.bar,
  },
  grey: { backgroundColor: color.fillControl },
});
