import { useState } from "react";
import {
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { commitHaptic } from "../haptics/haptics.phone";
import { useFade, useMove } from "../motion/motion.phone";
import { Unseen } from "../bar/bar-words.phone";
import { useHoverWord } from "../hover-word/hover-word.phone";
import { pressState, pressTag } from "../press-name/press-name.phone";
import { useAccent } from "../around/around.phone";
import {
  BAR_EDGE,
  BAR_WORD_LEAST,
  BAR_WORD_MAX_SCALE,
} from "../stands-on/stands-on.phone";
import { Symbol, type SymbolName } from "../symbol/symbol.phone";

/** The one thing most visits to a screen come to do, or a form's commit. */
export type BarMain = {
  label: string;
  /** Always given on a tab's own screen, whose folded bar draws it alone. */
  symbol?: SymbolName;
  onPress: (event: GestureResponderEvent) => void;
  /** Its recorded name when the label is built at runtime (`press-name`). */
  track?: string;
  /** Why it can't be done yet; the button is greyed and a press says so. */
  unmet?: string | null;
  /** A request is in flight: greyed in place, and a press does nothing. */
  pending?: boolean;
};

/**
 * The bar's own button, as wide as its words, down to its symbol alone when
 * the bar folds. It stays mounted from screen to screen, so one screen's
 * button grows or shrinks into the next one's.
 */
export function MainButton({
  main,
  fold: folds,
  most,
  room = Infinity,
}: {
  main: BarMain | null;
  fold: boolean;
  /** The widest it gets. */
  most: number;
  /** What a fact beside it leaves: it gives way before the fact is cut. */
  room?: number;
}) {
  const [words, setWords] = useState<{ of: string; width: number } | null>(
    null,
  );
  const lead = main?.symbol ? MAIN_LEAD + size.icon + space[2] : space[5];
  const tail = main?.symbol ? space[4] : space[5];
  const measured = main !== null && words?.of === main.label;
  const natural = measured
    ? Math.min(lead + words.width + tail, most > 0 ? most : Infinity)
    : null;
  // With no button there is nothing to fold to a symbol, and no room to keep.
  const folded =
    main !== null &&
    (folds || Boolean(main.symbol && natural !== null && natural > room));
  const fold = useMove(folded ? 1 : 0);
  const wordsShow = useFade(folded ? 0 : 1);
  // Until its words are measured it is as wide as the last one was, and the
  // first is as wide as its words lay out: a button never grows from nothing.
  const [last, setLast] = useState(0);
  const target = main ? (natural ?? last) : 0;
  if (target !== last) setLast(target);
  const width = useMove(target, false);
  const frame = useAnimatedStyle(() =>
    target === 0 && main
      ? {}
      : {
          width: width.get() + (size.barControl - width.get()) * fold.get(),
          // Gone, it takes its gap with it.
          marginLeft: main ? 0 : -BAR_EDGE,
        },
  );
  return (
    <Animated.View
      style={[styles.frame, frame]}
      pointerEvents={main ? "auto" : "none"}
    >
      {main ? (
        <Pressed main={main} wordsShow={wordsShow} lead={lead}>
          {(width) => setWords({ of: main.label, width })}
        </Pressed>
      ) : null}
    </Animated.View>
  );
}

function Pressed({
  main,
  wordsShow,
  lead,
  children: onWords,
}: {
  main: BarMain;
  wordsShow: SharedValue<number>;
  /** Before its symbol, or its words when it has none. */
  lead: number;
  children: (width: number) => void;
}) {
  const accent = useAccent();
  const { anchor, show: say, node: reason } = useHoverWord();
  const fade = useAnimatedStyle(() => ({ opacity: wordsShow.get() }));
  const unmet = main.unmet ?? null;
  const pending = main.pending ?? false;
  const held = unmet !== null || pending;
  const ink = held ? color.textFaint : accent.onPrimary;
  return (
    <View ref={anchor} collapsable={false}>
      <Pressable
        {...pressTag(
          main.track ?? main.label,
          pressState(unmet !== null, pending),
        )}
        accessibilityRole="button"
        accessibilityLabel={main.label}
        accessibilityHint={unmet ?? undefined}
        accessibilityState={{ disabled: held, busy: pending }}
        onPress={(event) => {
          if (pending) return;
          if (unmet !== null) {
            say(unmet);
            return;
          }
          commitHaptic();
          main.onPress(event);
        }}
        style={({ pressed }) => [
          styles.main,
          { paddingLeft: main.symbol ? MAIN_LEAD : lead },
          held
            ? styles.held
            : { backgroundColor: pressed ? accent.hover : accent.primary },
        ]}
      >
        {main.symbol ? <Symbol name={main.symbol} tint={ink} /> : null}
        <Animated.View style={[styles.words, fade]}>
          <Text
            numberOfLines={1}
            // On the narrowest phone, at the largest text the bar takes, the
            // button is a little narrower than its words.
            adjustsFontSizeToFit
            minimumFontScale={BAR_WORD_LEAST}
            maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
            style={[styles.word, { color: ink }]}
          >
            {main.label}
          </Text>
        </Animated.View>
      </Pressable>
      <Unseen>
        <Text
          accessible={false}
          maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
          style={[styles.word, styles.measured]}
          onLayout={(event) =>
            onWords(Math.ceil(event.nativeEvent.layout.width))
          }
        >
          {main.label}
        </Text>
      </Unseen>
      {unmet === null ? null : reason}
    </View>
  );
}

/** Before the button's symbol: what centres it alone in a round button. */
const MAIN_LEAD = (size.barControl - size.icon) / 2;

const styles = StyleSheet.create({
  frame: {
    height: size.barControl,
    overflow: "hidden",
    borderRadius: radius.full,
  },
  main: {
    height: size.barControl,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    borderRadius: radius.full,
  },
  held: { backgroundColor: color.fillControl },
  words: { flex: 1 },
  word: { ...text("body", "semibold") },
  measured: { alignSelf: "flex-start" },
});
