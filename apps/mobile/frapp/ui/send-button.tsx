import { Pressable, StyleSheet } from "react-native";
import { useSettledPress } from "@/lib/use-settled-press";
import { color, composerAnatomy, sendCorner } from "@repo/theme/phone";
import { pressTag } from "./press-name";
import { Symbol } from "./symbol";
import { touchReach } from "./touch";

const SIDE = composerAnatomy.control;
/** Send is drawn a control across and answers a touch across 44. */
const SEND_REACH = touchReach(SIDE, { width: SIDE });
const FILL = composerAnatomy.send;

/**
 * Send, in the composer and in Ask's field: one shape wherever the phone
 * draws it, as web's `ui/send-button.tsx` is on web (#7626). Its size,
 * fills and glyphs are the composer's anatomy (`composerAnatomy` in
 * `@repo/theme/tokens`), so the two apps' Send can't differ: the main
 * button while ready, grey while not (Paul, 2026-11-28), an up arrow, and a
 * check while it saves an edit. Its corner is concentric with the box it
 * sits flush in (`sendCorner`, #7599).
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
  /** Its recorded name when the label is built at runtime (`press-name.ts`). */
  track?: string;
  ready: boolean;
  /** Why it is grey, read with it; null when it isn't. */
  why: string | null;
  glyph: "send" | "save";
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
  /** Dictation's Done, drawn as Send in its place (#7628), names itself. */
  testID?: string;
}) {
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
      hitSlop={SEND_REACH}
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
        {
          backgroundColor: !ready
            ? color[FILL.fillOff]
            : pressed
              ? color[FILL.fillPressed]
              : color[FILL.fill],
        },
      ]}
    >
      <Symbol
        name={composerAnatomy.glyph[glyph]}
        size="small"
        tint={ready ? color[FILL.on] : color[FILL.onOff]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  send: {
    width: SIDE,
    height: SIDE,
    borderRadius: sendCorner(SIDE),
    alignItems: "center",
    justifyContent: "center",
  },
});
