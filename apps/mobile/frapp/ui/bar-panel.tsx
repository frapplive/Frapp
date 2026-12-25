import { type ReactNode, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  Easing,
  type ExitAnimationsValues,
  FadeIn,
  ReduceMotion,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SheetRecord, useSheetCloseHow } from "@repo/hooks/sheet-record";
import type { SheetCloseHow } from "@repo/hooks/sheet-record";
import { CONTROL_WORDS } from "@repo/validation";
import {
  color,
  curve,
  entryText,
  lifted,
  motion,
  opacity,
  radius,
  scrollbar,
  size,
  space,
} from "@repo/theme/phone";
import { KeyboardAvoidingArea, useKeyboardRoom } from "@/lib/keyboard";
import { BAR_WORD_MAX_SCALE } from "./bar-words";
import { useFloatingBarBottom } from "./bar-foot";
import { EdgeTaken } from "./edge";
import { ClearButton, entryPaint, onKeyboardButton } from "./field";
import { Layer } from "./layer";
import { pressTag } from "./press-name";
import { useAccent, useUi } from "./provider";
import { Symbol, type SymbolName } from "./symbol";

type BarPanelProps = {
  /** By its X, or left some other way: only the X says they are done with it. */
  onClose: (how: SheetCloseHow) => void;
  /** What it is, for a screen reader and the record of its opening. */
  label: string;
  /** How tall the bar was, which it grows from and goes back to. */
  from: number;
  field: {
    value: string;
    onChange: (value: string) => void;
    placeholder: string;
    symbol?: SymbolName;
    /** With words typed, the X becomes this, and the field can be emptied. */
    send?: { label: string; onPress: () => void } | null;
  };
  children: ReactNode;
};

/**
 * The bar grown open (#9140): what it holds, with its line to type in at the
 * foot, where the thumb already is. It starts as tall as the bar was and
 * stands as tall as what is in it, up to a little under the clock or, with
 * the keyboard up, in the room the keyboard leaves. It is solid, as
 * everything that is read is.
 *
 * It closes by its X, a tap outside, Android's back or a screen reader's
 * escape. Mount it to open it: the field starts focused each time.
 */
export function BarPanel({
  onClose,
  label,
  from,
  field,
  children,
}: BarPanelProps) {
  const accent = useAccent();
  const { reduceMotion } = useUi();
  const insets = useSafeAreaInsets();
  const { height: screen } = useWindowDimensions();
  const foot = useFloatingBarBottom();
  const { up } = useKeyboardRoom();
  const { closeHowRef, markClose } = useSheetCloseHow();
  const closeBy = (way: SheetCloseHow) => {
    markClose(way);
    onClose(way);
  };
  const [content, setContent] = useState(0);
  // The room under the clock; the keyboard's comes off it as the panel
  // shrinks to fit (`flexShrink`).
  const most = screen - insets.top - space[6] - foot;
  const tall = Math.max(from, Math.min(most, content + size.barRow));
  const height = useDerivedValue(() =>
    reduceMotion
      ? tall
      : withTiming(tall, {
          duration: motion.context.duration,
          easing: Easing.bezier(...curve.settle),
          reduceMotion: ReduceMotion.Never,
        }),
  );
  const grown = useAnimatedStyle(() => ({ height: height.get() }));
  const shrink = (values: ExitAnimationsValues) => {
    "worklet";
    const to = (value: number) =>
      withTiming(value, {
        duration: motion.standard.duration,
        reduceMotion: ReduceMotion.Never,
      });
    return {
      initialValues: { opacity: 1, height: values.currentHeight },
      animations: reduceMotion
        ? { opacity: to(0) }
        : { opacity: to(0), height: to(from) },
    };
  };
  const send = field.value.trim() ? field.send : null;
  return (
    <>
      <SheetRecord name={label} closeHowRef={closeHowRef} />
      <Layer
        onBack={() => closeBy("back")}
        onGone={() => onClose("app")}
        onOutside={() => closeBy("outside")}
      >
        <KeyboardAvoidingArea style={styles.fill} pointerEvents="box-none">
          <View
            style={[
              styles.dock,
              {
                paddingTop: insets.top + space[6],
                paddingBottom: up ? space[2] : foot,
              },
            ]}
            pointerEvents="box-none"
          >
            <Animated.View
              style={[styles.panel, grown]}
              exiting={shrink}
              accessibilityViewIsModal
              accessibilityLabel={label}
              onAccessibilityEscape={() => closeBy("back")}
              testID="bar-panel"
            >
              <ScrollView
                style={styles.body}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                indicatorStyle={scrollbar.indicatorOnPhone}
                onContentSizeChange={(_width, tallness) => setContent(tallness)}
              >
                <Animated.View
                  style={styles.inside}
                  entering={FadeIn.duration(motion.standard.duration).delay(
                    motion.micro.duration,
                  )}
                >
                  <EdgeTaken value>{children}</EdgeTaken>
                </Animated.View>
              </ScrollView>
              <View style={styles.foot}>
                <View style={[styles.well, { borderColor: accent.text }]}>
                  {field.symbol ? (
                    <Symbol name={field.symbol} tint={color.textMuted} />
                  ) : null}
                  <TextInput
                    autoFocus
                    value={field.value}
                    onChangeText={field.onChange}
                    placeholder={field.placeholder}
                    accessibilityLabel={field.placeholder}
                    returnKeyType={field.send ? "send" : "search"}
                    onSubmitEditing={onKeyboardButton(() => send?.onPress())}
                    submitBehavior="submit"
                    autoCorrect={false}
                    maxFontSizeMultiplier={BAR_WORD_MAX_SCALE}
                    {...entryPaint(accent)}
                    style={styles.input}
                  />
                  {send ? (
                    <ClearButton
                      label={CONTROL_WORDS.clear}
                      onPress={() => field.onChange("")}
                    />
                  ) : null}
                </View>
                <Pressable
                  {...pressTag(send ? "Send from the bar" : "Close the bar")}
                  accessibilityRole="button"
                  accessibilityLabel={send ? send.label : CONTROL_WORDS.close}
                  onPress={send ? send.onPress : () => closeBy("x")}
                  style={({ pressed }) => [
                    styles.round,
                    send && { backgroundColor: accent.primary },
                    pressed && styles.pressed,
                  ]}
                >
                  <Symbol
                    name={send ? "send" : "close"}
                    tint={send ? accent.onPrimary : color.text}
                  />
                </Pressable>
              </View>
            </Animated.View>
          </View>
        </KeyboardAvoidingArea>
      </Layer>
    </>
  );
}

/** The bar's own margin round a control in its row. */
const EDGE = (size.barRow - size.barControl) / 2;

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFill },
  dock: {
    flex: 1,
    justifyContent: "flex-end",
    paddingHorizontal: size.screenInset,
  },
  panel: {
    ...lifted("onDim"),
    borderRadius: radius.drop,
    overflow: "hidden",
    justifyContent: "flex-end",
    flexShrink: 1,
  },
  body: { flex: 1 },
  inside: { paddingHorizontal: space[5], paddingTop: space[3] },
  foot: {
    height: size.barRow,
    flexDirection: "row",
    alignItems: "center",
    gap: EDGE,
    paddingHorizontal: EDGE,
  },
  well: {
    flex: 1,
    height: size.barControl,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: size.controlInset,
    borderRadius: radius.full,
    borderWidth: 1,
    backgroundColor: color.barWell,
  },
  input: { flex: 1, ...entryText("body"), color: color.text, padding: 0 },
  round: {
    width: size.barControl,
    height: size.barControl,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: color.fillControl,
  },
  pressed: { opacity: opacity.pressed },
});
