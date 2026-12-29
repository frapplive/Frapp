import { commitHaptic } from "../haptics/haptics.phone";
import { size, space } from "@repo/theme/phone";
import {
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { BrandMark } from "../brand-mark/brand-mark.phone";
import { holdHoverWord, useHoverWord } from "../hover-word/hover-word.phone";
import { chapterLook, colorsOf } from "../look/phone";
import { pressState, pressTag } from "../press-name/press-name.phone";
import {
  BAR_EDGE,
  BAR_WORD_MAX_SCALE,
  useOnBar,
  useOnHouse,
} from "../stands-on/stands-on.phone";
import { useGuardedBySwipe } from "../swipe-claim/swipe-claim.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { buttonLook } from "./button.look";
import {
  buttonPicks,
  type ButtonProps as Said,
  type ButtonSize,
  isCommit,
} from "./button.model";

const useLook = chapterLook(buttonLook);

/** A small button is drawn 32 and answers a touch across 44. */
const SMALL_REACH = touchReach(size.controlSmall);

export type ButtonProps = Said & {
  /** The press, where it landed: a button that opens a menu opens it there. */
  onPress: (event: GestureResponderEvent) => void;
  size?: Exclude<ButtonSize, "base">;
  /** With `opensMenu`: its menu is open. */
  menuOpen?: boolean;
  /** What it folds open under it is open. Leave it out for any other press. */
  unfolded?: boolean;
};

/** A button's own height as the least it takes. */
const grown = (style: ReturnType<ReturnType<typeof useLook>>["style"]) => ({
  height: "auto" as const,
  minHeight: StyleSheet.flatten(style).height,
  paddingVertical: space[1],
});

export function Button({ size: step = "large", ...props }: ButtonProps) {
  const {
    label,
    says,
    onPress,
    variant = "quiet",
    symbol,
    brand,
    count,
    opensMenu = false,
    menuOpen = false,
    unfolded,
    track,
    unmet = null,
    pending = false,
    wide = false,
    picked,
  } = props;
  const ui = useLook();
  const onHouse = useOnHouse();
  const bar = useOnBar();
  // At a larger system text size the words may take a second line, so the
  // button grows with them. The bar's row is one height, and keeps its cap.
  const grows = useWindowDimensions().fontScale > 1 && !bar;
  // Taken apart here: lint reads the whole object as a ref once one part of
  // it is handed to `ref`.
  const { anchor, show: say, node: reason } = useHoverWord();
  holdHoverWord(unmet);
  const { held, rest, live } = buttonPicks(props, {
    onHouse,
    inBar: bar !== null,
  });
  const at = (pressed: boolean) =>
    ui("frame", {
      ...rest,
      size: step,
      bar: bar ? "own" : undefined,
      press: pressed ? live.press : undefined,
      open: menuOpen || unfolded ? live.open : undefined,
    });
  const { color: ink } = colorsOf(at(false));
  const words = ui("label", { size: step });

  const press = (event: GestureResponderEvent) => {
    if (pending) return;
    if (unmet !== null) {
      say(unmet);
      return;
    }
    if (isCommit(variant)) commitHaptic();
    onPress(event);
  };
  const guarded = useGuardedBySwipe(press) ?? undefined;

  return (
    // The anchor is a plain view so the reason can be placed beside the
    // button wherever it sits; `collapsable` keeps it measurable on Android.
    <View
      ref={anchor}
      collapsable={false}
      style={[
        styles.stands,
        wide && styles.wide,
        bar === "share" && styles.shares,
      ]}
    >
      <Pressable
        {...pressTag(track ?? label, pressState(unmet !== null, pending))}
        testID={at(false).testID}
        accessibilityRole="button"
        accessibilityLabel={says ?? label}
        accessibilityHint={unmet ?? undefined}
        accessibilityState={{
          disabled: held,
          busy: pending,
          selected: picked,
          expanded: opensMenu ? menuOpen : unfolded,
        }}
        hitSlop={step === "small" ? SMALL_REACH : undefined}
        onPress={guarded}
        style={({ pressed }) => [
          at(pressed).style,
          grows && grown(at(pressed).style),
          bar === "own" && variant === "plain" && styles.worded,
        ]}
      >
        {symbol ? <Symbol name={symbol} size="small" tint={ink} /> : null}
        {brand ? <BrandMark name={brand} tint={ink} /> : null}
        <Text
          {...words}
          style={[words.style, { color: ink }]}
          numberOfLines={grows ? 2 : 1}
          adjustsFontSizeToFit={step === "answer"}
          // The bar's row is one height.
          maxFontSizeMultiplier={bar ? BAR_WORD_MAX_SCALE : undefined}
        >
          {label}
        </Text>
        {count === undefined ? null : (
          <Text
            {...ui("count", { size: step })}
            style={[
              ui("count", { size: step }).style,
              styles.figure,
              { color: ink },
            ]}
          >
            {count}
          </Text>
        )}
        {opensMenu ? <Symbol name="expand" size="small" tint={ink} /> : null}
      </Pressable>
      {unmet === null ? null : reason}
    </View>
  );
}

const styles = StyleSheet.create({
  stands: { flexShrink: 0 },
  wide: { alignSelf: "stretch" },
  shares: { flexGrow: 1 },
  // Words alone in the bar are what is seen of it, so they start where the
  // title over them does, past the bar's own margin.
  worded: {
    paddingLeft: space[5] - BAR_EDGE,
    paddingRight: space[5] - BAR_EDGE,
  },
  figure: { fontVariant: ["tabular-nums"] },
});
