import { space, text } from "@repo/theme/phone";
import { Pressable, Text, View } from "react-native";
import { IconButton } from "../icon-button/icon-button.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { messageLineLook } from "./message-line.look";
import type { MessageLineAction, MessageLineProps } from "./message-line.model";

const ui = phoneLook(messageLineLook);

/**
 * A touch answers across 44, and sideways half the gap between two words, so
 * neither takes the other's press.
 */
const REACH = touchReach(text("meta").lineHeight ?? 0, {
  sideways: space[1.5],
});

/** One line under a message: what it says, and what can be done about it. */
export function MessageLine({
  symbol,
  symbolInk,
  ink,
  says,
  spoken,
  actions = [],
  dismiss,
  own = false,
}: MessageLineProps) {
  const said = ui("said", { symbol: symbolInk });
  return (
    <View {...ui("row", { side: own ? "own" : undefined })}>
      {symbol || says ? (
        <View {...said}>
          {symbol ? (
            <Symbol name={symbol} size="small" tint={colorsOf(said).color} />
          ) : null}
          {says ? (
            <Text
              {...ui("words", { ink })}
              accessibilityLabel={spoken ? `${says}. ${spoken}` : undefined}
            >
              {says}
            </Text>
          ) : null}
        </View>
      ) : null}
      {actions.map((action) => (
        <LineAction key={action.label} {...action} />
      ))}
      {dismiss ? (
        <IconButton
          size="small"
          symbol="close"
          label={dismiss.label}
          onPress={dismiss.onPress}
        />
      ) : null}
    </View>
  );
}

/** The few words that do something about a line, as one press. */
export function LineAction({
  label,
  track = label,
  danger = false,
  pending = false,
  opens = false,
  onPress,
}: MessageLineAction) {
  const at = (pressed: boolean) =>
    ui("action", {
      tone: danger ? "danger" : undefined,
      off: pending ? "yes" : undefined,
      press: pressed && !pending ? "down" : undefined,
    });
  const rest = at(false);
  const words = ui("label");
  return (
    <Pressable
      {...pressTag(track, pending ? "busy" : undefined)}
      testID={rest.testID}
      accessibilityRole={opens ? "link" : "button"}
      accessibilityLabel={label}
      accessibilityState={{ disabled: pending, busy: pending }}
      hitSlop={REACH}
      onPress={pending ? undefined : onPress}
      style={({ pressed }) => at(pressed).style}
    >
      <Text {...words} style={[words.style, { color: colorsOf(rest).color }]}>
        {label}
      </Text>
    </Pressable>
  );
}
