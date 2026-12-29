import { radius, size } from "@repo/theme/phone";
import {
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
} from "react-native";
import { Glass } from "../glass/glass.phone";
import { chapterLook, colorsOf } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { useOnPlate } from "../stands-on/stands-on";
import { useGuardedBySwipe } from "../swipe-claim/swipe-claim.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { iconButtonLook } from "./icon-button.look";
import {
  iconButtonPicks,
  type IconButtonProps as Said,
  type IconButtonSize,
  standsOn,
} from "./icon-button.model";

const useLook = chapterLook(iconButtonLook);

const SMALL_REACH = touchReach(size.controlSmall, { width: size.controlSmall });

export type IconButtonProps = Said & {
  /** Takes the press, so a More button can open its menu where it was pressed. */
  onPress: (event: GestureResponderEvent) => void;
  /** What follows the press, where the label alone doesn't say. */
  hint?: string;
  size?: Exclude<IconButtonSize, "base">;
  /** Whether what it opens is open; left out where it opens nothing. */
  held?: boolean;
  /**
   * What it started is still running (a photo's save): it looks held, says
   * it is busy, and takes no second press.
   */
  busy?: boolean;
  /**
   * There is nothing for it to do right now (next week, on this one): it
   * stays where it is, greyed, and a press does nothing.
   */
  disabled?: boolean;
};

export function IconButton({
  symbol,
  given,
  children,
  label,
  hint,
  track,
  onPress,
  surface: said,
  tone,
  held,
  busy = false,
  disabled = false,
  size: step = "large",
}: IconButtonProps) {
  const ui = useLook();
  const side = useOnPlate();
  const surface = said ?? standsOn(side);
  const guarded = useGuardedBySwipe(onPress) ?? undefined;
  const { rest, live } = iconButtonPicks({ surface, tone }, { off: disabled });
  const at = (pressed: boolean) =>
    ui("frame", {
      ...rest,
      size: step,
      press: pressed ? live.press : undefined,
      open: held || busy ? live.open : undefined,
    });
  const button = (
    <Pressable
      {...pressTag(track ?? label)}
      testID={at(false).testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{
        expanded: held,
        busy: busy || undefined,
        disabled: disabled || undefined,
      }}
      disabled={disabled}
      hitSlop={step === "small" ? SMALL_REACH : undefined}
      onPress={busy ? undefined : guarded}
      style={({ pressed }) => at(pressed).style}
    >
      {symbol ? (
        <Symbol name={symbol} filled={given} tint={colorsOf(at(false)).color} />
      ) : null}
      {children}
    </Pressable>
  );
  return surface === "glass" ? (
    <Glass style={step === "small" ? styles.small : styles.large}>
      {button}
    </Glass>
  ) : (
    button
  );
}

const styles = StyleSheet.create({
  large: {
    width: size.controlLarge,
    height: size.controlLarge,
    borderRadius: radius.button,
  },
  small: {
    width: size.controlSmall,
    height: size.controlSmall,
    borderRadius: radius.button,
  },
});
