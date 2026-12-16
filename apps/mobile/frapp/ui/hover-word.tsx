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
  float,
  motion,
  opacity,
  radius,
  size,
  space,
  text,
  timing,
} from "../theme";
import { touchReach } from "./touch";
import { hoverWordFailure } from "@repo/validation";
import { Layer } from "./layer";

type Box = { x: number; y: number; width: number; height: number };
type Shown = { word: string; detail?: string; at: Box };

/**
 * Where a word's label goes: centred over its control, above it, or under
 * it when there is no room above; pulled back inside the screen's insets.
 * `below` says which, so the arrow points the right way, and `arrow` is the
 * arrow's centre from the label's left edge, kept off its corners.
 */
export function wordPosition(
  at: Box,
  bubble: { width: number; height: number },
  frame: { width: number; height: number },
  inset: { top: number; side: number; gap: number },
): { left: number; top: number; below: boolean; arrow: number } {
  const centred = at.x + at.width / 2 - bubble.width / 2;
  const left = Math.min(
    Math.max(centred, inset.side),
    Math.max(inset.side, frame.width - inset.side - bubble.width),
  );
  const above = at.y - inset.gap - bubble.height;
  const below = above < inset.top;
  const top = below ? at.y + at.height + inset.gap : above;
  const edge = radius.hoverWord + size.hoverWordArrow / 2;
  const arrow = Math.min(
    Math.max(at.x + at.width / 2 - left, edge),
    Math.max(edge, bubble.width - edge),
  );
  return { left, top, below, arrow };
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
        gap: float.offset + arrowHalf,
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
      style={[
        styles.bubble,
        place ? { left: place.left, top: place.top } : styles.unplaced,
      ]}
      testID="hover-word"
    >
      {place ? (
        <View
          style={[
            styles.arrow,
            place.below ? styles.arrowUp : styles.arrowDown,
            { left: place.arrow - arrowSideHalf },
          ]}
        />
      ) : null}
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
      shown.detail ? timing.hoverWordDetailShown : timing.hoverWordShown,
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

/**
 * What a hover word's control answers a touch across: its child is a status
 * symbol or a small mark drawn in a `size.statusButton` (28) box, brought up
 * to 44 every way (#6939). A child drawn smaller still answers 44 only if
 * it is held in that box.
 */
const HOVER_WORD_REACH = touchReach(size.statusButton, {
  width: size.statusButton,
});

type HoverWordProps = {
  /** What the control is or what the status says. */
  word: string;
  /**
   * The word is the thing's own text, not a label Frapp words: a full time,
   * a name, a quote. It isn't held to the two-to-four-word rule
   * (`hoverWordProblem`).
   */
  verbatim?: boolean;
  /**
   * What a screen reader hears, when the control says more than its word
   * ("View only. Locked for your role"). Left out, the word.
   */
  name?: string;
  /** A second line: who and when ("Jordan Hale · Dec 3"). */
  detail?: string;
  style?: StyleProp<ViewStyle>;
  /** What is tapped: a status symbol, a small mark. */
  children: ReactNode;
};

/**
 * The word a symbol shows when it is tapped: web's hover word, on a phone
 * (principle 7; R9bPhones, "The Hours tab"). The same small ink label as
 * web's: light on dark inverted, small type, a tight corner and an arrow at
 * what was tapped, with no edge and no shadow (Paul, 2026-12-14).
 *
 * It names what is there in two to four words and never explains the rule
 * behind it (`hoverWordProblem` in `@repo/validation/hover-words`), and it
 * never carries an instruction. A screen reader reads the word as the
 * control's name, so nobody has to tap to learn it.
 */
export function HoverWord({
  word,
  detail,
  verbatim = false,
  name,
  style,
  children,
}: HoverWordProps) {
  if (!verbatim) holdHoverWord(word);
  const { anchor, show, node } = useHoverWord();
  return (
    <>
      <Pressable
        ref={anchor}
        accessibilityRole="button"
        accessibilityLabel={name ?? (detail ? `${word}. ${detail}` : word)}
        hitSlop={HOVER_WORD_REACH}
        onPress={() => show(word, detail)}
        style={style}
      >
        {children}
      </Pressable>
      {node}
    </>
  );
}

/**
 * In tests, a word that breaks the hover word rule fails the spec of the
 * screen that draws it. A build a person runs draws it as it is.
 */
export function holdHoverWord(word: string | null | undefined) {
  // Vitest sets VITEST in every run; NODE_ENV may already say development.
  // eslint-disable-next-line turbo/no-undeclared-env-vars -- the test runner sets it, never a build
  if (typeof process === "undefined" || !process.env.VITEST) return;
  const failure = hoverWordFailure(word);
  if (failure) throw new Error(failure);
}

const arrowHalf = size.hoverWordArrow / 2;
// The arrow is a square turned on its corner, half under the label: its
// diagonal is the arrow's width, so it shows `arrowHalf` past the edge.
const arrowSide = size.hoverWordArrow * Math.SQRT1_2;
const arrowSideHalf = arrowHalf * Math.SQRT1_2;

const styles = StyleSheet.create({
  bubble: {
    position: "absolute",
    maxWidth: size.hoverWord,
    paddingVertical: space[0.5],
    paddingHorizontal: space[2],
    borderRadius: radius.hoverWord,
    backgroundColor: color.text,
  },
  unplaced: { top: 0, left: 0, opacity: opacity.hidden },
  word: { ...text("small", "medium"), color: color.ground },
  detail: { ...text("small"), color: color.ground },
  // In the label's colour and drawn under its words, so it reads as one
  // piece with the label.
  arrow: {
    position: "absolute",
    width: arrowSide,
    height: arrowSide,
    backgroundColor: color.text,
    transform: [{ rotate: "45deg" }],
  },
  arrowDown: { bottom: -arrowSideHalf },
  arrowUp: { top: -arrowSideHalf },
});
