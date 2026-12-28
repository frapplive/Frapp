import {
  Pressable,
  type PressableProps,
  StyleSheet,
  type View,
} from "react-native";
import type { Ref } from "react";
import { phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { useGuardedBySwipe } from "../swipe-claim/swipe-claim.phone";
import { cardPressLook } from "./card-press.look";
import type { CardPressProps } from "./card-press.model";

const ui = phoneLook(cardPressLook);

/** A press on all of a card. */
export function CardPress({
  track,
  label,
  corners,
  ring,
  fills = false,
  held = false,
  onPress,
  ...rest
}: Omit<CardPressProps, "lights"> & {
  /** Its menu is open over it: it stays as it was pressed. */
  held?: boolean;
  ref?: Ref<View>;
} & Omit<PressableProps, "style" | "children" | "accessibilityLabel">) {
  const press = useGuardedBySwipe(onPress) ?? undefined;
  const at = (down: boolean) =>
    ui("frame", { corners, ring, press: down ? "down" : undefined });
  return (
    <Pressable
      accessibilityRole="button"
      {...(track ? pressTag(track) : undefined)}
      testID={at(false).testID}
      {...rest}
      onPress={press}
      accessibilityLabel={label}
      style={({ pressed }) => [
        at((pressed && Boolean(press)) || held).style,
        fills && styles.fills,
      ]}
    />
  );
}

const styles = StyleSheet.create({ fills: { flexGrow: 1 } });
