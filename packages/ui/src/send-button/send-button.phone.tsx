import { Pressable, View } from "react-native";
import { chapterLook, colorsOf } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { useSettledPress } from "../settled-press/settled-press.phone";
import { Symbol } from "../symbol/symbol.phone";
import { sendButtonLook } from "./send-button.look";
import { type SendButtonProps, sendSymbol } from "./send-button.model";

const useLook = chapterLook(sendButtonLook);

/**
 * Send. While it can't, it is grey and still takes a press, so its owner can
 * say why.
 *
 * What it sends is what the box holds once the keyboard has finished with it,
 * the correction an iPhone makes at the tap included (`useSettledPress`).
 */
export function SendButton({
  label,
  track = label,
  ready = true,
  why = null,
  glyph = "send",
  inert = false,
  onPress,
  onLongPress,
  longPressLabel,
  testID,
}: SendButtonProps & {
  /**
   * Grey with nothing to say, because the reason is already showing or
   * something is on its way: a press does nothing.
   */
  inert?: boolean;
  onPress: () => void;
  /**
   * A press and hold, where Send holds more, named `longPressLabel` for a
   * screen reader, which offers it as an action.
   */
  onLongPress?: () => void;
  longPressLabel?: string;
  testID?: string;
}) {
  const ui = useLook();
  const press = useSettledPress(onPress);
  const symbol = sendSymbol(glyph);
  const at = (pressed: boolean) =>
    ui("frame", {
      by: "touch",
      held: ready ? undefined : "off",
      press: ready && pressed ? "accent" : undefined,
    });
  return (
    <Pressable
      {...pressTag(track, ready ? undefined : "greyed")}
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
      testID={testID ?? at(false).testID}
      style={({ pressed }) => at(pressed).style}
    >
      {symbol ? (
        <Symbol name={symbol} tint={colorsOf(at(false)).color} />
      ) : (
        <View {...ui("stop", { by: "touch" })} />
      )}
    </Pressable>
  );
}
