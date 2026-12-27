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
  timing,
} from "@repo/theme/phone";
import { Layer } from "../layer/layer.phone";
import { phoneLook } from "../look/phone";
import { touchReach } from "../touch/touch.phone";
import { hoverWordLook } from "./hover-word.look";
import {
  holdHoverWord,
  hoverWordRead,
  type HoverWordSaid,
} from "./hover-word.model";

export { holdHoverWord };

const ui = phoneLook(hoverWordLook);

type Box = { x: number; y: number; width: number; height: number };
type Shown = Omit<HoverWordSaid, "verbatim"> & { at: Box };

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
      {...ui("bubble")}
      // Drawn once unseen to learn its size, then placed.
      style={[
        ui("bubble").style,
        styles.floats,
        place ? { left: place.left, top: place.top } : styles.unplaced,
      ]}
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
      <Text {...ui("word")}>{shown.word}</Text>
      {shown.detail ? <Text {...ui("detail")}>{shown.detail}</Text> : null}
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
        hoverWordRead({ word, detail }),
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

type HoverWordProps = HoverWordSaid & {
  /**
   * What a screen reader hears, when the control says more than its word
   * ("View only. Locked for your role"). Left out, the word.
   */
  name?: string;
  /** How what is tapped is drawn. */
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** What is tapped: a status symbol, a small mark. */
  children: ReactNode;
};

/** What a word means is in `HoverWordSaid`. On the phone a tap shows it. */
export function HoverWord({
  word,
  detail,
  verbatim = false,
  name,
  style,
  testID,
  children,
}: HoverWordProps) {
  if (!verbatim) holdHoverWord(word);
  const { anchor, show, node } = useHoverWord();
  return (
    <>
      <Pressable
        ref={anchor}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={name ?? hoverWordRead({ word, detail })}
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

const arrowHalf = size.hoverWordArrow / 2;
// The arrow is a square turned on its corner, half under the label: its
// diagonal is the arrow's width, so it shows `arrowHalf` past the edge.
const arrowSide = size.hoverWordArrow * Math.SQRT1_2;
const arrowSideHalf = arrowHalf * Math.SQRT1_2;

const styles = StyleSheet.create({
  floats: { position: "absolute" },
  unplaced: { top: 0, left: 0, opacity: opacity.hidden },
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
