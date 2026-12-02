import { type ReactNode, useCallback, useEffect, useState } from "react";
import {
  AccessibilityInfo,
  type LayoutChangeEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  color,
  elevation,
  motion,
  opacity,
  radius,
  size,
  space,
  text,
} from "../theme";
import { Layer } from "./layer";

/** How long a word stays up after the tap that asked for it. */
const WORD_MILLISECONDS = 2400;
/** With a second line to read, longer. */
const DETAIL_MILLISECONDS = 4000;

type Box = { x: number; y: number; width: number; height: number };
type Shown = { word: string; detail?: string; at: Box };

/**
 * Where a word's bubble goes: centred over its control, above it, or under
 * it when there is no room above; pulled back inside the screen's insets.
 */
export function wordPosition(
  at: Box,
  bubble: { width: number; height: number },
  frame: { width: number; height: number },
  inset: { top: number; side: number; gap: number },
): { left: number; top: number } {
  const centred = at.x + at.width / 2 - bubble.width / 2;
  const left = Math.min(
    Math.max(centred, inset.side),
    Math.max(inset.side, frame.width - inset.side - bubble.width),
  );
  const above = at.y - inset.gap - bubble.height;
  const top = above >= inset.top ? above : at.y + at.height + inset.gap;
  return { left, top };
}

function Bubble({ shown }: { shown: Shown }) {
  const frame = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState<{ width: number; height: number } | null>(
    null,
  );
  const place = box
    ? wordPosition(shown.at, box, frame, {
        top: insets.top + space[2],
        side: size.screenInset,
        gap: space[2],
      })
    : null;
  return (
    <Animated.View
      entering={FadeIn.duration(motion.micro.duration)}
      exiting={FadeOut.duration(motion.micro.duration)}
      pointerEvents="none"
      onLayout={(event: LayoutChangeEvent) => {
        const { width, height } = event.nativeEvent.layout;
        setBox({ width, height });
      }}
      // Drawn once unseen to learn its size, then placed.
      style={[styles.bubble, place ?? styles.unplaced]}
      testID="hover-word"
    >
      <Text style={styles.word}>{shown.word}</Text>
      {shown.detail ? <Text style={styles.detail}>{shown.detail}</Text> : null}
    </Animated.View>
  );
}

/**
 * A word shown over a control: `anchor` is the `ref` of the control (or of a
 * view around it), `show` puts the word up beside it and reads it to a screen
 * reader, and `node` is drawn anywhere in the caller's tree. The word leaves
 * by itself, and takes no touches while it is up.
 */
export function useHoverWord(): {
  anchor: (view: View | null) => void;
  show: (word: string, detail?: string) => void;
  hide: () => void;
  node: ReactNode;
} {
  // State, not refs: what the hook hands back is read while its caller
  // draws, and a ref may not be.
  const [view, setView] = useState<View | null>(null);
  const [shown, setShown] = useState<Shown | null>(null);
  const hide = useCallback(() => setShown(null), []);
  // The word leaves by itself; a word shown again starts its time again.
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(
      () => setShown(null),
      shown.detail ? DETAIL_MILLISECONDS : WORD_MILLISECONDS,
    );
    return () => clearTimeout(timer);
  }, [shown]);
  const show = useCallback(
    (word: string, detail?: string) => {
      AccessibilityInfo.announceForAccessibility(
        detail ? `${word}. ${detail}` : word,
      );
      if (view && typeof view.measureInWindow === "function") {
        view.measureInWindow((x, y, width, height) =>
          setShown({ word, detail, at: { x, y, width, height } }),
        );
      } else {
        setShown({ word, detail, at: { x: 0, y: 0, width: 0, height: 0 } });
      }
    },
    [view],
  );
  const node = shown ? (
    <Layer passive>
      <Bubble shown={shown} />
    </Layer>
  ) : null;
  return { anchor: setView, show, hide, node };
}

type HoverWordProps = {
  /** What the control is or what the status says. */
  word: string;
  /** A second, quieter line: who and when. */
  detail?: string;
  style?: StyleProp<ViewStyle>;
  /** What is tapped: a status symbol, a small mark. */
  children: ReactNode;
};

/**
 * The word a symbol shows when it is tapped: web's hover word, on a phone
 * (principle 7; R9bPhones, "The Hours tab"). One or two short lines on a
 * solid floating layer, beside what was tapped.
 *
 * It names what is already there and never carries an instruction. A screen
 * reader reads the word as the control's name, so nobody has to tap to
 * learn it.
 */
export function HoverWord({ word, detail, style, children }: HoverWordProps) {
  const { anchor, show, node } = useHoverWord();
  return (
    <>
      <Pressable
        ref={anchor}
        accessibilityRole="button"
        accessibilityLabel={detail ? `${word}. ${detail}` : word}
        hitSlop={space[2]}
        onPress={() => show(word, detail)}
        style={style}
      >
        {children}
      </Pressable>
      {node}
    </>
  );
}

const styles = StyleSheet.create({
  bubble: {
    position: "absolute",
    maxWidth: size.hoverWord,
    paddingVertical: space[2],
    paddingHorizontal: space[3],
    borderRadius: radius.control,
    borderWidth: 1,
    borderColor: color.lineStrong,
    backgroundColor: color.float,
    ...elevation("bar"),
  },
  unplaced: { top: 0, left: 0, opacity: opacity.hidden },
  word: { ...text("meta", "semibold"), color: color.text },
  detail: { ...text("small"), color: color.textMuted },
});
